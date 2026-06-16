import { parsePartialJsonArray } from './json-salvage'
import {
  clampCount,
  firstText,
  isPlainRecord,
  makePromptEchoDetector,
  normalizeTextList
} from './candidate-fields'

/** 本章大纲候选：一段可直接落库的大纲正文 + 切入角度 + 侧重点。 */
export interface ChapterOutlineCandidate {
  summary: string
  angle: string
  focus: string[]
}

export const MIN_CHAPTER_OUTLINE_CANDIDATES = 1
export const MAX_CHAPTER_OUTLINE_CANDIDATES = 8

export function clampChapterOutlineCandidateCount(count: unknown): number {
  return clampCount(
    count,
    MIN_CHAPTER_OUTLINE_CANDIDATES,
    MAX_CHAPTER_OUTLINE_CANDIDATES,
    3
  )
}

export function chapterOutlineCandidatesOutputTokens(count: number): number {
  // 每个候选是一段大纲正文（中文约 2-3 token/字）；给足上限，截断由续写兜底
  return Math.max(2400, clampChapterOutlineCandidateCount(count) * 1200)
}

const includesPromptEcho = makePromptEchoDetector([
  '小说标题：',
  '世界观设定：',
  '已有章节大纲：',
  '目标章节：',
  '字段要求',
  '严格 JSON',
  '每个元素'
])

function isReasonableSummary(value: string): boolean {
  if (!value) return false
  if (includesPromptEcho(value)) return false
  return true
}

function toCandidate(item: unknown): ChapterOutlineCandidate | null {
  if (!isPlainRecord(item)) return null
  const summary = firstText(item, ['summary', '大纲', 'description', '正文'])
  const angle = firstText(item, ['angle', '角度', 'theme', '主题'])
  const focus = normalizeTextList(item.focus || item['侧重'] || item.keyPoints)
  if (!isReasonableSummary(summary)) return null
  if (includesPromptEcho([angle, summary].join('\n'))) return null
  return {
    summary,
    angle: angle || '通用',
    focus
  }
}

export function parseChapterOutlineCandidates(
  raw: string,
  requestedCount: number
): ChapterOutlineCandidate[] {
  const candidates = parsePartialJsonArray(raw)
    .map(toCandidate)
    .filter((item): item is ChapterOutlineCandidate => Boolean(item))
    .slice(0, clampChapterOutlineCandidateCount(requestedCount))
  if (!candidates.length) {
    throw new Error('AI 未返回有效大纲候选')
  }
  return candidates
}
