import type { H3Event } from 'h3'
import type { EntityManager } from '@mikro-orm/core'
import { streamAi, type AiRequestOptions } from './ai-client'
import {
  TokenUsageSchema,
  ModelCostRateSchema,
  GenerationTaskSchema
} from '../database/entities'
import { recordAiGeneration } from './writing-stats'
import { parseJsonObjectLike, parsePartialJsonArray } from './json-salvage'

export function createRequestSignal(event: H3Event): AbortSignal {
  const controller = new AbortController()
  event.node.req.on('close', () => controller.abort())
  return controller.signal
}

export interface StreamContext {
  em: EntityManager
  userId: number
  configId: number
  model: string
}

export function estimateTokens(text: string): number {
  const chineseChars = (text.match(/[一-鿿㐀-䶿]/g) || []).length
  const nonChinese = text.length - chineseChars
  return Math.ceil(chineseChars * 1.8 + nonChinese * 0.4)
}

/**
 * 按预估输出规模动态给 maxTokens，clamp 到 [floor, cap]。
 * 用于输出长度随输入规模增长的结构化生成（大纲随章数、角色随正文长度），
 * 避免固定上限把长输出截断成无法解析的半截 JSON。非有限值回落到 floor。
 */
export function dynamicMaxTokens(
  estimatedOutputTokens: number,
  { floor, cap }: { floor: number; cap: number }
): number {
  const n =
    Number.isFinite(estimatedOutputTokens) ?
      Math.ceil(estimatedOutputTokens)
    : floor
  return Math.max(floor, Math.min(n, cap))
}

export interface TokenBudgetInput {
  messages: AiRequestOptions['messages']
  contextWindowTokens?: number | null
  desiredOutputTokens: number
  reserveTokens?: number
  minOutputTokens?: number
  minimumInputTokens?: number
}

export interface TokenBudgetResult {
  contextWindowTokens: number | null
  inputTokensEstimate: number
  maxInputTokens: number | null
  maxOutputTokens: number
  reserveTokens: number
  inputOverBudget: boolean
  outputWasReduced: boolean
}

export interface TrimMessagesResult {
  messages: AiRequestOptions['messages']
  inputTokensEstimate: number
  trimmed: boolean
}

export interface AiTokenBudgetMetadata {
  contextWindowTokens: number | null
  maxInputTokens: number | null
  maxOutputTokens: number
  inputTokensEstimate: number
  inputTrimmed: boolean
  inputOverBudget: boolean
  outputWasReduced: boolean
}

export interface PreparedBudgetedAiOptions {
  options: AiRequestOptions
  budget: AiTokenBudgetMetadata
}

export function standardAiBudgetOptions(
  contextWindowTokens: number,
  desiredOutputTokens: number,
  overrides: Partial<
    Omit<
      TokenBudgetInput,
      'messages' | 'contextWindowTokens' | 'desiredOutputTokens'
    >
  > = {}
): Omit<TokenBudgetInput, 'messages'> {
  return {
    contextWindowTokens,
    desiredOutputTokens,
    reserveTokens: overrides.reserveTokens ?? 1024,
    minOutputTokens: overrides.minOutputTokens ?? 256,
    minimumInputTokens:
      overrides.minimumInputTokens ??
      Math.max(1024, Math.floor(contextWindowTokens * 0.25))
  }
}

export function inlineAiBudgetOptions(
  contextWindowTokens: number,
  desiredOutputTokens: number
): Omit<TokenBudgetInput, 'messages'> {
  return standardAiBudgetOptions(contextWindowTokens, desiredOutputTokens, {
    reserveTokens: 512,
    minOutputTokens: 256
  })
}

/**
 * 「按模型能力」给输出上限：不再用手写小常量，而是吃满模型上下文窗口在预留输入后剩余的产出空间。
 * max_tokens 只是上限不是用量——调高不增费，模型写完即 stop；截断由续写兜底。
 * cap 是硬上限（应传该模型配置的单次最大输出 aiConfig.maxTokens），floor 不会突破 cap。
 * 返回 clamp(contextWindow - reserveInput - reserve, floor, cap)。contextWindow 缺失时退回 cap。
 */
