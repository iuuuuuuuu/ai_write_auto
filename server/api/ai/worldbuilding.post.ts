import { z } from 'zod'
import { resolveUserAiConfig } from '../../utils/ai-configs'
import {
  createStreamResponse,
  prepareBudgetedAiOptions,
  standardAiBudgetOptions
} from '../../utils/ai-stream'
import { toAiOptions } from '../../utils/ai-client'
import { buildWorldbuildingPrompt } from '../../utils/ai-prompts'

const worldbuildingSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  genre: z.string().optional(),
  diversitySeed: z.string().max(120).optional(),
  variantFocus: z.string().max(200).optional(),
  previousWorldSetting: z.string().max(20000).optional(),
  previousStyleGuide: z.string().max(10000).optional(),
  aiConfigId: z.number().int().positive().optional()
})

export default defineEventHandler(async (event) => {
  const auth = requireAuth(event)
  const body = await readBody(event)
  const data = worldbuildingSchema.parse(body)
  const em = useEm(event)

  const aiConfig = await resolveUserAiConfig(
    em,
    auth.userId,
    'generation',
    data.aiConfigId
  )

  const messages = buildWorldbuildingPrompt(data)
  const desiredOutputTokens = 1500
  const budgeted = prepareBudgetedAiOptions(
    toAiOptions(aiConfig, {
      messages,
      temperature: 0.85,
      maxTokens: desiredOutputTokens,
      tracking: {
        userId: auth.userId,
        configId: aiConfig.configId,
        modelId: aiConfig.modelId,
        purpose: 'generation',
        scenario: 'worldbuilding_generate',
        source: 'api_route',
        endpoint: '/api/ai/worldbuilding'
      }
    }),
    standardAiBudgetOptions(aiConfig.contextWindowTokens, desiredOutputTokens)
  )

  return createStreamResponse(
    event,
    budgeted.options,
    { em, userId: auth.userId, configId: aiConfig.id, model: aiConfig.model },
    { parseJsonResult: 'object' }
  )
})
