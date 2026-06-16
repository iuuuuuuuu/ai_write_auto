import { z } from 'zod'
import { toAiOptions } from '../../utils/ai-client'
import { resolveUserAiConfig } from '../../utils/ai-configs'
import { buildDescriptionCandidatesPrompt } from '../../utils/ai-prompts'
import {
  collectAiStreamWithUsage,
  JSON_CONTINUATION_PROMPT,
  prepareBudgetedAiOptions,
  recordUsage,
  standardAiBudgetOptions
} from '../../utils/ai-stream'
import {
  clampDescriptionCandidateCount,
  descriptionCandidatesOutputTokens,
  parseDescriptionCandidates
} from '../../utils/description-candidates'

const schema = z.object({
  title: z.string().trim().min(1),
  genre: z.string().trim().min(1),
  template: z.string().trim().optional(),
  idea: z.string().trim().max(5000).optional(),
  count: z.number().int().optional(),
  aiConfigId: z.number().int().positive().optional()
})

export default defineEventHandler(async (event) => {
  const auth = requireAuth(event)
  const body = await readBody(event)
  const data = schema.parse(body)
  const em = useEm(event)

  const aiConfig = await resolveUserAiConfig(
    em,
    auth.userId,
    'generation',
    data.aiConfigId
  )

  const count = clampDescriptionCandidateCount(data.count)
  const diversitySeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const messages = buildDescriptionCandidatesPrompt({
    title: data.title,
    genre: data.genre,
    template: data.template,
    idea: data.idea,
    count,
    diversitySeed
  })
  const desiredOutputTokens = descriptionCandidatesOutputTokens(count)
  const budgeted = prepareBudgetedAiOptions(
    toAiOptions(aiConfig, {
      messages,
      temperature: 0.9,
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
        scenario: 'suggest_description_candidates',
        source: 'api_route',
        endpoint: '/api/ai/generate-description-candidates'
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

  let candidates: ReturnType<typeof parseDescriptionCandidates>
  try {
    candidates = parseDescriptionCandidates(content, count)
  } catch {
    throw createError({
      statusCode: 422,
      message: `AI 未返回有效简介候选，请重试或换一个模型。模型输出片段：${content.trim().slice(0, 600) || '空响应'}`
    })
  }

  return {
    candidates,
    usage: {
      inputTokens,
      outputTokens
    }
  }
})
