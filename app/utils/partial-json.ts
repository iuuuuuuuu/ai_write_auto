/**
 * 从「半截 JSON 数组」里增量提取已闭合的顶层对象，用于候选流式生成时让卡片逐张浮现。
 * 与服务端 candidate 解析同源思路（提取完整 {...}），但运行在客户端、且只取已闭合的，
 * 不做补括号 salvage——半截的最后一个对象等下一帧补全后自然出现。纯函数，便于单测。
 */
export function extractCompleteJsonObjects(buffer: string): unknown[] {
  const stripped = buffer
    .replace(/```(?:json|javascript|js|markdown|md|text)?\s*/gi, '')
    .replace(/```/g, '')
  const start = stripped.indexOf('[')
  if (start < 0) return []

  const results: unknown[] = []
  let depth = 0
  let objStart = -1
  let inString = false
  let escaped = false

  for (let i = start + 1; i < stripped.length; i++) {
    const ch = stripped[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (ch === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (ch === '{') {
      if (depth === 0) objStart = i
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0 && objStart >= 0) {
        try {
          results.push(JSON.parse(stripped.slice(objStart, i + 1)))
        } catch {
          /* 单个对象解析失败则跳过 */
        }
        objStart = -1
      }
    } else if (ch === ']' && depth === 0) {
      break
    }
  }

  return results
}
