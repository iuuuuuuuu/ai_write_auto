/**
 * 容错解析 LLM 输出里的「JSON 数组」。统一了原先散落四处的同源实现：
 * plot-threads 的 parsePlotThreads、extract-characters 端点、outline-autofill 的
 * parseOutlineArray、ai-stream 的 parseJsonResult。
 *
 * 解析分三档逐级兜底：
 *   1) 剥 ```json fence 后贪婪匹配 [...] 整体解析（最常见：干净数组，或数组后跟解释文字）
 *   2) 整体解析：直接是数组则返回；是对象则取已知包装字段里的数组
 *   3) 截断 salvage：从首个 '[' 截到最后一个完整对象的 '}'，补未闭合的引号/花括号/方括号
 *
 * 任何情况都不抛错，彻底失败返回 []。逐项结构校验交给调用方（各方已有自己的 map/filter）。
 * 纯函数，便于单测。
 */

/** AI 偶尔把数组裹进对象里返回，按优先级在这些字段里找数组。 */
const WRAPPER_KEYS = [
  'issues',
  'suggestions',
  'queries',
  'outlines',
  'chapters',
  'problems',
  'items',
  'data',
  'results',
  'candidates',
  'directions'
] as const
const OBJECT_WRAPPER_KEYS = ['data', 'result', 'item', 'payload'] as const

function stripJsonFence(raw: string): string {
  return raw
    .replace(/^```(?:json|JSON)?\s*\n?/gm, '')
    .replace(/\n?```\s*$/gm, '')
    .trim()
}

export function parsePartialJsonArray(raw: string): unknown[] {
  if (!raw) return []
  const cleaned = stripJsonFence(raw)
  if (!cleaned) return []

  // 1) 贪婪匹配 [...] 整体解析
  const greedy = cleaned.match(/\[[\s\S]*\]/)
  if (greedy) {
    try {
      const arr = JSON.parse(greedy[0])
      if (Array.isArray(arr)) return arr
    } catch {
      /* 落到下一档 */
    }
  }

  // 2) 整体解析：数组直接返回；对象则取包装字段里的数组
  try {
    const whole = JSON.parse(cleaned)
    if (Array.isArray(whole)) return whole
    if (whole && typeof whole === 'object') {
      for (const key of WRAPPER_KEYS) {
        const v = (whole as Record<string, unknown>)[key]
        if (Array.isArray(v)) return v
      }
    }
  } catch {
    /* 落到下一档 */
  }

  // 3) 截断 salvage：截到最后一个完整对象，补齐括号再解析，取已写完的前 N 个
  const open = cleaned.indexOf('[')
  const lastClose = cleaned.lastIndexOf('}')
  if (open >= 0 && lastClose > open) {
    let fix = cleaned.slice(open, lastClose + 1)
    if (fix.split('"').length % 2 === 0) fix += '"' // 引号成奇数 → 补一个收尾
    const opens = (fix.match(/\{/g) || []).length
    const closes = (fix.match(/\}/g) || []).length
    for (let i = 0; i < opens - closes; i++) fix += '}'
    fix += ']'
    try {
      const arr = JSON.parse(fix)
      if (Array.isArray(arr)) return arr
    } catch {
      /* 仍失败 → 返回空 */
    }
  }

  return []
}

export const parseJsonArrayLike = parsePartialJsonArray

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function findBalancedObjectSlice(value: string): string | null {
  const start = value.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < value.length; index++) {
    const char = value[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (char === '{') depth++
    if (char === '}') {
      depth--
      if (depth === 0) return value.slice(start, index + 1)
    }
  }
  return null
}

/**
 * 截断 salvage：对象被按 token 长度截断（JSON 半截）时，补齐未闭合的字符串/花括号再解析，
 * 尽量保住已写完的字段。两档兜底：
 *   A) 直接闭合当前未结束的字符串和所有未闭合花括号（保住首个被截断字段的部分值）
 *   B) 退回到最后一个顶层完整字段（最后一个 depth=1 的逗号处）再闭合，丢弃半截的尾字段
 * 与 parsePartialJsonArray 的截断 salvage 同源，覆盖 worldbuilding 等单对象 JSON 端点。
 */
function salvageTruncatedObject(value: string): Record<string, unknown> | null {
  const start = value.indexOf('{')
  if (start < 0) return null

  let depth = 0
  let inString = false
  let escaped = false
  let lastTopLevelComma = -1
  for (let index = start; index < value.length; index++) {
    const char = value[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (char === '{') depth++
    else if (char === '}') depth--
    else if (char === ',' && depth === 1) lastTopLevelComma = index
  }

  const closeBraces = (fragment: string, openDepth: number, open: boolean) => {
    let fixed = fragment
    if (open) fixed += '"'
    for (let i = 0; i < openDepth; i++) fixed += '}'
    return fixed
  }

  // A) 闭合当前字符串 + 未闭合花括号
  const candidateA = closeBraces(value.slice(start), depth, inString)
  // B) 截到最后一个完整顶层字段再闭合
  const candidateB =
    lastTopLevelComma > start ?
      value.slice(start, lastTopLevelComma) + '}'
    : null

  for (const candidate of [candidateA, candidateB]) {
    if (!candidate) continue
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (isPlainObject(parsed)) return parsed
    } catch {
      /* 尝试下一档 */
    }
  }
  return null
}

export function parseJsonObjectLike(
  raw: string
): Record<string, unknown> | null {
  if (!raw) return null
  const cleaned = stripJsonFence(raw)
  if (!cleaned) return null
  if (cleaned.trimStart().startsWith('[')) return null

  const candidates = [cleaned]
  const balanced = findBalancedObjectSlice(cleaned)
  if (balanced && balanced !== cleaned) candidates.push(balanced)

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown
      if (!isPlainObject(parsed)) continue
      for (const key of OBJECT_WRAPPER_KEYS) {
        const inner = parsed[key]
        if (isPlainObject(inner)) return inner
      }
      return parsed
    } catch {
      /* 尝试下一个候选 */
    }
  }

  // 截断兜底：上面都失败（多半是 JSON 被按长度截断），补齐括号取回已写完的字段
  const salvaged = salvageTruncatedObject(cleaned)
  if (salvaged) {
    for (const key of OBJECT_WRAPPER_KEYS) {
      const inner = salvaged[key]
      if (isPlainObject(inner)) return inner
    }
    return salvaged
  }

  return null
}
