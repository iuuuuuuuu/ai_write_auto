export interface DescriptionCandidate {
  label: string
  style: string
  description: string
  strengths: string[]
  riskNotes: string[]
}

export const MIN_DESCRIPTION_CANDIDATES = 1
export const MAX_DESCRIPTION_CANDIDATES = 6

export function clampDescriptionCandidateCount(count: unknown): number {
  const parsed =
    typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : 3
  return Math.min(
    MAX_DESCRIPTION_CANDIDATES,
    Math.max(MIN_DESCRIPTION_CANDIDATES, parsed)
  )
}

export function descriptionCandidatesOutputTokens(count: number): number {
  return Math.max(1600, clampDescriptionCandidateCount(count) * 800)
}

function stripAiWrappers(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\|?think\|?>[\s\S]*?<\/?\|?think\|?>/gi, '')
    .replace(/```(?:json|javascript|js|markdown|md|text)?\s*/gi, '')
    .replace(/```/g, '')
    .trim()
}

function escapeLineBreaksInsideJsonStrings(raw: string): string {
  let result = ''
  let inString = false
  let escaped = false

  for (const char of raw) {
    if (escaped) {
      result += char
      escaped = false
      continue
    }

    if (char === '\\') {
      result += char
      escaped = true
      continue
    }

    if (char === '"') {
      result += char
      inString = !inString
      continue
    }

    if (inString && (char === '\n' || char === '\r')) {
      result += '\\n'
      continue
    }

    result += char
  }

  return result
}

function removeTrailingCommasOutsideJsonStrings(raw: string): string {
  let result = ''
  let inString = false
  let escaped = false

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]

    if (escaped) {
      result += char
      escaped = false
      continue
    }

    if (char === '\\') {
      result += char
      escaped = true
      continue
    }

    if (char === '"') {
      result += char
      inString = !inString
      continue
    }

    if (!inString && char === ',') {
      let cursor = index + 1
      while (cursor < raw.length && /\s/.test(raw[cursor] || '')) {
        cursor += 1
      }
      if (raw[cursor] === '}' || raw[cursor] === ']') continue
    }

    result += char
  }

  return result
}

function extractJsonText(raw: string): string {
  const stripped = stripAiWrappers(raw)
  if (stripped.startsWith('[') || stripped.startsWith('{')) return stripped

  const arrayStart = stripped.indexOf('[')
  const arrayEnd = stripped.lastIndexOf(']')
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    return stripped.slice(arrayStart, arrayEnd + 1)
  }

  const objectStart = stripped.indexOf('{')
  const objectEnd = stripped.lastIndexOf('}')
  if (objectStart >= 0 && objectEnd > objectStart) {
    return stripped.slice(objectStart, objectEnd + 1)
  }

  return stripped
}

function extractCompleteJsonObjectTexts(raw: string): string[] {
  const objectTexts: string[] = []
  let objectStart = -1
  let depth = 0
  let inString = false
  let escaped = false

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]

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

    if (char === '{') {
      if (depth === 0) objectStart = index
      depth += 1
      continue
    }

    if (char === '}') {
      depth -= 1
      if (depth === 0 && objectStart >= 0) {
        objectTexts.push(raw.slice(objectStart, index + 1))
        objectStart = -1
      }
    }
  }

  return objectTexts
}

function parseJsonObjectCandidates(raw: string): unknown[] {
  const stripped = stripAiWrappers(raw)
  const arrayStart = stripped.indexOf('[')
  if (arrayStart < 0) return []

  return extractCompleteJsonObjectTexts(stripped.slice(arrayStart))
    .map((objectText) => {
      try {
        return JSON.parse(
          removeTrailingCommasOutsideJsonStrings(
            escapeLineBreaksInsideJsonStrings(objectText)
          )
        )
      } catch {
        return null
      }
    })
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object' && !Array.isArray(item))
    )
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeTextList(value: unknown): string[] {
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

function firstText(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const text = normalizeText(record[key])
    if (text) return text
  }
  return ''
}

function pickCandidateArray(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed
  if (!parsed || typeof parsed !== 'object') return []

  const record = parsed as Record<string, unknown>
  const candidates = record.candidates || record.descriptions || record.items
  if (Array.isArray(candidates)) return candidates
  if (firstText(record, ['description', '简介', 'content'])) return [record]
  return []
}

const PROMPT_ECHO_MARKERS = [
  '字段要求',
  '标题：',
  '类型：',
  '用户想法：',
  '严格 JSON',
  '每个元素必须包含',
  '请根据用户想法'
]

function includesPromptEcho(value: string): boolean {
  return PROMPT_ECHO_MARKERS.some((marker) => value.includes(marker))
}

function isReasonableDescription(value: string): boolean {
  if (!value) return false
  if (includesPromptEcho(value)) return false
  if (value.length > 800) return false
  return true
}

function toCandidate(item: unknown): DescriptionCandidate | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const description = firstText(record, ['description', '简介', 'content'])
  const label = firstText(record, ['label', '标签', 'title', '标题'])
  const style = firstText(record, ['style', '风格', 'tone', '语气'])
  const strengths = normalizeTextList(
    record.strengths || record['亮点'] || record.highlights
  )
  const riskNotes = normalizeTextList(
    record.riskNotes || record.risk_notes || record['风险提示']
  )

  if (!isReasonableDescription(description)) return null
  if (includesPromptEcho([label, style, description].join('\n'))) return null

  return {
    label: label || style || '简介候选',
    style: style || label || '通用风格',
    description,
    strengths,
    riskNotes
  }
}

export function parseDescriptionCandidates(
  raw: string,
  requestedCount: number
): DescriptionCandidate[] {
  let parsed: unknown
  const jsonText = extractJsonText(raw)
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    try {
      parsed = JSON.parse(
        removeTrailingCommasOutsideJsonStrings(
          escapeLineBreaksInsideJsonStrings(jsonText)
        )
      )
    } catch {
      const jsonObjectCandidates = parseJsonObjectCandidates(raw)
      if (jsonObjectCandidates.length) {
        parsed = jsonObjectCandidates
      } else {
        throw new Error('AI 未返回有效简介候选')
      }
    }
  }

  const candidates = pickCandidateArray(parsed)
    .map(toCandidate)
    .filter((item): item is DescriptionCandidate => Boolean(item))
    .slice(0, clampDescriptionCandidateCount(requestedCount))

  if (!candidates.length) throw new Error('AI 未返回有效简介候选')
  return candidates
}