export function modelCapableOutputBudget(
  contextWindowTokens: number | null | undefined,
  opts: { floor?: number; cap?: number; reserveInput?: number } = {}
): number {
  // cap = 模型硬上限（单次最大输出）；floor 期望值不得突破 cap
  const cap = Math.max(1, Math.floor(opts.cap ?? 16000))
  const floor = Math.min(cap, Math.max(1, Math.floor(opts.floor ?? 1024)))
  const reserveInput = Math.max(0, Math.floor(opts.reserveInput ?? 4096))
  const reserve = 1024
  const contextWindow =
    (
      typeof contextWindowTokens === 'number' &&
      Number.isFinite(contextWindowTokens) &&
      contextWindowTokens > 0
    ) ?
      Math.floor(contextWindowTokens)
    : null
  if (!contextWindow) return cap
  const available = contextWindow - reserveInput - reserve
  return Math.min(cap, Math.max(floor, available))
}

function estimateMessagesTokens(messages: AiRequestOptions['messages']) {
  return messages.reduce(
    (sum, message) => sum + estimateTokens(message.content),
    0
  )
}

export function buildTokenBudget(input: TokenBudgetInput): TokenBudgetResult {
  const reserveTokens = Math.max(0, Math.floor(input.reserveTokens ?? 512))
  const desiredOutputTokens = Math.max(1, Math.floor(input.desiredOutputTokens))
  const minOutputTokens = Math.max(1, Math.floor(input.minOutputTokens ?? 256))
  const minimumInputTokens = Math.max(
    0,
    Math.floor(input.minimumInputTokens ?? 0)
  )
  const inputTokensEstimate = estimateMessagesTokens(input.messages)
  const contextWindowTokens =
    (
      typeof input.contextWindowTokens === 'number' &&
      Number.isFinite(input.contextWindowTokens) &&
      input.contextWindowTokens > 0
    ) ?
      Math.floor(input.contextWindowTokens)
    : null

  if (!contextWindowTokens) {
    return {
      contextWindowTokens: null,
      inputTokensEstimate,
      maxInputTokens: null,
      maxOutputTokens: desiredOutputTokens,
      reserveTokens,
      inputOverBudget: false,
      outputWasReduced: false
    }
  }

  const availableAfterReserve = Math.max(0, contextWindowTokens - reserveTokens)
  const protectedInputTokens = Math.min(
    minimumInputTokens,
    Math.max(0, availableAfterReserve - minOutputTokens)
  )
  const outputCap = Math.max(
    minOutputTokens,
    availableAfterReserve - protectedInputTokens
  )
  const maxOutputTokens = Math.min(desiredOutputTokens, outputCap)
  const maxInputTokens = Math.max(
    0,
    contextWindowTokens - maxOutputTokens - reserveTokens
  )

  return {
    contextWindowTokens,
    inputTokensEstimate,
    maxInputTokens,
    maxOutputTokens,
    reserveTokens,
    inputOverBudget: inputTokensEstimate > maxInputTokens,
    outputWasReduced: maxOutputTokens < desiredOutputTokens
  }
}

export function trimMessagesToTokenBudget(
  messages: AiRequestOptions['messages'],
  maxInputTokens: number | null
): TrimMessagesResult {
  if (!maxInputTokens || maxInputTokens <= 0) {
    return {
      messages,
      inputTokensEstimate: estimateMessagesTokens(messages),
      trimmed: false
    }
  }

  const currentEstimate = estimateMessagesTokens(messages)
  if (currentEstimate <= maxInputTokens) {
    return { messages, inputTokensEstimate: currentEstimate, trimmed: false }
  }

  const nextMessages = messages.map((message) => ({ ...message }))
  for (let index = nextMessages.length - 1; index >= 0; index--) {
    const message = nextMessages[index]
    if (
      !message ||
      message.role === 'system' ||
      message.content.length <= 120
    ) {
      continue
    }

    const marker =
      '（前文上下文因模型输入预算已裁剪，仅保留末尾关键指令和最近上下文。）\n'
    const minChars = Math.min(message.content.length, 200)
    let low = minChars
    let high = message.content.length
    let best = message.content.slice(-minChars)

    while (low <= high) {
      const mid = Math.floor((low + high) / 2)
      const candidate = marker + message.content.slice(-mid)
      nextMessages[index] = { ...message, content: candidate }
      const estimate = estimateMessagesTokens(nextMessages)
      if (estimate <= maxInputTokens) {
        best = candidate
        low = mid + 1
      } else {
        high = mid - 1
      }
    }

    nextMessages[index] = { ...message, content: best }
    const nextEstimate = estimateMessagesTokens(nextMessages)
    if (nextEstimate <= maxInputTokens) {
      return {
        messages: nextMessages,
        inputTokensEstimate: nextEstimate,
        trimmed: true
      }
    }
  }

  return {
    messages: nextMessages,
    inputTokensEstimate: estimateMessagesTokens(nextMessages),
    trimmed: true
  }
}

