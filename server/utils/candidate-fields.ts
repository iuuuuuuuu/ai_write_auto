/**
 * 候选解析的共享字段工具。配合 json-salvage 的 parsePartialJsonArray（数组容错 + 截断 salvage），
 * 各候选 util（大纲/剧情/开头候选）只需定义候选形状 + 字段映射，无需各自重写 JSON 清洗。
 * 纯函数，便于单测。
 */

export function clampCount(
  count: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const parsed =
    typeof count === 'number' && Number.isFinite(count) ?
      Math.floor(count)
    : fallback
  return Math.min(max, Math.max(min, parsed))
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 取记录里第一个非空字符串字段（按 keys 优先级）。 */
export function firstText(
  record: Record<string, unknown>,
  keys: string[]
): string {
  for (const key of keys) {
    const text = normalizeText(record[key])
    if (text) return text
  }
  return ''
}

/** 数组 → 逐项 trim 过滤；字符串 → 按换行/中英文分号切分。其余 → []。 */
export function normalizeTextList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeText(item)).filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(/\n|；|;/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

export function makePromptEchoDetector(markers: string[]) {
  return (value: string): boolean =>
    markers.some((marker) => value.includes(marker))
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
