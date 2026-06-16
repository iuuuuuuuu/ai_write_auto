import { vi, describe, it, expect, beforeEach } from 'vitest'

// 用可控的假 streamAi 驱动续写：第一轮输出半截 JSON 数组 + truncated，第二轮补完。
const h = vi.hoisted(() => ({
  calls: [] as Array<{ messages: Array<{ role: string; content: string }> }>,
  rounds: [] as Array<{ chunks: string[]; truncated: boolean }>
}))

vi.mock('../server/utils/ai-client', () => ({
  streamAi: async function* (options: {
    messages: Array<{ role: string; content: string }>
  }) {
    const round = h.rounds[h.calls.length] || { chunks: [], truncated: false }
    h.calls.push({ messages: options.messages })
    for (const chunk of round.chunks) {
      yield { content: chunk, done: false }
    }
    yield { content: '', done: true, truncated: round.truncated }
  }
}))

import {
  streamWithContinuation,
  createStreamResponse,
  JSON_CONTINUATION_PROMPT
} from '../server/utils/ai-stream'
import { parsePartialJsonArray } from '../server/utils/json-salvage'

const baseOptions = {
  apiUrl: 'x',
  apiKey: 'x',
  model: 'm',
  messages: [{ role: 'user' as const, content: '生成候选' }]
}

beforeEach(() => {
  h.calls.length = 0
  h.rounds.length = 0
})

describe('streamWithContinuation — JSON 续写补全', () => {
  it('首轮被截断 → 续写补完 → 拼接后可解析为完整数组', async () => {
    h.rounds.push({ chunks: ['[{"a":1},{"a":2'], truncated: true })
    h.rounds.push({ chunks: ['},{"a":3}]'], truncated: false })

    const result = await streamWithContinuation(
      baseOptions,
      new AbortController().signal,
      () => {},
      {
        continuationPrompt: JSON_CONTINUATION_PROMPT,
        trimIncompleteEnding: false
      }
    )

    expect(result.rounds).toBe(1)
    expect(result.finalTruncated).toBe(false)
    expect(result.fullContent).toBe('[{"a":1},{"a":2},{"a":3}]')
    expect(parsePartialJsonArray(result.fullContent)).toEqual([
      { a: 1 },
      { a: 2 },
      { a: 3 }
    ])
    // 第二轮应携带 JSON 续写指令
    const secondCall = h.calls[1]
    expect(
      secondCall?.messages.some((m) => m.content === JSON_CONTINUATION_PROMPT)
    ).toBe(true)
  })

  it('未截断时不触发续写（单轮完成）', async () => {
    h.rounds.push({ chunks: ['[{"a":1}]'], truncated: false })
    const result = await streamWithContinuation(
      baseOptions,
      new AbortController().signal,
      () => {},
      { trimIncompleteEnding: false }
    )
    expect(result.rounds).toBe(0)
    expect(h.calls).toHaveLength(1)
    expect(result.fullContent).toBe('[{"a":1}]')
  })

  it('轮数用尽仍截断：JSON 模式不剪半句（保留给 salvage）', async () => {
    for (let i = 0; i < 5; i++) {
      h.rounds.push({ chunks: ['x'], truncated: true })
    }
    const result = await streamWithContinuation(
      baseOptions,
      new AbortController().signal,
      () => {},
      { maxRounds: 2, trimIncompleteEnding: false }
    )
    expect(result.rounds).toBe(2)
    expect(result.finalTruncated).toBe(true)
    // 未被 trimToCompleteEnding 改写（仍是拼接的原始内容）
    expect(result.fullContent).toBe('xxx')
  })
})

describe('createStreamResponse — parseResult（候选流式 done 时清洗）', () => {
  const fakeEvent = { node: { req: { on: () => {} }, res: {} } } as any

  beforeEach(() => {
    vi.stubGlobal('setResponseHeaders', () => {})
  })

  async function readSSEEvents(res: Response) {
    const text = await res.text()
    return text
      .split('\n\n')
      .map((block) => block.trim())
      .filter((block) => block.startsWith('data: '))
      .map((block) => JSON.parse(block.slice(6)))
  }

  it('done 事件的 parsedJson 来自 parseResult', async () => {
    h.rounds.push({ chunks: ['[{"summary":"甲"},{"summary":"乙"}]'], truncated: false })
    const res = createStreamResponse(fakeEvent, baseOptions, undefined, {
      parseResult: (content) => parsePartialJsonArray(content)
    })
    const events = await readSSEEvents(res)
    const done = events.find((e) => e.done)
    expect(done?.parsedJson).toEqual([{ summary: '甲' }, { summary: '乙' }])
  })

  it('parseResult 抛错 → 下发 error 事件', async () => {
    h.rounds.push({ chunks: ['不是候选'], truncated: false })
    const res = createStreamResponse(fakeEvent, baseOptions, undefined, {
      parseResult: () => {
        throw new Error('AI 未返回有效候选')
      }
    })
    const events = await readSSEEvents(res)
    const errEvent = events.find((e) => e.error)
    expect(errEvent?.error).toBe('AI 未返回有效候选')
  })
})
