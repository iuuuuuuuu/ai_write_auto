import { z } from 'zod'
import { toAiOptions } from '../../utils/ai-client'
import { resolveNovelAiConfig } from '../../utils/ai-configs'
import { buildChapterPlanCandidatesPrompt } from '../../utils/ai-prompts'
import {
  createStreamResponse,
  modelCapableOutputBudget,
  prepareBudgetedAiOptions,
  standardAiBudgetOptions
} from '../../utils/ai-stream'
import {
  chapterPlanCandidatesOutputTokens,
  clampChapterPlanCandidateCount,
  parseChapterPlanCandidates
} from '../../utils/chapter-plan-candidates'
import {
  CharacterSchema,
  ChapterSchema,
  NovelOutlineSchema,
  NovelSchema
} from '../../database/entities'

const schema = z.object({
  novelId: z.number().int().positive(),
  chapterId: z.number().int().positive(),
  chapterOutline: z.string().min(1),
  count: z.number().int().optional(),
  characterIds: z.array(z.number().int().positive()).optional(),
  aiConfigId: z.number().int().positive().optional()
})

export default defineEventHandler(async (event) => {
  const auth = requireAuth(event)
  const body = await readBody(event)
  const data = schema.parse(body)
  const em = useEm(event)

  const novel = await em.findOne(NovelSchema, {
    id: data.novelId,
    user: auth.userId,
    deletedAt: null
  })
  if (!novel) {
    throw createError({ statusCode: 404, message: 'Novel not found' })
  }
  const chapter = await em.findOne(ChapterSchema, {
    id: data.chapterId,
    novel: data.novelId,
    deletedAt: null
  })
  if (!chapter) {
    throw createError({ statusCode: 404, message: 'Chapter not found' })
  }

  const aiConfig = await resolveNovelAiConfig(
    em,
    auth.userId,
    data.novelId,
    'generation',
    data.aiConfigId
  )

  const [characters, outlines] = await Promise.all([
    data.characterIds?.length ?
      em.find(CharacterSchema, {
        novel: data.novelId,
        id: { $in: data.characterIds }
      })
    : em.find(CharacterSchema, { novel: data.novelId }),
    em.find(
      NovelOutlineSchema,
      { novel: data.novelId },
      { orderBy: { chapterNumber: 'ASC' } }
    )
  ])

  const count = clampChapterPlanCandidateCount(data.count)
  const diversitySeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const messages = buildChapterPlanCandidatesPrompt({
    novel,
    chapter: { chapterNumber: chapter.chapterNumber, title: chapter.title },
    chapterOutline: data.chapterOutline,
    characters,
    outlines: outlines.map((outline) => ({
      chapterNumber: outline.chapterNumber,
      description: outline.description
    })),
    count,
    diversitySeed
  })
  const desiredOutputTokens = modelCapableOutputBudget(
    aiConfig.contextWindowTokens,
    { floor: chapterPlanCandidatesOutputTokens(count), cap: aiConfig.maxTokens }
  )
  const budgeted = prepareBudgetedAiOptions(
    toAiOptions(aiConfig, {
      messages,
      temperature: 0.6,
      maxTokens: desiredOutputTokens,
      extraBody: { enable_thinking: false, reasoning_effort: 'low' },
      tracking: {
        userId: auth.userId,
        configId: aiConfig.configId,
        modelId: aiConfig.modelId,
        purpose: 'generation',
        scenario: 'chapter_plan_candidates_generate',
        source: 'api_route',
        endpoint: '/api/ai/generate-chapter-plan-candidates',
        novelId: data.novelId,
        chapterId: data.chapterId
      }
    }),
    standardAiBudgetOptions(aiConfig.contextWindowTokens, desiredOutputTokens)
  )

  return createStreamResponse(
    event,
    budgeted.options,
    {
      em,
      userId: auth.userId,
      configId: aiConfig.configId,
      model: aiConfig.model
    },
    {
      maxInputTokens: budgeted.budget.maxInputTokens,
      parseResult: (content) => {
        try {
          return parseChapterPlanCandidates(content, count)
        } catch {
          throw new Error(
            `AI 未返回有效剧情计划候选，请重试或换一个模型。模型输出片段：${content.trim().slice(0, 600) || '空响应'}`
          )
        }
      }
    }
  )
})
