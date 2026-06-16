import { describe, it, expect } from 'vitest'
import { extractCompleteJsonObjects } from '../app/utils/partial-json'

describe('extractCompleteJsonObjects', () => {
  it('完整数组：返回全部对象', () => {
    const r = extractCompleteJsonObjects('[{"a":1},{"a":2}]')
    expect(r).toEqual([{ a: 1 }, { a: 2 }])
  })

  it('半截：只返回已闭合的对象（流式逐张浮现）', () => {
    const r = extractCompleteJsonObjects('[{"a":1},{"a":2},{"a":3')
    expect(r).toEqual([{ a: 1 }, { a: 2 }])
  })

  it('字符串内含花括号/转义引号不误判', () => {
    const r = extractCompleteJsonObjects(
      '[{"s":"含 {括号} 和 \\"引号\\""},{"s":"第二个'
    )
    expect(r).toEqual([{ s: '含 {括号} 和 "引号"' }])
  })

  it('剥离代码围栏', () => {
    const r = extractCompleteJsonObjects('```json\n[{"x":"y"}]\n```')
    expect(r).toEqual([{ x: 'y' }])
  })

  it('嵌套对象只取顶层完整项', () => {
    const r = extractCompleteJsonObjects(
      '[{"a":{"b":1},"c":2},{"a":{"b":'
    )
    expect(r).toEqual([{ a: { b: 1 }, c: 2 }])
  })

  it('尚无数组起始或空串返回空', () => {
    expect(extractCompleteJsonObjects('')).toEqual([])
    expect(extractCompleteJsonObjects('正在生成')).toEqual([])
    expect(extractCompleteJsonObjects('[')).toEqual([])
  })
})
