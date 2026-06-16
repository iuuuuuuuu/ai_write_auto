import { z } from 'zod'
import { toAiOptions } from '../../utils/ai-client'
import { resolveNovelAiConfig } from '../../utils/ai-configs'
import { buildProseOpeningCandidatesPrompt } from '../../utils/ai-prompts'
import {
  createStreamResponse,
  modelCapableOutputBudget,
  prepareBudgetedAiOptions,
  standardAiBudgetOptions
} from '../../utils/ai-stream'
import {
  clampProseOpeningCandidateCount,
  parseProseOpeningCandidates,
  proseOpeningCandidatesOutputTokens
} from '../../utils/prose-opening-candidates'
import { ChapterSchema, NovelSchema } from '../../database/entities'

const schema = z.object({
  novelId: z.number().int().positive(),
  chapterId: z.number().int().positive(),
  chapterOutline: z.string().optional(),
  planSummary: z.string().optional(),
  count: z.number().int().optional(),
  openingWords: z.number().int().min(80).max(1200).optional(),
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

  const previousChapter = await em.findOne(
    ChapterSchema,
    {
      novel: data.novelId,
      deletedAt: null,
      chapterNumber: { $lt: chapter.chapterNumber }
    },
    { orderBy: { chapterNumber: 'DESC' }, populate: ['content'] }
  )

  const count = clampProseOpeningCandidateCount(data.count)
  const diversitySeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const messages = buildProseOpeningCandidatesPrompt({
    novel,
    chapter: { chapterNumber: chapter.chapterNumber, title: chapter.title },
    chapterOutline: data.chapterOutline,
    planSummary: data.planSummary,
    previousTail: previousChapter?.content || null,
    count,
    openingWords: data.openingWords,
    diversitySeed
  })
  const desiredOutputTokens = modelCapableOutputBudget(
    aiConfig.contextWindowTokens,
    { floor: proseOpeningCandidatesOutputTokens(count), cap: aiConfig.maxTokens }
  )
  const budgeted = prepareBudgetedAiOptions(
    toAiOptions(aiConfig, {
      messages,
      temperature: 0.9,
      maxTokens: desiredOutputTokens,
      tracking: {
        userId: auth.userId,
        configId: aiConfig.configId,
        modelId: aiConfig.modelId,
        purpose: 'generation',
        scenario: 'prose_opening_candidates_generate',
        source: 'api_route',
        endpoint: '/api/ai/generate-prose-opening-candidates',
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
          return parseProseOpeningCandidates(content, count)
        } catch {
          throw new Error(
            `AI 未返回有效开头候选，请重试或换一个模型。模型输出片段：${content.trim().slice(0, 600) || '空响应'}`
          )
        }
      }
    }
  )
})
