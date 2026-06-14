export interface ChapterDirectionCandidate {
  title: string
  theme: string
  direction: string
  keyBeats: string[]
  riskNotes: string[]
}

export const MIN_CHAPTER_DIRECTION_CANDIDATES = 1
export const MAX_CHAPTER_DIRECTION_CANDIDATES = 8

export function clampChapterDirectionCandidateCount(count: unknown): number {
  const parsed =
    typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : 3
  return Math.min(
    MAX_CHAPTER_DIRECTION_CANDIDATES,
    Math.max(MIN_CHAPTER_DIRECTION_CANDIDATES, parsed)
  )
}

export function chapterDirectionCandidatesOutputTokens(count: number): number {
  // 每个候选含 direction(2-4句)+keyBeats(3-5条)+riskNotes(1-3条)，中文约 2-3 token/字，
  // 单个候选实际可达 ~700 token；再为部分模型未必生效的思考 token 留余量，避免 JSON 数组
  // 在第 2/3 个对象处被截断（解析只保得回已写完的完整对象，截断即少于请求数量）。
  return Math.max(3000, count * 1500)
}

function stripAiWrappers(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\|?think\|?>[\s\S]*?<\/?\|?think\|?>/gi, '')
    .replace(/```(?:json|javascript|js|markdown|md|text)?\s*/gi, '')
    .replace(/```/g, '')
    .trim()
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

const PROMPT_ECHO_MARKERS = [
  '必须返回严格',
  '每个元素包含',
  '字段要求',
  '小说标题：',
  '世界观设定：',
  '已有章节大纲：',
  '目标章节：',
  '用户补充要求：'
]

function includesPromptEcho(value: string): boolean {
  return PROMPT_ECHO_MARKERS.some((marker) => value.includes(marker))
}

function isReasonableTitle(value: string): boolean {
  if (!value) return false
  if (value.includes('\n')) return false
  if (includesPromptEcho(value)) return false
  if (value.length > 24) return false
  return true
}

function firstText(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const text = normalizeText(record[key])
    if (text) return text
  }
  return ''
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

function pickCandidateArray(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed
  if (!parsed || typeof parsed !== 'object') return []

  const record = parsed as Record<string, unknown>
  const candidates = record.candidates || record.directions || record.items
  if (Array.isArray(candidates)) return candidates
  if (
    firstText(record, ['title', '标题', '章节名']) &&
    firstText(record, ['direction', '剧情走向', '方向', '大致剧情'])
  ) {
    return [record]
  }
  return []
}

function parseLabelledBlock(block: string): ChapterDirectionCandidate | null {
  const fieldPattern =
    /(标题|章节名|title|主题|theme|剧情走向|大致剧情|方向|direction|关键节拍|keyBeats|key_beats|风险提示|风险提醒|riskNotes|risk_notes)\s*[:：]?/gi
  const normalized = block.replace(
    /(标题|章节名|title|主题|theme|剧情走向|大致剧情|方向|direction|关键节拍|keyBeats|key_beats|风险提示|风险提醒|riskNotes|risk_notes)\s*[:：]/gi,
    '\n$1：'
  )
  const matches = [...normalized.matchAll(fieldPattern)]
  if (!matches.length) return null

  const fields: Record<string, string> = {}
  for (const [index, match] of matches.entries()) {
    const next = matches[index + 1]
    const key = match[1]
    if (!key) continue
    const start = match.index! + match[0].length
    const end = next?.index ?? normalized.length
    const value = normalized
      .slice(start, end)
      .replace(/^\s*[:：]\s*/, '')
      .trim()
    if (value) fields[key] = value
  }

  const title = firstText(fields, ['标题', '章节名', 'title'])
  const theme = firstText(fields, ['主题', 'theme'])
  const direction = firstText(fields, [
    '剧情走向',
    '大致剧情',
    '方向',
    'direction'
  ])
  if (!isReasonableTitle(title) || !direction) return null
  if (includesPromptEcho([title, theme, direction, block].join('\n')))
    return null

  return {
    title,
    theme: theme || title,
    direction,
    keyBeats: normalizeTextList(
      fields['关键节拍'] || fields.keyBeats || fields.key_beats
    ),
    riskNotes: normalizeTextList(
      fields['风险提示'] ||
        fields['风险提醒'] ||
        fields.riskNotes ||
        fields.risk_notes
    )
  }
}

function parseTextCandidates(raw: string, requestedCount: number) {
  const stripped = stripAiWrappers(raw)
  if (
    !/^\s*(?:\d+[.、)]|[-*])\s+(?:标题|章节名|title)\s*[:：]/i.test(stripped)
  ) {
    return []
  }
  const blocks = stripped
    .split(/(?:^|\n)\s*(?:\d+[.、)]|[-*])\s+(?=标题|章节名|title)/i)
    .map((block) => block.trim())
    .filter(Boolean)
  return blocks
    .map(parseLabelledBlock)
    .filter((item): item is ChapterDirectionCandidate => Boolean(item))
    .slice(0, clampChapterDirectionCandidateCount(requestedCount))
}

export function parseChapterDirectionCandidates(
  raw: string,
  requestedCount: number
): ChapterDirectionCandidate[] {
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
        const textCandidates = parseTextCandidates(raw, requestedCount)
        if (textCandidates.length) return textCandidates
        throw new Error('AI 未返回有效章节方向候选')
      }
    }
  }

  const limit = clampChapterDirectionCandidateCount(requestedCount)
  const candidates = pickCandidateArray(parsed)
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const record = item as Record<string, unknown>
      const candidate: ChapterDirectionCandidate = {
        title: firstText(record, ['title', '标题', '章节名']),
        theme: firstText(record, ['theme', '主题']),
        direction: firstText(record, [
          'direction',
          '剧情走向',
          '大致剧情',
          '方向'
        ]),
        keyBeats: normalizeTextList(
          record.keyBeats || record.key_beats || record['关键节拍']
        ),
        riskNotes: normalizeTextList(
          record.riskNotes ||
            record.risk_notes ||
            record['风险提示'] ||
            record['风险提醒']
        )
      }
      return (
          isReasonableTitle(candidate.title) &&
            candidate.theme &&
            candidate.direction &&
            !includesPromptEcho(
              [
                candidate.title,
                candidate.theme,
                candidate.direction,
                ...candidate.keyBeats,
                ...candidate.riskNotes
              ].join('\n')
            )
        ) ?
          candidate
        : null
    })
    .filter((item): item is ChapterDirectionCandidate => Boolean(item))
    .slice(0, limit)

  if (!candidates.length) {
    throw new Error('AI 未返回有效章节方向候选')
  }

  return candidates
}
