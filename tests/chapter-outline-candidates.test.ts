import { describe, it, expect } from 'vitest'
import {
  parseChapterOutlineCandidates,
  clampChapterOutlineCandidateCount,
  chapterOutlineCandidatesOutputTokens
} from '../server/utils/chapter-outline-candidates'

describe('clampChapterOutlineCandidateCount', () => {
  it('钳制到 [1, 8]，默认 3', () => {
    expect(clampChapterOutlineCandidateCount(undefined)).toBe(3)
    expect(clampChapterOutlineCandidateCount(0)).toBe(1)
    expect(clampChapterOutlineCandidateCount(99)).toBe(8)
    expect(clampChapterOutlineCandidateCount(4)).toBe(4)
  })
})

describe('chapterOutlineCandidatesOutputTokens', () => {
  it('随数量给足输出预算', () => {
    expect(chapterOutlineCandidatesOutputTokens(1)).toBe(2400)
    expect(chapterOutlineCandidatesOutputTokens(3)).toBe(3600)
  })
})

describe('parseChapterOutlineCandidates', () => {
  it('解析干净数组', () => {
    const raw =
      '[{"summary":"主角进宫","angle":"权谋","focus":["试探","站队"]},{"summary":"密会","angle":"情感","focus":["信任"]}]'
    const result = parseChapterOutlineCandidates(raw, 3)
    expect(result).toHaveLength(2)
    expect(result[0]).toEqual({
      summary: '主角进宫',
      angle: '权谋',
      focus: ['试探', '站队']
    })
  })

  it('剥代码围栏', () => {
    const raw = '```json\n[{"summary":"开局","angle":"日常","focus":[]}]\n```'
    expect(parseChapterOutlineCandidates(raw, 1)[0]?.summary).toBe('开局')
  })

  it('截断 salvage：少于请求数量也不报错，取回已写完的候选', () => {
    const truncated =
      '[{"summary":"完整的第一个候选","angle":"权谋","focus":["A"]},{"summary":"第二个被截断'
    const result = parseChapterOutlineCandidates(truncated, 3)
    expect(result.length).toBeGreaterThanOrEqual(1)
    expect(result[0]?.summary).toBe('完整的第一个候选')
  })

  it('裁剪到请求数量', () => {
    const raw =
      '[{"summary":"a","angle":"x","focus":[]},{"summary":"b","angle":"y","focus":[]},{"summary":"c","angle":"z","focus":[]}]'
    expect(parseChapterOutlineCandidates(raw, 2)).toHaveLength(2)
  })

  it('无有效候选时抛错', () => {
    expect(() => parseChapterOutlineCandidates('不是 JSON', 3)).toThrow()
    expect(() => parseChapterOutlineCandidates('[]', 3)).toThrow()
  })
})