export function prepareBudgetedAiOptions(
  options: AiRequestOptions,
  input: Omit<TokenBudgetInput, 'messages'>
): PreparedBudgetedAiOptions {
  const budget = buildTokenBudget({ ...input, messages: options.messages })
  const trimmed = trimMessagesToTokenBudget(
    options.messages,
    budget.maxInputTokens
  )

  return {
    options: {
      ...options,
      messages: trimmed.messages,
      maxTokens: budget.maxOutputTokens
    },
    budget: {
      contextWindowTokens: budget.contextWindowTokens,
      maxInputTokens: budget.maxInputTokens,
      maxOutputTokens: budget.maxOutputTokens,
      inputTokensEstimate: trimmed.inputTokensEstimate,
      inputTrimmed: trimmed.trimmed,
      inputOverBudget: budget.inputOverBudget,
      outputWasReduced: budget.outputWasReduced
    }
  }
}

export async function recordUsage(
  ctx: StreamContext,
  inputTokens: number,
  outputTokens: number
) {
  if (!inputTokens && !outputTokens) return
  try {
    let estimatedCost: string | null = null
    const costRate = await ctx.em.findOne(ModelCostRateSchema, {
      user: ctx.userId,
      model: ctx.model
    })
    if (costRate) {
      const cost =
        (inputTokens * parseFloat(costRate.inputCostPer1k)) / 1000 +
        (outputTokens * parseFloat(costRate.outputCostPer1k)) / 1000
      estimatedCost = cost.toFixed(6)
    }
    ctx.em.create(TokenUsageSchema, {
      user: ctx.userId,
      aiConfig: ctx.configId,
      tokensInput: inputTokens,
      tokensOutput: outputTokens,
      estimatedCost
    })
    await ctx.em.flush()
  } catch (e) {
    console.warn('[ai-stream] Failed to record token usage:', e)
  }
}

export interface StreamResponseOptions {
  parseJsonResult?: boolean | 'array' | 'object'
  transformFullContent?: (content: string) => string
  emptyMessage?: string
  /** 截断时自动续写补全。默认 true。parseJsonResult 为真时自动用 JSON 续写指令 + 不剪半句。 */
  continueOnTruncation?: boolean
  /** 续写轮的输入预算（透传 budgeted.budget.maxInputTokens），保证续写轮也守输入上限。 */
  maxInputTokens?: number | null
  /**
   * done 时用它产出 parsedJson（候选专用解析器，替代通用 parsePartialJsonArray）。
   * 视为 JSON 输出（走 JSON 续写指令 + 不剪半句）。空结果时解析器可抛错，错误信息会下发给前端。
   */
  parseResult?: (content: string) => unknown
}

interface StreamCollector {
  fullContent: string
  inputTokens: number
  outputTokens: number
  truncated: boolean
}

export interface CollectedAiStream {
  content: string
  inputTokens: number
  outputTokens: number
  truncated: boolean
}

function setSSEHeaders(event: H3Event) {
  setResponseHeaders(event, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  })
}

async function collectStream(
  options: AiRequestOptions,
  signal: AbortSignal,
  onChunk: (content: string) => void
): Promise<StreamCollector> {
  let fullContent = ''
  let inputTokens = 0
  let outputTokens = 0
  let truncated = false

  for await (const chunk of streamAi({ ...options, stream: true, signal })) {
    if (chunk.content) {
      fullContent += chunk.content
      onChunk(chunk.content)
    }
    if (chunk.usage) {
      inputTokens = chunk.usage.prompt_tokens || inputTokens
      outputTokens = chunk.usage.completion_tokens || outputTokens
    }
    if (chunk.truncated) truncated = true
    if (chunk.done) break
  }

  if (!inputTokens && !outputTokens && fullContent) {
    outputTokens = estimateTokens(fullContent)
  }

  return { fullContent, inputTokens, outputTokens, truncated }
}

