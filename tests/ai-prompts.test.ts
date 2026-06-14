import { describe, it, expect } from 'vitest'
import {
  buildProseProtocolRules,
  buildTextProtocolRules,
  buildGenerationPrompt,
  buildSuggestTitlePrompt,
  buildChapterDirectionCandidatesPrompt,
  buildRegenerationPrompt,
  buildSummaryPrompt,
  buildStyleAnalysisPrompt,
  buildConsistencyCheckPrompt,
  buildSuggestionPrompt,
  buildChapterOutlinePrompt,
  buildChapterPlanFieldPrompt,
  buildOutlineGenerationPrompt,
  buildChapterPlanSectionRepairPrompt,
  buildChapterPlanSectionPrompt,
  buildChapterPlanGenerationPrompt,
  buildCharacterEnrichPrompt,
  buildCharacterExtractionPrompt,
  buildCharacterStateChangeExtractionPrompt,
  buildStoryArcPrompt,
  buildQueryPlanningPrompt,
  buildPlotThreadExtractionPrompt,
  buildDescriptionCandidatesPrompt,
  buildWorldbuildingPrompt
} from '../server/utils/ai-prompts'
import { applyGenerationContextSelection } from '../server/services/chapter-context'

describe('ai-prompts', () => {
  describe('buildWorldbuildingPrompt', () => {
    it('includes diversity controls and previous settings to avoid repeated output', () => {
      const result = buildWorldbuildingPrompt({
        title: '恶魔皇帝异世宠妃',
        genre: '穿书',
        description: '社畜穿成恶毒贵妃，用 KPI 管理恋爱任务。',
        diversitySeed: 'world-seed-1',
        variantFocus: '系统规则玩法：侧重任务限制、失败代价和可钻空子',
        previousWorldSetting:
          '这是一个架空古代宫廷世界，皇帝集权，后宫争斗激烈。',
        previousStyleGuide: '第一人称，轻松诙谐，融入职场术语。'
      })

      expect(result).toHaveLength(2)
      expect(result[0].content).toContain('避开上一版')
      expect(result[0].content).toContain('不要只替换形容词')
      expect(result[0].content).toContain('严格的 JSON')
      expect(result[1].content).toContain('创意随机种子：world-seed-1')
      expect(result[1].content).toContain('变体方向：系统规则玩法')
      expect(result[1].content).toContain('上一版世界观')
      expect(result[1].content).toContain('架空古代宫廷世界')
      expect(result[1].content).toContain('上一版写作风格')
      expect(result[1].content).toContain('第一人称')
    })

    it('rotates variant focus by diversity seed when no focus is provided', () => {
      const first = buildWorldbuildingPrompt({
        title: '恶魔皇帝异世宠妃',
        genre: '穿书',
        diversitySeed: 'world-seed-a'
      })
      const second = buildWorldbuildingPrompt({
        title: '恶魔皇帝异世宠妃',
        genre: '穿书',
        diversitySeed: 'world-seed-b'
      })

      const firstFocus = first[1].content.match(/变体方向：.+/)?.[0]
      const secondFocus = second[1].content.match(/变体方向：.+/)?.[0]

      expect(firstFocus).toBeTruthy()
      expect(secondFocus).toBeTruthy()
      expect(firstFocus).not.toBe(secondFocus)
    })
  })

  describe('buildDescriptionCandidatesPrompt', () => {
    it('asks for exact diverse description candidates', () => {
      const result = buildDescriptionCandidatesPrompt({
        title: '恶魔皇帝异世宠妃',
        genre: '穿书',
        template: '穿书',
        idea: '女主和皇帝都来自现实世界，但读过不同版本原书。',
        count: 3,
        diversitySeed: 'desc-seed-1'
      })

      expect(result).toHaveLength(2)
      expect(result[0].content).toContain('严格 JSON 数组')
      expect(result[0].content).toContain('恰好 3 个对象')
      expect(result[0].content).toContain('label')
      expect(result[0].content).toContain('style')
      expect(result[0].content).toContain('description')
      expect(result[0].content).toContain('strengths')
      expect(result[0].content).toContain('riskNotes')
      expect(result[0].content).toContain('不同风格')
      expect(result[0].content).toContain('叙事视角')
      expect(result[0].content).toContain('冲突焦点')
      expect(result[0].content).toContain('站内简介')
      expect(result[0].content).toContain('不要自行加码')
      expect(result[0].content).toContain('千年预言')
      expect(result[0].content).toContain('血脉')
      expect(result[0].content).toContain('灵魂代价')
      expect(result[0].content).toContain('少用宏大宿命感')
      expect(result[1].content).toContain('创意随机种子：desc-seed-1')
      expect(result[1].content).toContain('风格槽位')
      expect(result[1].content).toContain('1.')
      expect(result[1].content).toContain('2.')
      expect(result[1].content).toContain('3.')
      expect(result[1].content).toContain('女主和皇帝都来自现实世界')
    })
  })

  describe('buildChapterDirectionCandidatesPrompt', () => {
    it('asks for strict candidate json using target chapter context', () => {
      const result = buildChapterDirectionCandidatesPrompt({
        novel: {
          title: '后宫求生',
          genre: '古言',
          worldSetting: '后宫嫔妃、宫女、太监各有身份边界。'
        },
        targetChapterNumber: 3,
        count: 4,
        idea: '希望本章更可控，不要突然开新地图',
        characters: [
          { name: '林晚', description: '冷宫嫔妃' },
          { name: '小桃', description: '贴身宫女' }
        ],
        existingOutlines: [
          { chapterNumber: 1, description: '林晚冷宫醒来。' },
          { chapterNumber: 2, description: '药渣埋下疑点。' }
        ],
        previousChapter: {
          chapterNumber: 2,
          title: '药渣疑云',
          summary: '林晚察觉汤药被动过手脚。'
        },
        nextChapter: {
          chapterNumber: 4,
          title: '御前试探',
          summary: '皇帝第一次正式召见林晚。'
        },
        diversitySeed: 'seed-test-123'
      })

      expect(result).toHaveLength(2)
      expect(result[0].content).toContain('严格 JSON 数组')
      expect(result[0].content).toContain('4 个')
      expect(result[0].content).toContain('恰好 4 个对象')
      expect(result[0].content).toContain('title')
      expect(result[0].content).toContain('theme')
      expect(result[0].content).toContain('direction')
      expect(result[0].content).toContain('keyBeats')
      expect(result[0].content).toContain('riskNotes')
      expect(result[0].content).toContain('第一个字符必须是 [')
      expect(result[0].content).toContain('候选之间必须显著不同')
      expect(result[0].content).toContain('冲突来源')
      expect(result[0].content).toContain('场景锚点')
      expect(result[0].content).toContain('行动策略')
      expect(result[0].content).toContain('人物关系')
      expect(result[1].content).toContain('方向槽位')
      expect(result[1].content).toContain('1.')
      expect(result[1].content).toContain('2.')
      expect(result[1].content).toContain('3.')
      expect(result[1].content).toContain('4.')
      expect(result[0].content).toContain('不要输出思考过程')
      expect(result[0].content).toContain('不要 Markdown')
      expect(result[1].content).toContain('创意随机种子：seed-test-123')
      expect(result[1].content).toContain('第3章')
      expect(result[1].content).toContain('林晚')
      expect(result[1].content).toContain('第2章「药渣疑云」')
      expect(result[1].content).toContain('林晚察觉汤药被动过手脚')
      expect(result[1].content).toContain('第4章「御前试探」')
      expect(result[1].content).toContain('不要突然开新地图')
    })

    it('rotates direction slots by diversity seed', () => {
      const first = buildChapterDirectionCandidatesPrompt({
        novel: { title: '后宫求生', genre: '古言' },
        targetChapterNumber: 3,
        count: 3,
        diversitySeed: 'seed-a'
      })
      const second = buildChapterDirectionCandidatesPrompt({
        novel: { title: '后宫求生', genre: '古言' },
        targetChapterNumber: 3,
        count: 3,
        diversitySeed: 'seed-b'
      })

      const firstSlots =
        first[1].content.match(/方向槽位：[\s\S]*用户补充要求/)?.[0]
      const secondSlots =
        second[1].content.match(/方向槽位：[\s\S]*用户补充要求/)?.[0]

      expect(firstSlots).toBeTruthy()
      expect(secondSlots).toBeTruthy()
      expect(firstSlots).not.toBe(secondSlots)
    })
  })

  describe('buildSuggestTitlePrompt', () => {
    it('uses the selected direction when suggesting a chapter title', () => {
      const result = buildSuggestTitlePrompt({
        novel: { title: '后宫求生', genre: '古言' },
        chapterNumber: 3,
        previousChapterTitle: '药渣疑云',
        direction: '林晚借汤药疑点反查冷宫内鬼。',
        theme: '冷宫自救与反制',
        keyBeats: ['发现药渣异常', '试探小太监', '留下假破绽'],
        idea: '标题要有宫廷悬疑感'
      })

      expect(result).toHaveLength(1)
      expect(result[0].content).toContain('第3章')
      expect(result[0].content).toContain('上一章标题：药渣疑云')
      expect(result[0].content).toContain('冷宫自救与反制')
      expect(result[0].content).toContain('林晚借汤药疑点反查冷宫内鬼')
      expect(result[0].content).toContain('发现药渣异常')
      expect(result[0].content).toContain('标题要有宫廷悬疑感')
      expect(result[0].content).toContain('直接输出标题')
    })
  })

  describe('generation context selection', () => {
    it('filters optional rag memories and character state changes by excluded keys', () => {
      const result = applyGenerationContextSelection(
        {
          ragContext: [
            {
              contentType: 'chapter_story',
              chapterId: 1,
              characterName: '林氏',
              content: '林氏上一章被禁足'
            },
            {
              contentType: 'plot_event',
              chapterId: 2,
              content: '孙美人暗中递信'
            }
          ],
          characterStateChanges: [
            {
              id: 10,
              chapterNumber: 1,
              characterName: '林氏',
              relatedCharacterName: null,
              changeType: 'currentState',
              afterValue: '被禁足，不可随意出宫门',
              evidenceQuote: '禁足三日'
            },
            {
              id: 11,
              chapterNumber: 2,
              characterName: '孙美人',
              relatedCharacterName: '林氏',
              changeType: 'relationships',
              afterValue: '表面示好，暗中试探',
              evidenceQuote: '妹妹何必防我'
            }
          ]
        },
        {
          excludedKeys: ['rag:chapter_story:1:林氏', 'state-change:10']
        }
      )

      expect(result.ragContext).toHaveLength(1)
      expect(result.ragContext[0].content).toBe('孙美人暗中递信')
      expect(result.characterStateChanges).toHaveLength(1)
      expect(result.characterStateChanges[0].id).toBe(11)
    })

    it('keeps excluded context out of the final generation prompt', () => {
      const selected = applyGenerationContextSelection(
        {
          ragContext: [
            {
              contentType: 'chapter_story',
              chapterId: 1,
              characterName: '林氏',
              content: '林氏上一章被禁足'
            },
            {
              contentType: 'plot_event',
              chapterId: 2,
              content: '孙美人暗中递信'
            }
          ],
          characterStateChanges: [
            {
              id: 10,
              chapterNumber: 1,
              characterName: '林氏',
              changeType: 'currentState',
              afterValue: '被禁足，不可随意出宫门',
              evidenceQuote: '禁足三日'
            }
          ]
        },
        {
          excludedKeys: ['rag:chapter_story:1:林氏', 'state-change:10']
        }
      )
      const prompt = buildGenerationPrompt({
        novel: { title: '后宫试探' },
        chapters: [],
        characters: [],
        plotPoints: [],
        ragContext: selected.ragContext,
        characterStateChanges: selected.characterStateChanges
      })

      expect(prompt[1].content).not.toContain('林氏上一章被禁足')
      expect(prompt[1].content).not.toContain('禁足三日')
      expect(prompt[1].content).toContain('孙美人暗中递信')
    })
  })

  describe('protocol rules', () => {
    it('adds court protocol details for palace context', () => {
      const result = buildProseProtocolRules({
        title: '恶魔皇帝异世宠妃',
        genre: 'historical',
        worldSetting: '古代后宫，女主是林美人，身边有丫鬟和传旨太监。'
      })

      expect(result).toContain('称呼礼仪')
      expect(result).toContain('小主')
      expect(result).toContain('娘娘')
      expect(result).toContain('宣旨')
      expect(result).toContain('太监')
    })

    it('keeps non-palace contexts free of court-specific terms', () => {
      const result = buildProseProtocolRules({
        title: '都市加班日记',
        genre: 'urban',
        worldSetting: '现代都市职场。'
      })

      expect(result).toContain('社会规范')
      expect(result).not.toContain('小主')
      expect(result).not.toContain('娘娘')
      expect(result).not.toContain('宣旨')
    })

    it('text tools preserve the original address system without forcing palace rules', () => {
      const result = buildTextProtocolRules()

      expect(result).toContain('时代背景')
      expect(result).toContain('称谓体系')
      expect(result).not.toContain('小主')
      expect(result).not.toContain('娘娘')
    })
  })

  describe('buildChapterOutlinePrompt', () => {
    it('asks for one plain-text outline instead of JSON', () => {
      const result = buildChapterOutlinePrompt({
        novel: {
          title: '恶魔皇帝异世宠妃',
          genre: '古言',
          worldSetting: '后宫与异世恶魔血脉交织。',
          styleGuide: '节奏紧凑，情绪克制。'
        },
        chapter: { chapterNumber: 5, title: '冷宫试探' },
        characters: [{ name: '林薇', description: '穿越女主' }],
        idea: '强化女主利用现代知识破局',
        currentOutline: '女主发现冷宫有暗线。',
        existingOutlines: [
          { chapterNumber: 4, description: '皇帝察觉冷宫异动。' },
          { chapterNumber: 6, description: '女主准备反击。' }
        ]
      })

      expect(result).toHaveLength(2)
      expect(result[0].content).toContain('只返回一段本章大纲文本')
      expect(result[0].content).toContain('不要 JSON')
      expect(result[0].content).toContain('不要章节号列表')
      expect(result[1].content).toContain('第5章')
      expect(result[1].content).toContain('节奏紧凑')
      expect(result[1].content).toContain('皇帝察觉冷宫异动')
      expect(result[1].content).toContain('女主准备反击')
    })
  })

  describe('buildGenerationPrompt', () => {
    it('returns system and user messages', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试小说', genre: '玄幻' },
        chapters: [],
        characters: [],
        plotPoints: []
      })
      expect(result).toHaveLength(2)
      expect(result[0].role).toBe('system')
      expect(result[1].role).toBe('user')
      expect(result[1].content).toContain('测试小说')
      expect(result[1].content).toContain('玄幻')
    })

    it('includes explicit output budget when provided', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试小说' },
        chapters: [],
        characters: [],
        plotPoints: [],
        generationBudget: {
          maxOutputTokens: 6000,
          targetWords: 3000
        }
      })

      expect(result[0].content).toContain('最大输出约 6000 tokens')
      expect(result[0].content).toContain('目标正文约 3000 字')
    })

    it('系统提示含反「AI 腔」负向约束，且不含被移除的「生动的描写」反向指令', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: []
      })
      const sys = result[0].content
      expect(sys).toContain('避免「AI 腔」')
      expect(sys).toContain('潜台词')
      expect(sys).toContain('升华式')
      expect(sys).not.toContain('使用生动的描写和自然的对话')
    })

    it('palace generation prompt includes executable court address rules', () => {
      const result = buildGenerationPrompt({
        novel: {
          title: '后宫试探',
          worldSetting: '古代宫廷，主角是林美人，身边有丫鬟小桃。'
        },
        chapters: [],
        characters: [],
        plotPoints: []
      })

      expect(result[0].content).toContain('社会规范与称谓')
      expect(result[0].content).toContain('小主')
      expect(result[0].content).toContain('娘娘')
      expect(result[0].content).toContain('太监')
    })

    it('includes character info when provided', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [
          {
            name: '张三',
            description: '主角',
            traits: '勇敢',
            overallArc: '从犹豫到承担'
          }
        ],
        plotPoints: []
      })
      expect(result[1].content).toContain('张三')
      expect(result[1].content).toContain('勇敢')
      expect(result[1].content).toContain('从犹豫到承担')
    })

    it('keeps other character profiles when rag context scopes one character', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [
          { name: '张三', description: '主角', traits: '勇敢' },
          { name: '李四', description: '盟友', relationships: '张三的旧识' }
        ],
        plotPoints: [],
        ragContext: [
          {
            characterName: '张三',
            contentType: 'chapter_story',
            content: '张三上一章负伤',
            chapterId: 1
          }
        ]
      })
      expect(result[1].content).toContain('张三上一章负伤')
      expect(result[1].content).toContain('其他角色档案')
      expect(result[1].content).toContain('李四')
      expect(result[1].content).toContain('张三的旧识')
    })

    it('includes non-character rag memories', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [],
        ragContext: [
          {
            contentType: 'world_detail',
            content: '地下城入口只在雨夜开启',
            chapterId: null
          },
          {
            contentType: 'plot_event',
            content: '铜钥匙已经交给李四',
            chapterId: 2
          }
        ]
      })
      expect(result[1].content).toContain('相关记忆')
      expect(result[1].content).toContain('地下城入口只在雨夜开启')
      expect(result[1].content).toContain('铜钥匙已经交给李四')
    })

    it('includes chapter summaries', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [{ title: '第一章', chapterNumber: 1, summary: '开篇介绍' }],
        characters: [],
        plotPoints: []
      })
      expect(result[1].content).toContain('开篇介绍')
    })

    it('includes style guide in system prompt', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试', styleGuide: '第一人称叙述' },
        chapters: [],
        characters: [],
        plotPoints: []
      })
      expect(result[0].content).toContain('第一人称叙述')
    })

    it('includes active plot points', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [
          { type: 'foreshadowing', status: 'active', description: '神秘信件' },
          { type: 'conflict', status: 'resolved', description: '已解决的冲突' }
        ]
      })
      expect(result[1].content).toContain('神秘信件')
      expect(result[1].content).not.toContain('已解决的冲突')
    })

    it('includes foreshadowing to be paid off', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [],
        foreshadowing: [
          {
            content: '墙上的猎枪',
            description: '第三幕会击发',
            chapterNumber: 1
          }
        ]
      })
      expect(result[1].content).toContain('待回收伏笔')
      expect(result[1].content).toContain('墙上的猎枪')
      expect(result[1].content).toContain('第1章')
    })

    it('prefers explicit recentChapterContent over chapters tail for continuity', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [
          {
            title: '第99章',
            chapterNumber: 99,
            summary: '末尾摘要',
            content: '全书最后一章的正文'
          }
        ],
        characters: [],
        plotPoints: [],
        currentChapter: { title: '第50章', chapterNumber: 50 },
        recentChapterContent: [
          { chapterNumber: 49, title: '前一章', content: '第49章的衔接正文' }
        ]
      })
      // 应使用传入的前序章节正文，而非 chapters 末尾的第99章
      expect(result[1].content).toContain('第49章的衔接正文')
      expect(result[1].content).not.toContain('全书最后一章的正文')
    })

    it('anchors generation to the current chapter number and title', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [],
        currentChapter: { title: '初入江湖', chapterNumber: 7 }
      })
      // 批量生成必须让 AI 明确知道在写第几章、章节标题是什么
      expect(result[1].content).toContain('第7章')
      expect(result[1].content).toContain('初入江湖')
      expect(result[1].content).toContain('请生成第7章')
    })

    it('includes accepted character state changes before current chapter', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [{ name: '林美人', currentState: '初入宫中' }],
        plotPoints: [],
        currentChapter: { title: '风起', chapterNumber: 3 },
        characterStateChanges: [
          {
            chapterNumber: 2,
            characterName: '林美人',
            changeType: 'currentState',
            afterValue: '林美人已经被皇帝注意，处境更危险',
            evidenceQuote: '皇帝的目光在她身上停了一瞬'
          }
        ]
      })

      expect(result[1].content).toContain('已确认角色变化')
      expect(result[1].content).toContain('仅限当前章之前')
      expect(result[1].content).toContain('林美人已经被皇帝注意')
      expect(result[1].content).toContain('皇帝的目光在她身上停了一瞬')
    })

    describe('buildCharacterStateChangeExtractionPrompt', () => {
      it('requires character ids, evidence quotes and confidence', () => {
        const result = buildCharacterStateChangeExtractionPrompt({
          novel: { title: '后宫试探', worldSetting: '古代宫廷' },
          chapter: {
            title: '暗潮',
            chapterNumber: 2,
            content: '小桃垂首道：“林小主，皇上方才问起您了。”'
          },
          characters: [
            {
              id: 1,
              name: '林美人',
              displayTitle: '林美人',
              rolePosition: '后宫嫔妃'
            }
          ]
        })

        expect(result[0].content).toContain('characterId 必须来自下方角色清单')
        expect(result[0].content).toContain('evidenceQuote 必须逐字摘录')
        expect(result[0].content).toContain('confidence')
        expect(result[0].content).toContain('currentState')
        expect(result[1].content).toContain('ID 1')
        expect(result[1].content).toContain('林美人')
        expect(result[1].content).toContain('小桃垂首')
      })
    })
    it('does not force AI to stick to a placeholder title', () => {
      const result = buildGenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [],
        currentChapter: { title: '第7章', chapterNumber: 7 }
      })
      // 占位标题（第N章）不应被当作"已确定的标题"要求 AI 紧扣
      expect(result[1].content).toContain('第7章')
      expect(result[1].content).toContain('标题未定')
      expect(result[1].content).not.toContain('请围绕章节标题')
    })
  })

  describe('buildRegenerationPrompt', () => {
    it('includes feedback and previous result', () => {
      const result = buildRegenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [],
        previousResult: '之前生成的内容',
        feedback: '需要更多对话'
      })
      expect(result[1].content).toContain('之前生成的内容')
      expect(result[1].content).toContain('需要更多对话')
    })

    it('系统提示含反「AI 腔」负向约束', () => {
      const result = buildRegenerationPrompt({
        novel: { title: '测试' },
        chapters: [],
        characters: [],
        plotPoints: [],
        previousResult: 'x',
        feedback: 'y'
      })
      expect(result[0].content).toContain('避免「AI 腔」')
      expect(result[0].content).toContain('潜台词')
    })

    it('palace regeneration prompt keeps court address rules', () => {
      const result = buildRegenerationPrompt({
        novel: {
          title: '宫廷重生',
          worldSetting: '后宫嫔妃、太监传旨、宫女侍奉。'
        },
        chapters: [],
        characters: [],
        plotPoints: [],
        previousResult: '太监说：“林美人，请吧。”',
        feedback: '修正称谓礼制'
      })

      expect(result[0].content).toContain('社会规范与称谓')
      expect(result[0].content).toContain('小主')
      expect(result[0].content).toContain('宣旨')
      expect(result[0].content).toContain('下人')
    })
  })

  describe('buildChapterPlanGenerationPrompt', () => {
    it('builds a strict JSON planning prompt from outline and characters', () => {
      const result = buildChapterPlanGenerationPrompt({
        novel: {
          title: '后宫求生',
          genre: '古言',
          worldSetting: '古代宫廷，嫔妃、宫女、太监各有身份边界。'
        },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [
          {
            id: 101,
            name: '林晚',
            description: '刚穿越的女主',
            traits: '谨慎、敏锐'
          },
          { id: 102, name: '小桃', description: '贴身宫女' }
        ],
        outlines: [
          { chapterNumber: 1, description: '林晚冷宫醒来。' },
          { chapterNumber: 2, description: '皇帝第一次召见。' }
        ]
      })

      expect(result).toHaveLength(2)
      expect(result[0].content).toContain('严格 JSON 对象')
      expect(result[0].content).toContain('不要写正文')
      expect(result[0].content).toContain('goal')
      expect(result[0].content).toContain('mustInclude')
      expect(result[0].content).toContain('protocol')
      expect(result[0].content).toContain('称谓礼制')
      expect(result[0].content).toContain('"goal":""')
      expect(result[0].content).toContain('"beats":[]')
      expect(result[0].content).toContain('"characters":[]')
      expect(result[0].content).toContain('禁止原样返回上面的空 JSON 形状')
      expect(result[0].content).not.toContain('本章要推进的核心目标')
      expect(result[0].content).not.toContain('剧情节拍1')
      expect(result[0].content).not.toContain('"characters":[1,2]')
      expect(result[0].content).not.toContain('"plotThreadActions":[1]')
      expect(result[0].content).not.toContain('"foreshadowingActions":[1]')
      expect(result[1].content).toContain('林晚醒来后发现自己成了炮灰嫔妃')
      expect(result[1].content).toContain('角色ID 101')
      expect(result[1].content).toContain('角色ID 102')
      expect(result[1].content).toContain('林晚')
      expect(result[1].content).toContain('小桃')
      expect(result[1].content).toContain('第2章')
    })

    it('builds a core-only section prompt without unrelated plan fields', () => {
      const result = buildChapterPlanSectionPrompt({
        section: 'core',
        novel: { title: '后宫求生', genre: '古言' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [{ id: 101, name: '林晚' }],
        outlines: [{ chapterNumber: 1, description: '林晚冷宫醒来。' }]
      })

      expect(result[0].content).toContain('剧情骨架')
      expect(result[0].content).toContain('"goal":""')
      expect(result[0].content).toContain('"interestHooks":[]')
      expect(result[0].content).toContain('顶层 JSON 必须直接包含上述字段')
      expect(result[0].content).toContain('禁止包在「剧情骨架」')
      expect(result[0].content).toContain('第一个字符必须是 {')
      expect(result[0].content).not.toContain('mustInclude')
      expect(result[0].content).not.toContain('characters')
      expect(result[0].content).toContain('禁止原样返回上面的空 JSON 形状')
      expect(result[1].content).toContain('角色ID 101')
    })

    it('builds a field prompt that does not ask the model for json', () => {
      const result = buildChapterPlanFieldPrompt({
        field: 'mustInclude',
        label: '必须出现',
        valueKind: 'list',
        novel: { title: '后宫求生', genre: '古言' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [{ id: 101, name: '林晚' }],
        outlines: [{ chapterNumber: 1, description: '林晚冷宫醒来。' }],
        existingPartialPlan: {
          goal: '让林晚在冷宫稳住处境',
          conflict: '她必须隐藏异常又要自救',
          turningPoint: '皇帝离开前的回望改变局面',
          beats: ['醒来确认身份', '皇帝驾临试探'],
          interestHooks: ['三日死局出现裂缝']
        }
      })

      expect(result[0].content).toContain('只生成【必须出现】输入框的内容')
      expect(result[0].content).toContain('每行 1 条')
      expect(result[0].content).toContain('不要 JSON')
      expect(result[0].content).not.toContain('严格 JSON 对象')
      expect(result[0].content).not.toContain('{')
      expect(result[0].content).not.toContain('}')
      expect(result[1].content).toContain('已生成计划片段')
      expect(result[1].content).toContain('让林晚在冷宫稳住处境')
    })

    it('keeps meta-analysis text out of field prompt existing plan context', () => {
      const result = buildChapterPlanFieldPrompt({
        field: 'goal',
        label: '本章目标',
        valueKind: 'text',
        novel: { title: '后宫求生', genre: '古言' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [],
        outlines: [],
        existingPlan: {
          goal: '首先，用户要求我只生成【本章目标】输入框的内容。不要JSON。',
          mustInclude: '玉佩必须出现'
        }
      })

      expect(result[1].content).not.toContain('用户要求')
      expect(result[1].content).not.toContain('不要JSON')
      expect(result[1].content).toContain('必须出现：玉佩必须出现')
    })

    it('keeps meta-analysis text out of generated partial plan context', () => {
      const result = buildChapterPlanFieldPrompt({
        field: 'conflict',
        label: '核心冲突',
        valueKind: 'text',
        novel: { title: '后宫求生', genre: '古言' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [],
        outlines: [],
        existingPartialPlan: {
          goal: '首先，用户要求我只生成【本章目标】输入框的内容。不要JSON。',
          mustInclude: ['玉佩必须出现']
        }
      })

      expect(result[1].content).not.toContain('用户要求')
      expect(result[1].content).not.toContain('不要JSON')
      expect(result[1].content).toContain('必须出现：玉佩必须出现')
    })

    it('includes user existing plan fields in section prompts', () => {
      const result = buildChapterPlanSectionPrompt({
        section: 'constraints',
        novel: { title: '后宫求生', genre: '古言' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [],
        outlines: [],
        existingPlan: {
          goal: '林晚主动设局稳住冷宫局面',
          mustInclude: '玉佩必须出现',
          avoid: '不要提前揭露皇帝真实目的',
          pacing: '压迫感逐步升高',
          protocol: '嫔妃、宫女、太监称谓必须准确'
        }
      })

      expect(result[1].content).toContain('用户已填剧情要求')
      expect(result[1].content).toContain('本章目标：林晚主动设局稳住冷宫局面')
      expect(result[1].content).toContain('必须出现：玉佩必须出现')
      expect(result[1].content).toContain('避免出现：不要提前揭露皇帝真实目的')
      expect(result[1].content).toContain('情绪/节奏：压迫感逐步升高')
      expect(result[1].content).toContain(
        '称谓或设定补充：嫔妃、宫女、太监称谓必须准确'
      )
    })

    it('builds a references section prompt with only real available ids', () => {
      const result = buildChapterPlanSectionPrompt({
        section: 'references',
        novel: { title: '后宫求生' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [
          { id: 101, name: '林晚' },
          { id: 102, name: '小桃' }
        ],
        outlines: [],
        existingPartialPlan: {
          goal: '让林晚在冷宫稳住处境',
          conflict: '她必须隐藏异常又要自救',
          turningPoint: '汤药被调包',
          beats: ['醒来确认身份'],
          interestHooks: ['药渣指向御前人']
        },
        plotPoints: [{ id: 301, description: '冷宫药渣线索' }],
        foreshadowings: [{ id: 401, content: '御前太监异常传话' }]
      })

      expect(result[0].content).toContain('引用状态')
      expect(result[0].content).toContain('"characters":[]')
      expect(result[0].content).toContain('"plotThreadActions":[]')
      expect(result[0].content).toContain('"foreshadowingActions":[]')
      expect(result[0].content).not.toContain('goal')
      expect(result[1].content).toContain('角色ID 101')
      expect(result[1].content).toContain('剧情线ID 301')
      expect(result[1].content).toContain('伏笔ID 401')
      expect(result[1].content).not.toContain('剧情线ID 1')
    })

    it('builds a repair prompt with the failed output and allowed fields', () => {
      const result = buildChapterPlanSectionRepairPrompt({
        section: 'core',
        novel: { title: '后宫求生', genre: '古言' },
        chapter: { title: '初醒冷宫', chapterNumber: 1 },
        chapterOutline: '林晚醒来后发现自己成了炮灰嫔妃。',
        characters: [{ id: 101, name: '林晚' }],
        outlines: [],
        failedOutput: '{"goal":"","beats":[]}',
        failureReason: '剧情骨架缺少可用字段'
      })

      expect(result[0].content).toContain('修复章节计划')
      expect(result[0].content).toContain(
        'goal, conflict, turningPoint, beats, interestHooks'
      )
      expect(result[0].content).toContain('严格 JSON 对象')
      expect(result[0].content).toContain('顶层 JSON 必须直接包含上述字段')
      expect(result[0].content).toContain('不要输出思考过程')
      expect(result[1].content).toContain('剧情骨架缺少可用字段')
      expect(result[1].content).toContain('{"goal":"","beats":[]}')
      expect(result[1].content).toContain('林晚醒来后发现自己成了炮灰嫔妃')
      expect(result[1].content).not.toContain('mustInclude')
      expect(result[1].content).not.toContain('characters')
    })
  })

  describe('buildSummaryPrompt', () => {
    it('returns correct structure', () => {
      const result = buildSummaryPrompt('章节内容文本')
      expect(result).toHaveLength(2)
      expect(result[0].role).toBe('system')
      expect(result[1].content).toBe('章节内容文本')
    })
  })

  describe('buildStyleAnalysisPrompt', () => {
    it('passes sample text as user content', () => {
      const result = buildStyleAnalysisPrompt('示例文本片段')
      expect(result).toHaveLength(2)
      expect(result[1].content).toBe('示例文本片段')
      expect(result[0].content).toContain('叙事视角')
    })
  })

  describe('buildConsistencyCheckPrompt', () => {
    it('includes characters, summaries and prior passages', () => {
      const result = buildConsistencyCheckPrompt({
        characters: [{ name: '李四', description: '配角', traits: '狡猾' }],
        recentSummaries: [{ chapterNumber: 1, summary: '李四出场' }],
        priorPassages: [
          { chapterNumber: 1, label: '李四', content: '李四左手握剑' }
        ],
        targetChapter: { chapterNumber: 2, content: '李四再次出现' }
      })
      expect(result[1].content).toContain('李四')
      expect(result[1].content).toContain('李四出场')
      expect(result[1].content).toContain('李四左手握剑')
      expect(result[1].content).toContain('第2章')
    })

    it('demands grounded quote evidence', () => {
      const result = buildConsistencyCheckPrompt({
        characters: [],
        recentSummaries: [],
        priorPassages: [],
        targetChapter: { chapterNumber: 1, content: '正文' }
      })
      expect(result[0].content).toContain('quote')
      expect(result[0].content).toContain('priorQuote')
      expect(result[0].content).toContain('confidence')
    })
  })

  describe('buildQueryPlanningPrompt', () => {
    it('builds a light floor and demands a JSON query array', () => {
      const result = buildQueryPlanningPrompt({
        intent: '续写衔接',
        seed: '主角准备出发',
        novel: { title: '测试小说', genre: '武侠' },
        characterNames: ['林川', '师父'],
        foreshadowingTitles: ['黑塔之谜'],
        recentSummaries: ['第1章：林川下山']
      })
      expect(result[1].content).toContain('续写衔接')
      expect(result[1].content).toContain('林川')
      expect(result[1].content).toContain('黑塔之谜')
      expect(result[0].content).toContain('JSON')
    })
  })

  describe('buildSuggestionPrompt', () => {
    it('includes novel and chapter info', () => {
      const result = buildSuggestionPrompt({
        novel: { title: '测试小说', genre: '科幻' },
        chapter: {
          chapterNumber: 3,
          title: '星际旅行',
          content: '飞船启动了引擎...'
        },
        characters: [{ name: '船长' }]
      })
      expect(result[1].content).toContain('测试小说')
      expect(result[1].content).toContain('第3章')
      expect(result[1].content).toContain('船长')
    })

    it('truncates long chapter content', () => {
      const longContent = 'x'.repeat(20000)
      const result = buildSuggestionPrompt({
        novel: { title: '测试' },
        chapter: { chapterNumber: 1, title: '长章', content: longContent },
        characters: []
      })
      expect(result[1].content.length).toBeLessThan(15000)
    })
  })

  describe('buildOutlineGenerationPrompt', () => {
    it('includes idea and chapter count', () => {
      const result = buildOutlineGenerationPrompt({
        novel: { title: '测试', genre: '武侠' },
        characters: [],
        idea: '一个少年学武的故事',
        chapterCount: 10,
        startChapter: 1
      })
      expect(result[0].content).toContain('10')
      expect(result[1].content).toContain('一个少年学武的故事')
    })

    it('includes existing outlines as reference', () => {
      const result = buildOutlineGenerationPrompt({
        novel: { title: '测试' },
        characters: [],
        idea: '继续故事',
        chapterCount: 5,
        startChapter: 4,
        existingOutlines: [
          { chapterNumber: 1, description: '开篇' },
          { chapterNumber: 2, description: '发展' },
          { chapterNumber: 3, description: '转折' }
        ]
      })
      expect(result[1].content).toContain('已有大纲')
      expect(result[1].content).toContain('开篇')
    })
  })

  describe('buildCharacterExtractionPrompt', () => {
    it('passes chapter content', () => {
      const result = buildCharacterExtractionPrompt('张三走进了房间')
      expect(result[1].content).toBe('张三走进了房间')
      expect(result[0].content).toContain('JSON')
    })

    it('提示用本名而非场景专属称呼作为 name（防「美人」泛化）', () => {
      const sys = buildCharacterExtractionPrompt('内容')[0].content
      expect(sys).toContain('本名')
      expect(sys).toContain('跨章节必须用同一个 name')
    })
  })

  describe('buildCharacterEnrichPrompt', () => {
    it('supports currentState and warns that title-like names are not real names', () => {
      const result = buildCharacterEnrichPrompt({
        novel: {
          title: '后宫求生',
          genre: '古言',
          worldSetting: '宫廷后院，嫔妃、宫女和太监尊卑分明。'
        },
        character: { name: '孙美人' },
        existingCharacters: [
          {
            name: '林晚',
            description: '女主，低位嫔妃',
            realName: '林晚',
            displayTitle: '林美人',
            rolePosition: '低位妃嫔',
            storyRole: '主视角求生者'
          }
        ],
        outlines: [{ chapterNumber: 1, description: '孙美人第一次出现。' }],
        fieldsToEnrich: [
          'realName',
          'displayTitle',
          'rolePosition',
          'storyRole',
          'description',
          'currentState'
        ]
      })

      expect(result[0].content).toContain('称谓/位分')
      expect(result[0].content).toContain('不要把称谓当成本名')
      expect(result[0].content).toContain('本名')
      expect(result[0].content).toContain('realName 与 displayTitle 必须分开')
      expect(result[0].content).toContain('同类配角必须差异化')
      expect(result[1].content).toContain('realName')
      expect(result[1].content).toContain('displayTitle')
      expect(result[1].content).toContain('rolePosition')
      expect(result[1].content).toContain('storyRole')
      expect(result[1].content).toContain('currentState')
      expect(result[1].content).toContain('当前状态')
      expect(result[1].content).toContain('孙美人')
    })
  })

  describe('buildStoryArcPrompt', () => {
    it('includes chapter range', () => {
      const result = buildStoryArcPrompt(
        [{ chapterNumber: 1, title: '开始', summary: '故事开始' }],
        1,
        5
      )
      expect(result[0].content).toContain('第1章')
      expect(result[0].content).toContain('第5章')
      expect(result[1].content).toContain('故事开始')
    })
  })

  describe('buildPlotThreadExtractionPrompt', () => {
    it('demands a strict JSON array and documents the kind/summary/groundQuote contract', () => {
      const result = buildPlotThreadExtractionPrompt({
        chapterNumber: 3,
        chapterContent: '正文',
        activeForeshadowing: [],
        activePlotPoints: []
      })
      expect(result).toHaveLength(2)
      expect(result[0].role).toBe('system')
      expect(result[1].role).toBe('user')
      const sys = result[0].content
      expect(sys).toContain('JSON')
      expect(sys).toContain('kind')
      expect(sys).toContain('summary')
      expect(sys).toContain('groundQuote')
      expect(sys).toContain('relatedTo')
      // 五种线索类型都要写进契约，模型才能正确归类回收/推进/了结
      expect(sys).toContain('foreshadow_setup')
      expect(sys).toContain('foreshadow_payoff')
      expect(sys).toContain('plot_open')
      expect(sys).toContain('plot_advance')
      expect(sys).toContain('plot_resolve')
    })

    it('anchors to the chapter number and embeds the chapter content as grounding source', () => {
      const result = buildPlotThreadExtractionPrompt({
        chapterNumber: 7,
        chapterContent: '林川在井底发现一枚旧铜钥匙',
        activeForeshadowing: [],
        activePlotPoints: []
      })
      expect(result[1].content).toContain('第7章')
      expect(result[1].content).toContain('林川在井底发现一枚旧铜钥匙')
    })

    it('lists active foreshadowing and plot points so the model matches instead of re-creating', () => {
      const result = buildPlotThreadExtractionPrompt({
        chapterNumber: 5,
        chapterContent: '正文',
        activeForeshadowing: [{ content: '墙上的猎枪' }],
        activePlotPoints: [{ description: '主角与师门的恩怨未了' }]
      })
      expect(result[1].content).toContain('已有待回收伏笔')
      expect(result[1].content).toContain('墙上的猎枪')
      expect(result[1].content).toContain('已有活跃剧情线索')
      expect(result[1].content).toContain('主角与师门的恩怨未了')
    })

    it('shows a placeholder when there is nothing active to match against', () => {
      const result = buildPlotThreadExtractionPrompt({
        chapterNumber: 1,
        chapterContent: '正文',
        activeForeshadowing: [],
        activePlotPoints: []
      })
      expect(result[1].content).toContain('（暂无）')
    })
  })
})
