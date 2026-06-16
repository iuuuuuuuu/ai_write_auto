import { parsePartialJsonArray } from './json-salvage'
import {
  clampCount,
  firstText,
  isPlainRecord,
  makePromptEchoDetector
} from './candidate-fields'

/** 正文开头候选：一段可作为本章开头的正文片段 + 钩子说明 + 基调。 */
export interface ProseOpeningCandidate {
  opening: string
  hook: string
  tone: string
}

export const MIN_PROSE_OPENING_CANDIDATES = 1
export const MAX_PROSE_OPENING_CANDIDATES = 5

export function clampProseOpeningCandidateCount(count: unknown): number {
  return clampCount(
    count,
    MIN_PROSE_OPENING_CANDIDATES,
    MAX_PROSE_OPENING_CANDIDATES,
    3
  )
}

export function proseOpeningCandidatesOutputTokens(count: number): number {
  // 每个候选是数百字开头正文（中文约 2-3 token/字）；给足上限，截断由续写兜底
  return Math.max(3000, clampProseOpeningCandidateCount(count) * 1400)
}

const includesPromptEcho = makePromptEchoDetector([
  '本章大纲：',
  '剧情计划：',
  '字段要求',
  '严格 JSON',
  '每个元素',
  '请写'
])

function isReasonableOpening(value: string): boolean {
  if (!value) return false
  if (includesPromptEcho(value)) return false
  return true
}

function toCandidate(item: unknown): ProseOpeningCandidate | null {
  if (!isPlainRecord(item)) return null
  const opening = firstText(item, ['opening', '开头', 'content', '正文'])
  if (!isReasonableOpening(opening)) return null
  return {
    opening,
    hook: firstText(item, ['hook', '钩子', '看点']),
    tone: firstText(item, ['tone', '基调', '风格']) || '通用'
  }
}

export function parseProseOpeningCandidates(
  raw: string,
  requestedCount: number
): ProseOpeningCandidate[] {
  const candidates = parsePartialJsonArray(raw)
    .map(toCandidate)
    .filter((item): item is ProseOpeningCandidate => Boolean(item))
    .slice(0, clampProseOpeningCandidateCount(requestedCount))
  if (!candidates.length) {
    throw new Error('AI 未返回有效开头候选')
  }
  return candidates
}