export async function collectAiStreamWithUsage(
  options: AiRequestOptions,
  signal: AbortSignal = new AbortController().signal,
  continuation?: ContinuationOptions
): Promise<CollectedAiStream> {
  const result = await streamWithContinuation(
    options,
    signal,
    () => {},
    continuation ?? {}
  )
  return {
    content: result.fullContent,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    truncated: result.finalTruncated
  }
}

/** 去空白可见字数（中文长度的稳定度量，避免 token 估算误差）。 */
function visibleLength(text: string): number {
  return text.replace(/\s/g, '').length
}

/**
 * 截断恢复用：把末尾「不完整的半句」剪掉，只保留到最后一个句末标点/换行处，
 * 避免续写轮次用尽后仍把半句正文落库。整段无任何句末标记时原样返回。
 */
export function trimToCompleteEnding(text: string): string {
  const enders = '。！？!?…”』」\n'
  for (let i = text.length - 1; i >= 0; i--) {
    if (enders.includes(text[i]!)) {
      return i < text.length - 1 ? text.slice(0, i + 1) : text
    }
  }
  return text
}

const CONTINUATION_PROMPT =
  '请从上文断点处自然续写，不要重复已有内容，不要添加任何标题或分隔符，写到一个完整的段落结尾处停止。'

/** 结构化/JSON 输出被截断时的续写指令：续 JSON 而非续正文。 */
export const JSON_CONTINUATION_PROMPT =
  '请从断点处继续输出剩余内容，不要重复已输出部分，不要使用代码块或解释文字，直到 JSON 完整闭合后停止。'

export interface ContinuationOptions {
  /** 最多续写轮数（不含首轮），默认 3 */
  maxRounds?: number
  /** 续写轮次仅携带已生成内容末尾字符数，避免完整正文反复挤占上下文。默认 3000 */
  continuationTailChars?: number
  /** 每轮续写追加断点尾段后，仍按该输入预算裁剪 messages。 */
  maxInputTokens?: number | null
  /** 目标正文字数（可选）：未达 90% 也会触发续写。P0 默认不传，仅靠截断信号驱动。 */
  targetWords?: number
  /** 轮间中止检查（如批量的「任务已取消」）。返回 true 则停止续写。 */
  checkAbort?: () => Promise<boolean>
  /** 续写指令文案。默认正文版 CONTINUATION_PROMPT；JSON 输出传 JSON_CONTINUATION_PROMPT。 */
  continuationPrompt?: string
  /**
   * 轮数用尽仍被截断时，是否把末尾不完整的半句剪掉。默认 true（正文，避免半句落库）；
   * JSON 输出传 false——交给 salvage 解析补齐括号，剪半句反而会破坏结构。
   */
  trimIncompleteEnding?: boolean
}

export interface ContinuationResult {
  fullContent: string
  inputTokens: number
  outputTokens: number
  /** 末轮是否仍被模型按长度截断 */
  finalTruncated: boolean
  /** 实际续写轮数 */
  rounds: number
}

/**
 * 截断驱动的续写核心：首轮生成后，只要模型因长度被截断（或设了 targetWords 且未达标），
 * 就以「assistant=已写 + user=从断点续写」追加生成，最多 maxRounds 轮。
 * 单章 / 重生 / 批量共用，保证长章节不在句中被切断。任一轮失败/中止即停，返回已得内容。
 */
