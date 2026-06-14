import { describe, expect, it } from 'vitest'
import {
  clampDescriptionCandidateCount,
  descriptionCandidatesOutputTokens,
  parseDescriptionCandidates
} from '../server/utils/description-candidates'

describe('description candidates', () => {
  it('parses strict json candidates and clamps to requested count', () => {
    const candidates = parseDescriptionCandidates(
      JSON.stringify([
        {
          label: '高概念钩子',
          style: '悬疑反转',
          description:
            '林晚穿进自己吐槽过的宫斗文，开局就是冷宫死局。她本想靠熟知剧情保命，却发现暴君皇帝也像读过另一本书。',
          strengths: ['穿书信息差', '双版本谜团'],
          riskNotes: ['不要剧透最终幕后']
        },
        {
          label: '情感张力',
          style: '暧昧博弈',
          description:
            '林晚以为自己只要躲开暴君就能活命，却在一次试探中发现，那个最危险的人也握着她未知的结局。',
          strengths: ['人物关系强', '情绪钩子足'],
          riskNotes: ['避免甜宠过早压过求生线']
        }
      ]),
      1
    )

    expect(candidates).toEqual([
      {
        label: '高概念钩子',
        style: '悬疑反转',
        description:
          '林晚穿进自己吐槽过的宫斗文，开局就是冷宫死局。她本想靠熟知剧情保命，却发现暴君皇帝也像读过另一本书。',
        strengths: ['穿书信息差', '双版本谜团'],
        riskNotes: ['不要剧透最终幕后']
      }
    ])
  })

  it('salvages candidates after explanatory prefaces and trailing commas', () => {
    const candidates = parseDescriptionCandidates(
      `下面是三个不同风格的简介候选：
[
  {
    "label": "反转悬疑",
    "style": "紧张",
    "description": "林晚一睁眼成了冷宫炮灰，三日后就要赴死。她试图用原书剧情自救，却发现皇帝掌握的是另一个版本的命运。",
    "strengths": ["开局危机", "版本差异"],
    "riskNotes": ["不要写成普通宫斗"],
  }
]`,
      3
    )

    expect(candidates).toEqual([
      {
        label: '反转悬疑',
        style: '紧张',
        description:
          '林晚一睁眼成了冷宫炮灰，三日后就要赴死。她试图用原书剧情自救，却发现皇帝掌握的是另一个版本的命运。',
        strengths: ['开局危机', '版本差异'],
        riskNotes: ['不要写成普通宫斗']
      }
    ])
  })

  it('rejects prompt echoes and incomplete candidates', () => {
    expect(() =>
      parseDescriptionCandidates(
        `标题：恶魔皇帝异世宠妃
类型：穿书
字段要求：label、style、description、strengths、riskNotes
简介：请根据用户想法生成不同风格简介候选。`,
        3
      )
    ).toThrow('AI 未返回有效简介候选')
  })

  it('clamps candidate count and output budget', () => {
    expect(clampDescriptionCandidateCount(0)).toBe(1)
    expect(clampDescriptionCandidateCount(3)).toBe(3)
    expect(clampDescriptionCandidateCount(99)).toBe(6)
    expect(descriptionCandidatesOutputTokens(1)).toBe(1600)
    expect(descriptionCandidatesOutputTokens(3)).toBe(2400)
    expect(descriptionCandidatesOutputTokens(6)).toBe(4800)
  })
})
