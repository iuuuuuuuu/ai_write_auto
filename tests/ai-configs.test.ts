import { describe, expect, it } from 'vitest'
import {
  resolveNovelAiConfig,
  resolveUserAiConfig,
  selectAiStatusConfig,
  type AiStatusConfigCandidate
} from '../server/utils/ai-configs'

function candidate(
  overrides: Partial<AiStatusConfigCandidate> = {}
): AiStatusConfigCandidate {
  return {
    id: 1,
    enabled: true,
    isDefault: false,
    aiModel: {
      enabled: true,
      lastCheckAvailable: true,
      provider: { enabled: true }
    },
    ...overrides
  }
}

describe('ai-configs', () => {
  it('selects another operational generation config when the default one is stale', () => {
    const selected = selectAiStatusConfig([
      candidate({
        id: 1,
        isDefault: true,
        aiModel: {
          enabled: true,
          lastCheckAvailable: false,
          provider: { enabled: true }
        }
      }),
      candidate({ id: 2, isDefault: false })
    ])

    expect(selected?.id).toBe(2)
  })

  it('allows retrying the requested config even when its previous check failed', () => {
    const selected = selectAiStatusConfig(
      [
        candidate({ id: 1, isDefault: true }),
        candidate({
          id: 2,
          aiModel: {
            enabled: true,
            lastCheckAvailable: false,
            provider: { enabled: true }
          }
        })
      ],
      { requestedConfigId: 2, allowUnchecked: true }
    )

    expect(selected?.id).toBe(2)
  })

  it('resolves another operational user config when the requested one is unavailable', async () => {
    const configs = [
      {
        id: 1,
        enabled: true,
        isDefault: true,
        aiModel: {
          id: 11,
          enabled: true,
          name: 'bad-model',
          model: 'bad-model',
          maxTokens: 4096,
          contextWindowTokens: 32768,
          lastCheckAvailable: false,
          supportsThinking: false,
          thinkingEnabled: false,
          reasoningEffort: 'low',
          temperatureDefault: 0.7,
          temperatureMin: 0,
          temperatureMax: 2,
          topPDefault: 0.95,
          topPMin: 0.01,
          topPMax: 1,
          samplingLockedWhenThinking: false,
          provider: {
            id: 21,
            enabled: true,
            name: 'bad-provider',
            apiUrl: 'https://bad.example/v1/chat/completions',
            apiKey: 'bad-key'
          }
        }
      },
      {
        id: 2,
        enabled: true,
        isDefault: false,
        aiModel: {
          id: 12,
          enabled: true,
          name: 'good-model',
          model: 'good-model',
          maxTokens: 8192,
          contextWindowTokens: 65536,
          lastCheckAvailable: true,
          supportsThinking: false,
          thinkingEnabled: false,
          reasoningEffort: 'low',
          temperatureDefault: 0.7,
          temperatureMin: 0,
          temperatureMax: 2,
          topPDefault: 0.95,
          topPMin: 0.01,
          topPMax: 1,
          samplingLockedWhenThinking: false,
          provider: {
            id: 22,
            enabled: true,
            name: 'good-provider',
            apiUrl: 'https://good.example/v1/chat/completions',
            apiKey: 'good-key'
          }
        }
      }
    ]
    const em = {
      find: async () => configs
    }

    const resolved = await resolveUserAiConfig(em as never, 1, 'generation', 1)

    expect(resolved.configId).toBe(2)
    expect(resolved.model).toBe('good-model')
  })

  it('falls back from an unavailable novel config to an operational purpose config', async () => {
    const badConfig = {
      id: 1,
      enabled: true,
      isDefault: true,
      aiModel: {
        id: 11,
        enabled: true,
        name: 'bad-model',
        model: 'bad-model',
        maxTokens: 4096,
        contextWindowTokens: 32768,
        lastCheckAvailable: false,
        supportsThinking: false,
        thinkingEnabled: false,
        reasoningEffort: 'low',
        temperatureDefault: 0.7,
        temperatureMin: 0,
        temperatureMax: 2,
        topPDefault: 0.95,
        topPMin: 0.01,
        topPMax: 1,
        samplingLockedWhenThinking: false,
        provider: {
          id: 21,
          enabled: true,
          name: 'bad-provider',
          apiUrl: 'https://bad.example/v1/chat/completions',
          apiKey: 'bad-key'
        }
      }
    }
    const goodConfig = {
      id: 2,
      enabled: true,
      isDefault: false,
      aiModel: {
        id: 12,
        enabled: true,
        name: 'good-model',
        model: 'good-model',
        maxTokens: 8192,
        contextWindowTokens: 65536,
        lastCheckAvailable: true,
        supportsThinking: false,
        thinkingEnabled: false,
        reasoningEffort: 'low',
        temperatureDefault: 0.7,
        temperatureMin: 0,
        temperatureMax: 2,
        topPDefault: 0.95,
        topPMin: 0.01,
        topPMax: 1,
        samplingLockedWhenThinking: false,
        provider: {
          id: 22,
          enabled: true,
          name: 'good-provider',
          apiUrl: 'https://good.example/v1/chat/completions',
          apiKey: 'good-key'
        }
      }
    }
    const em = {
      findOne: async (_schema: unknown, query: Record<string, unknown>) => {
        if ('purpose' in query) return badConfig
        return {
          id: 10,
          aiConfig: { id: 1 },
          aiTemperature: null,
          aiTopP: null,
          aiThinkingEnabled: null,
          aiReasoningEffort: null
        }
      },
      find: async () => [badConfig, goodConfig]
    }

    const resolved = await resolveNovelAiConfig(
      em as never,
      1,
      10,
      'generation'
    )

    expect(resolved.configId).toBe(2)
    expect(resolved.model).toBe('good-model')
  })
})
