import { describe, it, expect } from 'vitest'
import {
  parseProseOpeningCandidates,
  clampProseOpeningCandidateCount,
  proseOpeningCandidatesOutputTokens
} from '../server/utils/prose-opening-candidates'

describe('clampProseOpeningCandidateCount', () => {
  it('钳制到 [1, 5]，默认 3', () => {
    expect(clampProseOpeningCandidateCount(undefined)).toBe(3)
    expect(clampProseOpeningCandidateCount(0)).toBe(1)
    expect(clampProseOpeningCandidateCount(99)).toBe(5)
  })
})

describe('proseOpeningCandidatesOutputTokens', () => {
  it('随数量给足输出预算', () => {
    expect(proseOpeningCandidatesOutputTokens(1)).toBe(3000)
    expect(proseOpeningCandidatesOutputTokens(3)).toBe(4200)
  })
})

describe('parseProseOpeningCandidates', () => {
  it('解析干净数组', () => {
    const raw =
      '[{"opening":"夜色压城。","hook":"追兵将至","tone":"压迫"},{"opening":"她睁开眼。","hook":"穿越","tone":"悬疑"}]'
    const result = parseProseOpeningCandidates(raw, 3)
    expect(result).toHaveLength(2)
    expect(result[0]).toEqual({
      opening: '夜色压城。',
      hook: '追兵将至',
      tone: '压迫'
    })
  })

  it('tone 缺省为通用', () => {
    const raw = '[{"opening":"开头正文"}]'
    expect(parseProseOpeningCandidates(raw, 1)[0]?.tone).toBe('通用')
  })

  it('截断 salvage：取回已写完的开头，不报错', () => {
    const truncated =
      '[{"opening":"完整的第一个开头","hook":"钩子","tone":"基调"},{"opening":"第二个被截断的开头'
    const result = parseProseOpeningCandidates(truncated, 3)
    expect(result.length).toBeGreaterThanOrEqual(1)
    expect(result[0]?.opening).toBe('完整的第一个开头')
  })

  it('无有效候选时抛错', () => {
    expect(() => parseProseOpeningCandidates('[]', 3)).toThrow()
  })
})