export async function streamWithContinuation(
  options: AiRequestOptions,
  signal: AbortSignal,
  onChunk: (content: string) => void,
  opts: ContinuationOptions = {}
): Promise<ContinuationResult> {
  const maxRounds = opts.maxRounds ?? 3
  const continuationTailChars = Math.max(
    1,
    Math.floor(opts.continuationTailChars ?? 3000)
  )
  const { targetWords, checkAbort, maxInputTokens } = opts
  const continuationPrompt = opts.continuationPrompt ?? CONTINUATION_PROMPT
  const trimIncompleteEnding = opts.trimIncompleteEnding ?? true

  const first = await collectStream(options, signal, onChunk)
  let fullContent = first.fullContent
  let inputTokens = first.inputTokens
  let outputTokens = first.outputTokens
  let truncated = first.truncated
  let rounds = 0

  const needMore = () =>
    truncated ||
    (targetWords ? visibleLength(fullContent) < targetWords * 0.9 : false)

  while (needMore() && rounds < maxRounds && !signal.aborted && fullContent) {
    if (checkAbort && (await checkAbort())) break
    rounds++
    const continuationContext = fullContent.slice(-continuationTailChars)

    const extendMessages = [
      ...options.messages,
      { role: 'assistant' as const, content: continuationContext },
      { role: 'user' as const, content: continuationPrompt }
    ]
    const continuationMessages = trimMessagesToTokenBudget(
      extendMessages,
      maxInputTokens ?? null
    ).messages
    const next = await collectStream(
      { ...options, messages: continuationMessages },
      signal,
      onChunk
    )
    inputTokens += next.inputTokens
    outputTokens += next.outputTokens
    fullContent += next.fullContent
    truncated = next.truncated
    // 续写返回空内容 → 模型已无更多可写，停止（避免空轮空转；短的完句仍会被拼上）
    if (visibleLength(next.fullContent) === 0) break
  }

  // 轮数用尽仍被截断：剪掉末尾半句，避免半句落库（JSON 输出关掉，交给 salvage 补齐括号）
  if (truncated && rounds >= maxRounds && trimIncompleteEnding) {
    fullContent = trimToCompleteEnding(fullContent)
  }

  return {
    fullContent,
    inputTokens,
    outputTokens,
    finalTruncated: truncated,
    rounds
  }
}

export function createStreamResponse(
  event: H3Event,
  options: AiRequestOptions,
  ctx?: StreamContext,
  responseOpts?: StreamResponseOptions
) {
  setSSEHeaders(event)
  const signal = createRequestSignal(event)

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()
      const send = (data: Record<string, any>) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))

      controller.enqueue(encoder.encode(': connected\n\n'))
      try {
        const isJson = Boolean(
          responseOpts?.parseJsonResult || responseOpts?.parseResult
        )
        const { fullContent, inputTokens, outputTokens } =
          responseOpts?.continueOnTruncation === false ?
            await collectStream(options, signal, (content) =>
              send({ content, done: false })
            )
          : await (async () => {
              const r = await streamWithContinuation(
                options,
                signal,
                (content) => send({ content, done: false }),
                {
                  maxInputTokens: responseOpts?.maxInputTokens ?? null,
                  continuationPrompt:
                    isJson ? JSON_CONTINUATION_PROMPT : CONTINUATION_PROMPT,
                  trimIncompleteEnding: !isJson
                }
              )
              return {
                fullContent: r.fullContent,
                inputTokens: r.inputTokens,
                outputTokens: r.outputTokens
              }
            })()
        const finalContent =
          responseOpts?.transformFullContent?.(fullContent) ?? fullContent

        if (!finalContent) {
          send({
            error: responseOpts?.emptyMessage || 'AI 返回了空内容',
            done: true
          })
          controller.close()
          return
        }

        if (ctx) await recordUsage(ctx, inputTokens, outputTokens)

        const donePayload: Record<string, any> = {
          content: '',
          done: true,
          fullContent: finalContent,
          usage: {
            inputTokens,
            outputTokens
          }
        }
        if (responseOpts?.parseResult) {
          // 候选专用解析器：done 时产出已清洗结果；空结果时解析器抛错 → 下发错误（含模型片段）
          try {
            donePayload.parsedJson = responseOpts.parseResult(finalContent)
          } catch (parseError: any) {
            send({
              error:
                parseError?.message ||
                responseOpts.emptyMessage ||
                'AI 未返回有效结果',
              done: true
            })
            controller.close()
            return
          }
        } else if (responseOpts?.parseJsonResult) {
          // 容错解析 + 截断 salvage：长大纲/长建议被按长度截断时，
          // 也能取出已写完的前 N 条，而非整体丢失（旧实现 JSON.parse 抛错被吞 → 前端拿空）。
          if (responseOpts.parseJsonResult === 'object') {
            const object = parseJsonObjectLike(finalContent)
            if (object) donePayload.parsedJson = object
          } else {
            const arr = parsePartialJsonArray(finalContent)
            if (arr.length) donePayload.parsedJson = arr
          }
        }

        send(donePayload)
        controller.close()
      } catch (error: any) {
        send({ error: error.message || '生成失败', done: true })
        controller.close()
      }
    }
  })

  return new Response(stream)
}

