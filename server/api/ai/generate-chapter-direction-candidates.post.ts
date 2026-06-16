import { z } from 'zod'
import { toAiOptions } from '../../utils/ai-client'
import { resolveNovelAiConfig } from '../../utils/ai-configs'
import { buildChapterDirectionCandidatesPrompt } from '../../utils/ai-prompts'
import {
  collectAiStreamWithUsage,
  JSON_CONTINUATION_PROMPT,
  prepareBudgetedAiOptions,
  recordUsage,
  standardAiBudgetOptions
} from '../../utils/ai-stream'
import {
  chapterDirectionCandidatesOutputTokens,
  clampChapterDirectionCandidateCount,
  parseChapterDirectionCandidates
} from '../../utils/chapter-direction-candidates'
import {
  CharacterSchema,
  ChapterSchema,
  NovelOutlineSchema,
  NovelSchema
} from '../../database/entities'

const directionCandidateSchema = z.object({
  novelId: z.number().int().positive(),
  chapterNumber: z.number().int().positive(),
  count: z.number().int().optional(),
  idea: z.string().optional(),
  position: z.enum(['end', 'before', 'after']).optional(),
  refChapterId: z.number().int().positive().optional(),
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
  const data = directionCandidateSchema.parse(body)
  const em = useEm(event)

  const novel = await em.findOne(NovelSchema, {
    id: data.novelId,
    user: auth.userId,
    deletedAt: null
  })
  if (!novel) {
    throw createError({ statusCode: 404, message: 'Novel not found' })
  }

  const aiConfig = await resolveNovelAiConfig(
    em,
    auth.userId,
    data.novelId,
    'generation',
    data.aiConfigId
  )

  const [characters, chapters, storedOutlines] = await Promise.all([
    em.find(CharacterSchema, { novel: data.novelId }),
    em.find(
      ChapterSchema,
      { novel: data.novelId, deletedAt: null },
      { orderBy: { chapterNumber: 'ASC' } }
    ),
    data.existingOutlines?.length ?
      Promise.resolve([])
    : em.find(
        NovelOutlineSchema,
        { novel: data.novelId },
        { orderBy: { chapterNumber: 'ASC' } }
      )
  ])

  const previousChapter = [...chapters]
    .filter((chapter) => chapter.chapterNumber < data.chapterNumber)
    .sort((left, right) => right.chapterNumber - left.chapterNumber)[0]
  const nextChapter = [...chapters]
    .filter((chapter) => chapter.chapterNumber >= data.chapterNumber)
    .sort((left, right) => left.chapterNumber - right.chapterNumber)[0]
  const outlines =
    data.existingOutlines?.length ?
      data.existingOutlines
    : storedOutlines.map((outline) => ({
        chapterNumber: outline.chapterNumber,
        description: outline.description
      }))
  const outlineByChapter = new Map(
    outlines.map((outline) => [outline.chapterNumber, outline.description])
  )
  const count = clampChapterDirectionCandidateCount(data.count)
  const diversitySeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const messages = buildChapterDirectionCandidatesPrompt({
    novel,
    targetChapterNumber: data.chapterNumber,
    count,
    idea: data.idea,
    diversitySeed,
    characters,
    existingOutlines: outlines,
    previousChapter:
      previousChapter ?
        {
          chapterNumber: previousChapter.chapterNumber,
          title: previousChapter.title,
          summary:
            previousChapter.summary ||
            outlineByChapter.get(previousChapter.chapterNumber) ||
            undefined
        }
      : null,
    nextChapter:
      nextChapter ?
        {
          chapterNumber: nextChapter.chapterNumber,
          title: nextChapter.title,
          summary:
            nextChapter.summary ||
            outlineByChapter.get(nextChapter.chapterNumber) ||
            undefined
        }
      : null
  })
  const desiredOutputTokens = chapterDirectionCandidatesOutputTokens(count)
  const budgeted = prepareBudgetedAiOptions(
    toAiOptions(aiConfig, {
      messages,
      temperature: 0.8,
      maxTokens: desiredOutputTokens,
      extraBody: {
        enable_thinking: false,
        reasoning_effort: 'low'
      },
      tracking: {
        userId: auth.userId,
        configId: aiConfig.configId,
        modelId: aiConfig.modelId,
        purpose: 'generation',
        scenario: 'chapter_direction_candidates_generate',
        source: 'api_route',
        endpoint: '/api/ai/generate-chapter-direction-candidates',
        novelId: data.novelId,
        chapterId: null
      }
    }),
    standardAiBudgetOptions(aiConfig.contextWindowTokens, desiredOutputTokens)
  )

  const { content, inputTokens, outputTokens } = await collectAiStreamWithUsage(
    budgeted.options,
    undefined,
    {
      continuationPrompt: JSON_CONTINUATION_PROMPT,
      trimIncompleteEnding: false,
      maxInputTokens: budgeted.budget.maxInputTokens
    }
  )
  let candidates: ReturnType<typeof parseChapterDirectionCandidates>
  try {
    candidates = parseChapterDirectionCandidates(content, count)
  } catch {
    throw createError({
      statusCode: 422,
      message: `AI 未返回有效章节方向候选，请重试或换一个模型。模型输出片段：${content.trim().slice(0, 600) || '空响应'}`
    })
  }

  await recordUsage(
    {
      em,
      userId: auth.userId,
      configId: aiConfig.configId,
      model: aiConfig.model
    },
    inputTokens,
    outputTokens
  )

  return {
    candidates,
    usage: {
      inputTokens,
      outputTokens
    }
  }
})
