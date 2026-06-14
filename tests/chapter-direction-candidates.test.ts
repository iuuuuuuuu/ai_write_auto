import { describe, expect, it } from 'vitest'
import {
  chapterDirectionCandidatesOutputTokens,
  clampChapterDirectionCandidateCount,
  parseChapterDirectionCandidates
} from '../server/utils/chapter-direction-candidates'

describe('chapter direction candidates', () => {
  it('parses a strict json array and clamps to the requested count', () => {
    const candidates = parseChapterDirectionCandidates(
      JSON.stringify([
        {
          title: '冷宫设局',
          theme: '女主借冷宫危局反制',
          direction: '林晚发现汤药被调包，顺势布置假破绽。',
          keyBeats: ['确认药渣异常', '试探小太监', '留下假线索'],
          riskNotes: ['不要提前揭露幕后主使']
        },
        {
          title: '御前回望',
          theme: '皇帝第一次产生怀疑',
          direction: '皇帝短暂现身，林晚用一句话改变他的判断。',
          keyBeats: ['皇帝路过冷宫', '林晚克制行礼', '皇帝回望'],
          riskNotes: ['称谓必须符合宫廷身份']
        }
      ]),
      1
    )

    expect(candidates).toEqual([
      {
        title: '冷宫设局',
        theme: '女主借冷宫危局反制',
        direction: '林晚发现汤药被调包，顺势布置假破绽。',
        keyBeats: ['确认药渣异常', '试探小太监', '留下假线索'],
        riskNotes: ['不要提前揭露幕后主使']
      }
    ])
  })

  it('extracts candidates from thinking text, markdown fences and wrapper objects', () => {
    const raw = `<think>先分析用户需求</think>\n\`\`\`json\n{
      "candidates": [
        {
          "title": "药渣疑云",
          "theme": "冷宫自救",
          "direction": "林晚借药渣反查内鬼。",
          "keyBeats": "发现药渣\n暗中试探",
          "riskNotes": "不要让皇帝直接解释真相"
        }
      ]
    }\n\`\`\``

    expect(parseChapterDirectionCandidates(raw, 3)).toEqual([
      {
        title: '药渣疑云',
        theme: '冷宫自救',
        direction: '林晚借药渣反查内鬼。',
        keyBeats: ['发现药渣', '暗中试探'],
        riskNotes: ['不要让皇帝直接解释真相']
      }
    ])
  })

  it('salvages json-like arrays with trailing commas', () => {
    expect(
      parseChapterDirectionCandidates(
        `[
  {
    "title": "冷宫密谋",
    "theme": "林薇在冷宫中寻找隐秘线索以争取时间。",
    "direction": "林薇在冷宫角落发现一本残破的日记，记载着原主与皇后派系的隐秘交易。她计划利用此物作为筹码，但需小心皇后耳目。同时，皇帝暗中派人监视，考验她的反应。",
    "keyBeats": ["发现残破日记", "判断皇后耳目", "以日记作为筹码"],
    "riskNotes": ["不要让皇帝立刻交底"],
  }
]`,
        3
      )
    ).toEqual([
      {
        title: '冷宫密谋',
        theme: '林薇在冷宫中寻找隐秘线索以争取时间。',
        direction:
          '林薇在冷宫角落发现一本残破的日记，记载着原主与皇后派系的隐秘交易。她计划利用此物作为筹码，但需小心皇后耳目。同时，皇帝暗中派人监视，考验她的反应。',
        keyBeats: ['发现残破日记', '判断皇后耳目', '以日记作为筹码'],
        riskNotes: ['不要让皇帝立刻交底']
      }
    ])
  })

  it('salvages complete objects from a partially malformed json array', () => {
    expect(
      parseChapterDirectionCandidates(
        `[
  {
    "title": "冷宫密谋",
    "theme": "林薇在冷宫中寻找隐秘线索以争取时间。",
    "direction": "林薇在冷宫角落发现一本残破的日记，记载着原主与皇后派系的隐秘交易。她计划利用此物作为筹码，但需小心皇后耳目。同时，皇帝暗中派人监视，考验她的反应。",
    "keyBeats": ["发现残破日记", "判断皇后耳目", "以日记作为筹码"],
    "riskNotes": ["不要让皇帝立刻交底"]
  },
  {
    "title": "断在这里",
    "theme": "后续候选输出被模型截断`,
        3
      )
    ).toEqual([
      {
        title: '冷宫密谋',
        theme: '林薇在冷宫中寻找隐秘线索以争取时间。',
        direction:
          '林薇在冷宫角落发现一本残破的日记，记载着原主与皇后派系的隐秘交易。她计划利用此物作为筹码，但需小心皇后耳目。同时，皇帝暗中派人监视，考验她的反应。',
        keyBeats: ['发现残破日记', '判断皇后耳目', '以日记作为筹码'],
        riskNotes: ['不要让皇帝立刻交底']
      }
    ])
  })

  it('salvages json candidates after an explanatory preface', () => {
    expect(
      parseChapterDirectionCandidates(
        `首先，用户要求为第2章生成3个可选择的章节方向候选。输出必须是严格的JSON数组，每个元素包含：title、theme、direction、keyBeats、riskNotes。

字段要求：
- title：4-10字章节名候选，不能带“第N章”。
- theme：本方向的主题或控制点，一句话。

[
  {
    "title": "冷宫密谋",
    "theme": "林薇在冷宫中寻找隐秘线索以争取时间。",
    "direction": "林薇在冷宫角落发现一本残破的日记，记载着原主与皇后派系的隐秘交易。",
    "keyBeats": ["发现残破日记", "判断皇后耳目", "以日记作为筹码"],
    "riskNotes": ["不要让皇帝立刻交底"]
  },
  {
    "title": "后续截断",
    "theme": "模型后续输出被截断`,
        3
      )
    ).toEqual([
      {
        title: '冷宫密谋',
        theme: '林薇在冷宫中寻找隐秘线索以争取时间。',
        direction:
          '林薇在冷宫角落发现一本残破的日记，记载着原主与皇后派系的隐秘交易。',
        keyBeats: ['发现残破日记', '判断皇后耳目', '以日记作为筹码'],
        riskNotes: ['不要让皇帝立刻交底']
      }
    ])
  })

  it('filters incomplete candidates and rejects empty results', () => {
    expect(() =>
      parseChapterDirectionCandidates(
        JSON.stringify([
          { title: '只有标题', theme: '', direction: '' },
          { title: '', theme: '主题', direction: '方向' }
        ]),
        3
      )
    ).toThrow('AI 未返回有效章节方向候选')
  })

  it('accepts localized field names and single candidate wrapper objects', () => {
    expect(
      parseChapterDirectionCandidates(
        JSON.stringify({
          title: '暗线初现',
          主题: '女主发现冷宫暗线',
          剧情走向: '林晚从旧物中发现有人长期传信，决定顺藤摸瓜。',
          关键节拍: ['翻出旧匣', '辨认暗记', '决定设局'],
          风险提示: ['不要直接揭示幕后主使']
        }),
        3
      )
    ).toEqual([
      {
        title: '暗线初现',
        theme: '女主发现冷宫暗线',
        direction: '林晚从旧物中发现有人长期传信，决定顺藤摸瓜。',
        keyBeats: ['翻出旧匣', '辨认暗记', '决定设局'],
        riskNotes: ['不要直接揭示幕后主使']
      }
    ])
  })

  it('salvages candidates from markdown numbered plans', () => {
    const candidates = parseChapterDirectionCandidates(
      `1. 标题：暗香入局
主题：冷宫试探
剧情走向：林晚收到一封匿名信，借香囊试探身边宫人。
关键节拍：收到匿名信；检查香囊；反向设局
风险提示：不要让皇帝立刻介入

2. 标题：御前借势
主题：借皇权压制内鬼
剧情走向：林晚在御前留下半句证词，引出暗处反应。
关键节拍：御前问话；保留证词；观察反应
风险提示：避免女主显得被动`,
      2
    )

    expect(candidates).toHaveLength(2)
    expect(candidates[0]).toMatchObject({
      title: '暗香入局',
      theme: '冷宫试探',
      direction: '林晚收到一封匿名信，借香囊试探身边宫人。'
    })
  })

  it('salvages a single markdown candidate with an explicit boundary', () => {
    expect(
      parseChapterDirectionCandidates(
        `1. 标题：暗线试探
主题：女主借旧物试探冷宫暗线
剧情走向：林晚在旧匣中发现暗记，决定用假消息引蛇出洞。
关键节拍：发现旧匣；辨认暗记；投放假消息
风险提示：不要直接揭开幕后人`,
        1
      )
    ).toEqual([
      {
        title: '暗线试探',
        theme: '女主借旧物试探冷宫暗线',
        direction: '林晚在旧匣中发现暗记，决定用假消息引蛇出洞。',
        keyBeats: ['发现旧匣', '辨认暗记', '投放假消息'],
        riskNotes: ['不要直接揭开幕后人']
      }
    ])
  })

  it('rejects prompt and context echoes instead of returning polluted candidates', () => {
    expect(() =>
      parseChapterDirectionCandidates(
        `候选。必须返回严格的JSON数组，每个元素包含：title、theme、direction、keyBeats、riskNotes。

小说标题：《恶魔皇帝异世宠妃》，类型：transmigrating_book。世界观设定：玄武帝国，架空古代，魔幻元素，皇权至上。
已有章节大纲：
- 第1章：林薇穿越，身陷冷宫，皇帝赵玄冥驾临对峙。
目标章节：第2章。用户补充要求：无。我需要生成3个章节

标题：冷宫密谋（4-6字，符合要求）
主题：林薇在冷宫中寻找生存线索，利用原书知识预知未来事件。
剧情走向：林薇冷静分析原书剧情，回忆关键事件，决定主动出击。
关键节拍：1. 林薇回忆原书中关于冷宫的描述；2. 她发现冷宫墙壁上的神秘符号
风险提示：不要让皇帝立刻介入`,
        3
      )
    ).toThrow('AI 未返回有效章节方向候选')
  })

  it('clamps candidate count to the supported range', () => {
    expect(clampChapterDirectionCandidateCount(-1)).toBe(1)
    expect(clampChapterDirectionCandidateCount(4)).toBe(4)
    expect(clampChapterDirectionCandidateCount(99)).toBe(8)
  })

  it('allocates enough output budget for multiple verbose candidates', () => {
    expect(chapterDirectionCandidatesOutputTokens(1)).toBe(3000)
    expect(chapterDirectionCandidatesOutputTokens(3)).toBe(4500)
    expect(chapterDirectionCandidatesOutputTokens(8)).toBe(12000)
  })
})
