import { describe, it, expect } from 'vitest'
import {
  parseChapterPlanCandidates,
  clampChapterPlanCandidateCount,
  chapterPlanCandidatesOutputTokens
} from '../server/utils/chapter-plan-candidates'

const fullCandidate = {
  label: '权谋路线',
  goal: '拿到密信',
  conflict: '被太后耳目盯上',
  turningPoint: '密信内容反转',
  beats: ['潜入', '取信', '脱身'],
  mustInclude: ['密室'],
  avoid: ['提前暴露身份'],
  interestHooks: ['章末追兵'],
  pacing: '逐步紧张',
  protocol: '宫人称小主'
}

describe('clampChapterPlanCandidateCount', () => {
  it('钳制到 [1, 5]，默认 3', () => {
    expect(clampChapterPlanCandidateCount(undefined)).toBe(3)
    expect(clampChapterPlanCandidateCount(0)).toBe(1)
    expect(clampChapterPlanCandidateCount(99)).toBe(5)
  })
})

describe('chapterPlanCandidatesOutputTokens', () => {
  it('随数量给足输出预算', () => {
    expect(chapterPlanCandidatesOutputTokens(1)).toBe(3600)
    expect(chapterPlanCandidatesOutputTokens(3)).toBe(4800)
  })
})

describe('parseChapterPlanCandidates', () => {
  it('解析完整 plan 变体', () => {
    const raw = JSON.stringify([fullCandidate])
    const result = parseChapterPlanCandidates(raw, 3)
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual(fullCandidate)
  })

  it('缺少目标/冲突/转折/节拍的候选被过滤', () => {
    const raw = JSON.stringify([
      { goal: '只有目标' },
      fullCandidate
    ])
    const result = parseChapterPlanCandidates(raw, 3)
    expect(result).toHaveLength(1)
    expect(result[0]?.label).toBe('权谋路线')
  })

  it('截断 salvage：取回已写完的候选，不报错', () => {
    const truncated =
      JSON.stringify([fullCandidate]).slice(0, -1) +
      ',{"label":"被截断","goal":"x'
    const result = parseChapterPlanCandidates(truncated, 3)
    expect(result.length).toBeGreaterThanOrEqual(1)
    expect(result[0]?.goal).toBe('拿到密信')
  })

  it('无有效候选时抛错', () => {
    expect(() => parseChapterPlanCandidates('[]', 3)).toThrow()
  })
})
