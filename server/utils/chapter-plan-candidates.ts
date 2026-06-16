import { parsePartialJsonArray } from './json-salvage'
import {
  clampCount,
  firstText,
  isPlainRecord,
  makePromptEchoDetector,
  normalizeTextList
} from './candidate-fields'

/**
 * 大致剧情候选：一个完整 plan 变体的可编辑文本字段（与前端 chapterPlanForm 对齐）。
 * id 类字段（characters/plotThreadActions 等）不在候选里生成，选中后由工作流补齐。
 */
export interface ChapterPlanCandidate {
  label: string
  goal: string
  conflict: string
  turningPoint: string
  beats: string[]
  mustInclude: string[]
  avoid: string[]
  interestHooks: string[]
  pacing: string
  protocol: string
}

export const MIN_CHAPTER_PLAN_CANDIDATES = 1
export const MAX_CHAPTER_PLAN_CANDIDATES = 5

export function clampChapterPlanCandidateCount(count: unknown): number {
  return clampCount(
    count,
    MIN_CHAPTER_PLAN_CANDIDATES,
    MAX_CHAPTER_PLAN_CANDIDATES,
    3
  )
}

export function chapterPlanCandidatesOutputTokens(count: number): number {
  // 每个候选含 9 个字段（含 3 个列表），中文约 2-3 token/字，单个可达 ~1200 token；给足上限
  return Math.max(3600, clampChapterPlanCandidateCount(count) * 1600)
}

const includesPromptEcho = makePromptEchoDetector([
  '小说标题：',
  '本章大纲：',
  '字段要求',
  '严格 JSON',
  '每个元素',
  '本章目标',
  '核心冲突'
])

function toCandidate(item: unknown): ChapterPlanCandidate | null {
  if (!isPlainRecord(item)) return null
  const goal = firstText(item, ['goal', '本章目标', '目标'])
  const conflict = firstText(item, ['conflict', '核心冲突', '冲突'])
  const turningPoint = firstText(item, ['turningPoint', '关键转折', '转折'])
  const beats = normalizeTextList(item.beats || item['剧情节拍'] || item['节拍'])
  // 至少要有目标 + 冲突 + 转折 + 节拍才算可用候选
  if (!goal || !conflict || !turningPoint || !beats.length) return null
  if (includesPromptEcho([goal, conflict, turningPoint].join('\n'))) return null
  return {
    label: firstText(item, ['label', '标签', 'angle', '方向']) || '剧情候选',
    goal,
    conflict,
    turningPoint,
    beats,
    mustInclude: normalizeTextList(item.mustInclude || item['必须出现']),
    avoid: normalizeTextList(item.avoid || item['避免出现']),
    interestHooks: normalizeTextList(item.interestHooks || item['兴趣钩子']),
    pacing: firstText(item, ['pacing', '情绪节奏', '节奏', '情绪/节奏']),
    protocol: firstText(item, ['protocol', '称谓设定', '称谓或设定补充', '设定'])
  }
}

export function parseChapterPlanCandidates(
  raw: string,
  requestedCount: number
): ChapterPlanCandidate[] {
  const candidates = parsePartialJsonArray(raw)
    .map(toCandidate)
    .filter((item): item is ChapterPlanCandidate => Boolean(item))
    .slice(0, clampChapterPlanCandidateCount(requestedCount))
  if (!candidates.length) {
    throw new Error('AI 未返回有效剧情计划候选')
  }
  return candidates
}
