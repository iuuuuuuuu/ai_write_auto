import { z } from 'zod'
import { toAiOptions } from '../../utils/ai-client'
import { resolveNovelAiConfig } from '../../utils/ai-configs'
import { buildChapterOutlineCandidatesPrompt } from '../../utils/ai-prompts'
import {
  createStreamResponse,
  modelCapableOutputBudget,
  prepareBudgetedAiOptions,
  standardAiBudgetOptions
} from '../../utils/ai-stream'
import {
  chapterOutlineCandidatesOutputTokens,
  clampChapterOutlineCandidateCount,
  parseChapterOutlineCandidates
} from '../../utils/chapter-outline-candidates'
import {
  CharacterSchema,
  ChapterSchema,
  NovelOutlineSchema,
  NovelSchema
} from '../../database/entities'

const schema = z.object({
  novelId: z.number().int().positive(),
  chapterId: z.number().int().positive(),
  count: z.number().int().optional(),
  idea: z.string().optional(),
  currentOutline: z.string().optional(),
  existingOutlines: z
    .array(
      z.object({
        chapterNumber: z.number().int().positive(),
        description: z.string()
      })
    )
    .optional(),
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

  const [characters, storedOutlines] = await Promise.all([
    em.find(CharacterSchema, { novel: data.novelId }),
    data.existingOutlines?.length ?
      Promise.resolve([])
    : em.find(
        NovelOutlineSchema,
        { novel: data.novelId },
        { orderBy: { chapterNumber: 'ASC' } }
      )
  ])

  const count = clampChapterOutlineCandidateCount(data.count)
  const diversitySeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const messages = buildChapterOutlineCandidatesPrompt({
    novel,
    chapter: { chapterNumber: chapter.chapterNumber, title: chapter.title },
    characters,
    idea: data.idea,
    currentOutline: data.currentOutline,
    existingOutlines:
      data.existingOutlines?.length ?
        data.existingOutlines
      : storedOutlines.map((outline) => ({
          chapterNumber: outline.chapterNumber,
          description: outline.description
        })),
    count,
    diversitySeed
  })
  const desiredOutputTokens = modelCapableOutputBudget(
    aiConfig.contextWindowTokens,
    { floor: chapterOutlineCandidatesOutputTokens(count), cap: aiConfig.maxTokens }
  )
  const budgeted = prepareBudgetedAiOptions(
    toAiOptions(aiConfig, {
      messages,
      temperature: 0.85,
      maxTokens: desiredOutputTokens,
      extraBody: { enable_thinking: false, reasoning_effort: 'low' },
      tracking: {
        userId: auth.userId,
        configId: aiConfig.configId,
        modelId: aiConfig.modelId,
        purpose: 'generation',
        scenario: 'chapter_outline_candidates_generate',
        source: 'api_route',
        endpoint: '/api/ai/generate-chapter-outline-candidates',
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
          return parseChapterOutlineCandidates(content, count)
        } catch {
          throw new Error(
            `AI 未返回有效大纲候选，请重试或换一个模型。模型输出片段：${content.trim().slice(0, 600) || '空响应'}`
          )
        }
      }
    }
  )
})