export function createInlineStreamResponse(
  event: H3Event,
  options: AiRequestOptions,
  ctx?: StreamContext,
  opts?: { maxInputTokens?: number | null; continueOnTruncation?: boolean }
) {
  setSSEHeaders(event)
  const signal = createRequestSignal(event)

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()
      const send = (data: Record<string, any>) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))

      controller.enqueue(encoder.encode(': connected\n\n'))
      try {
        const { fullContent, inputTokens, outputTokens } =
          opts?.continueOnTruncation === false ?
            await (async () => {
              const r = await collectStream(options, signal, (content) =>
                send({ content, done: false })
              )
              return {
                fullContent: r.fullContent,
                inputTokens: r.inputTokens,
                outputTokens: r.outputTokens
              }
            })()
          : await (async () => {
              const r = await streamWithContinuation(
                options,
                signal,
                (content) => send({ content, done: false }),
                { maxInputTokens: opts?.maxInputTokens ?? null }
              )
              return {
                fullContent: r.fullContent,
                inputTokens: r.inputTokens,
                outputTokens: r.outputTokens
              }
            })()
        void fullContent

        if (ctx) await recordUsage(ctx, inputTokens, outputTokens)
        send({ content: '', done: true })
        controller.close()
      } catch (err: any) {
        send({ error: err.message || '生成失败', done: true })
        controller.close()
      }
    }
  })

  return new Response(stream)
}

export interface TrackedStreamOptions {
  taskId: number
  trackStats?: boolean
  onComplete?: (fullContent: string) => Promise<void>
  autoExtend?: boolean
  budget?: AiTokenBudgetMetadata
}

export function createTrackedStreamResponse(
  event: H3Event,
  options: AiRequestOptions,
  ctx: StreamContext,
  tracked: TrackedStreamOptions
) {
  setSSEHeaders(event)
  const signal = createRequestSignal(event)

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()
      const send = (data: Record<string, any>) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))

      controller.enqueue(encoder.encode(': connected\n\n'))
      try {
        const maxRounds = tracked.autoExtend === false ? 0 : 3
        const {
          fullContent,
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          finalTruncated
        } = await streamWithContinuation(
          options,
          signal,
          (content) => send({ content, done: false }),
          { maxRounds, maxInputTokens: tracked.budget?.maxInputTokens ?? null }
        )

        if (!fullContent) {
          await ctx.em.nativeUpdate(
            GenerationTaskSchema,
            { id: tracked.taskId },
            {
              status: 'failed',
              error: 'AI 返回了空内容'
            }
          )
          send({ error: 'AI 返回了空内容', done: true })
          controller.close()
          return
        }

        const totalTokens = totalInputTokens + totalOutputTokens

        await ctx.em.nativeUpdate(
          GenerationTaskSchema,
          { id: tracked.taskId },
          {
            status: 'completed',
            result: fullContent,
            tokensUsed: totalTokens,
            completedAt: new Date()
          }
        )

        await recordUsage(ctx, totalInputTokens, totalOutputTokens)
        if (tracked.trackStats) await recordAiGeneration(ctx.em, ctx.userId)
        if (tracked.onComplete && fullContent)
          await tracked.onComplete(fullContent)

        send({
          content: '',
          done: true,
          taskId: tracked.taskId,
          truncated: finalTruncated,
          budget: tracked.budget
        })
        controller.close()
      } catch (err: any) {
        await ctx.em.nativeUpdate(
          GenerationTaskSchema,
          { id: tracked.taskId },
          {
            status: 'failed',
            error: err.message
          }
        )
        send({ error: err.message, done: true })
        controller.close()
      }
    }
  })

  return new Response(stream)
}
