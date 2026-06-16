<script setup lang="ts">
import type { FormInst } from 'naive-ui'
import {
  NOVEL_GENRE_GROUP_LABELS,
  NOVEL_GENRES,
  getNovelGenreColor,
  getNovelGenreLabelKey,
  getNovelGenreMeta,
  type NovelGenreGroup
} from '~~/shared/novel-catalog'

interface NovelTemplateItem {
  id: number
  name: string
  genre: string
  defaultStyleGuide: string | null
  defaultAiPrompt: string | null
  defaultTemperature: string | null
}

interface CreatedNovel {
  id: number
  title: string
  description: string | null
  genre: string | null
  status: string
  wordCount: number | null
  createdAt: string
  updatedAt: string
}

interface DescriptionCandidate {
  label: string
  style: string
  description: string
  strengths: string[]
  riskNotes: string[]
}

interface DescriptionCandidatesResponse {
  candidates: DescriptionCandidate[]
}

const WORLDBUILDING_VARIANT_FOCUSES = [
  '宫廷权力格局：侧重后宫、朝堂与皇权制衡',
  '系统规则玩法：侧重任务限制、失败代价和可钻空子',
  '人物关系网络：侧重皇帝、白月光、妃嫔和主角的误判',
  '日常场景切口：侧重寝宫、御膳、请安、赏赐等可写场景',
  '生存策略路线：侧重主角如何借现代经验低风险破局',
  '情感拉扯规则：侧重亲密关系、信任建立和危险边界',
  '原书剧情偏移：侧重穿书信息差、剧情节点和蝴蝶效应'
] as const

const show = defineModel<boolean>('show', { default: false })
const emit = defineEmits<{
  created: [novel: CreatedNovel]
}>()

const { t, locale } = useI18n()
const message = useMessage()
const api = useApi()
const { createNovel } = useNovels()
const formRef = useTemplateRef<FormInst>('formRef')

const createStep = shallowRef(1)
const creatingNovel = shallowRef(false)
const descriptionCandidateCount = shallowRef<number | null>(3)
const descriptionCandidates = shallowRef<DescriptionCandidate[]>([])
const selectedDescriptionCandidateIndex = shallowRef<number | null>(null)
const generatingDescriptionCandidates = shallowRef(false)
const form = reactive({
  templateId: null as number | null,
  title: '',
  genre: null as string | null,
  description: '',
  worldSetting: '',
  styleGuide: '',
  aiTemperature: null as string | null,
  aiExtraPrompt: ''
})

const { data: novelTemplatesResponse } = await useFetch<NovelTemplateItem[]>(
  '/api/novels/templates',
  {
    default: () => []
  }
)

const novelTemplates = computed(() => novelTemplatesResponse.value || [])
const selectedTemplate = computed(
  () =>
    novelTemplates.value.find((template) => template.id === form.templateId) ||
    null
)
const stepItems = ['选择类型', '基础信息', '设定预览']

const genreOptions = computed(() => {
  const groups = new Map<
    NovelGenreGroup,
    Array<{ label: string; value: string }>
  >()
  for (const genre of NOVEL_GENRES) {
    if (!groups.has(genre.group)) groups.set(genre.group, [])
    groups
      .get(genre.group)
      ?.push({ label: t(genre.labelKey), value: genre.value })
  }

  return Array.from(groups.entries()).map(([group, options]) => ({
    type: 'group',
    label:
      locale.value === 'zh-CN' ?
        NOVEL_GENRE_GROUP_LABELS[group].zh
      : NOVEL_GENRE_GROUP_LABELS[group].en,
    key: `genre-group-${group}`,
    children: options
  }))
})

const recommendedTemplates = computed(() => {
  if (!form.genre) return novelTemplates.value
  return novelTemplates.value.filter(
    (template) => template.genre === form.genre
  )
})

const templateOptions = computed(() =>
  recommendedTemplates.value.map((template) => ({
    label: `${template.name} · ${t(getNovelGenreLabelKey(template.genre))}`,
    value: template.id
  }))
)

const selectedTemplateLabel = computed(() => {
  if (!selectedTemplate.value) return ''
  return `${selectedTemplate.value.name} · ${t(getNovelGenreLabelKey(selectedTemplate.value.genre))}`
})

const selectedGenreMeta = computed(() => getNovelGenreMeta(form.genre))
const canGenerateDescription = computed(
  () => !!form.title.trim() && !!form.genre
)
const descriptionGenerateLabel = computed(() =>
  form.description.trim() ? 'AI 丰满候选' : 'AI 生成候选'
)
const normalizedDescriptionCandidateCount = computed(() => {
  const count = descriptionCandidateCount.value
  if (typeof count !== 'number' || !Number.isFinite(count)) return 3
  return Math.min(6, Math.max(1, Math.floor(count)))
})
const hasDescriptionCandidates = computed(
  () => descriptionCandidates.value.length > 0
)
const canGenerateWorldbuilding = computed(() => !!form.title.trim())
const { streaming: generatingWorldbuilding, startStream: streamWorldbuilding } =
  useAiStream()
const busy = computed(
  () =>
    creatingNovel.value ||
    generatingDescriptionCandidates.value ||
    generatingWorldbuilding.value
)

watch(
  () => form.genre,
  (genre) => {
    const current = novelTemplates.value.find(
      (template) => template.id === form.templateId
    )
    if (current && current.genre === genre) return

    const matchedTemplates =
      genre ?
        novelTemplates.value.filter((template) => template.genre === genre)
      : []
    const [matchedTemplate] = matchedTemplates
    form.templateId =
      matchedTemplates.length === 1 && matchedTemplate ?
        matchedTemplate.id
      : null
  }
)

watch(recommendedTemplates, (templates) => {
  const [template] = templates
  if (!form.genre || form.templateId || templates.length !== 1 || !template) {
    return
  }
  form.templateId = template.id
})

watch(
  () => form.templateId,
  (templateId) => {
    if (!templateId) return
    const template = novelTemplates.value.find((item) => item.id === templateId)
    if (!template) return
    applyTemplate(template, false)
  }
)

watch(show, (visible) => {
  if (!visible) resetForm()
})

function applyTemplate(template: NovelTemplateItem, overwrite: boolean) {
  form.genre = template.genre
  if (template.defaultStyleGuide && (overwrite || !form.styleGuide.trim())) {
    form.styleGuide = template.defaultStyleGuide
  }
  if (template.defaultAiPrompt && (overwrite || !form.aiExtraPrompt.trim())) {
    form.aiExtraPrompt = template.defaultAiPrompt
  }
  if (template.defaultTemperature && (overwrite || !form.aiTemperature)) {
    form.aiTemperature = template.defaultTemperature
  }
}

function reapplySelectedTemplate() {
  if (!selectedTemplate.value) return
  applyTemplate(selectedTemplate.value, true)
  message.success(`已覆盖为「${selectedTemplate.value.name}」模板的写作设定`)
}

function resetForm() {
  createStep.value = 1
  descriptionCandidateCount.value = 3
  descriptionCandidates.value = []
  selectedDescriptionCandidateIndex.value = null
  form.templateId = null
  form.title = ''
  form.genre = null
  form.description = ''
  form.worldSetting = ''
  form.styleGuide = ''
  form.aiTemperature = null
  form.aiExtraPrompt = ''
}

function getFirstFormErrorMessage(error: unknown) {
  if (Array.isArray(error)) {
    const firstError = error.flat().find((item) => item?.message)
    return firstError?.message ?? '表单校验未通过'
  }

  return '表单校验未通过'
}

function scrollToFirstFormError() {
  requestAnimationFrame(() => {
    document.querySelector('.n-form-item-feedback--error')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    })
  })
}

function formatAiGenerateError(error: string) {
  return error === 'Failed to fetch' ?
      'AI 服务连接失败，请检查服务是否正在运行'
    : error
}

function goNext() {
  if (createStep.value === 1 && !form.genre) {
    message.warning('请选择小说类型')
    return
  }
  if (createStep.value === 2 && !form.title.trim()) {
    message.warning('请输入小说标题')
    return
  }
  createStep.value = Math.min(createStep.value + 1, 3)
}

function goPrevious() {
  createStep.value = Math.max(createStep.value - 1, 1)
}

async function generateDescription() {
  if (!canGenerateDescription.value || generatingDescriptionCandidates.value) {
    return
  }
  const idea = form.description.trim()
  generatingDescriptionCandidates.value = true
  descriptionCandidates.value = []
  selectedDescriptionCandidateIndex.value = null
  try {
    const response = await api.post<DescriptionCandidatesResponse>(
      '/api/ai/generate-description-candidates',
      {
        title: form.title.trim(),
        genre: form.genre,
        template: selectedTemplate.value?.name || undefined,
        idea: idea || undefined,
        count: normalizedDescriptionCandidateCount.value
      },
      { silent: true }
    )
    descriptionCandidates.value = response.candidates
    if (response.candidates.length) {
      message.success(`已生成 ${response.candidates.length} 个简介候选`)
    }
  } catch (error) {
    message.error(
      formatAiGenerateError(extractErrorMessage(error, '生成简介候选失败'))
    )
  } finally {
    generatingDescriptionCandidates.value = false
  }
}

function selectDescriptionCandidate(
  candidate: DescriptionCandidate,
  index: number
) {
  selectedDescriptionCandidateIndex.value = index
  form.description = candidate.description
}

function createWorldbuildingDiversitySeed() {
  const randomId = globalThis.crypto?.randomUUID?.()
  if (randomId) return `world-${randomId}`
  return `world-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function pickWorldbuildingVariantFocus(seed: string) {
  const seedOffset = [...seed].reduce(
    (total, char) => total + char.charCodeAt(0),
    0
  )
  return (
    WORLDBUILDING_VARIANT_FOCUSES[
      seedOffset % WORLDBUILDING_VARIANT_FOCUSES.length
    ] || WORLDBUILDING_VARIANT_FOCUSES[0]
  )
}

async function generateWorldbuilding() {
  if (!canGenerateWorldbuilding.value) return
  const diversitySeed = createWorldbuildingDiversitySeed()
  const variantFocus = pickWorldbuildingVariantFocus(diversitySeed)
  const previousWorldSetting = form.worldSetting.trim()
  const previousStyleGuide = form.styleGuide.trim()
  form.worldSetting = ''
  form.styleGuide = ''
  let generatedText = ''
  await streamWorldbuilding({
    url: '/api/ai/worldbuilding',
    body: {
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      genre: form.genre || undefined,
      diversitySeed,
      variantFocus,
      previousWorldSetting: previousWorldSetting || undefined,
      previousStyleGuide: previousStyleGuide || undefined
    },
    onChunk: (content) => {
      generatedText += content
      // 增量从半截 JSON 里抽出 worldSetting 字符串值，让世界观边写边显
      const match = generatedText.match(
        /"worldSetting"\s*:\s*"((?:[^"\\]|\\.)*)/
      )
      form.worldSetting =
        match ?
          match[1]!.replace(/\\n/g, '\n').replace(/\\"/g, '"')
        : 'AI 正在整理世界观与写作风格...'
    },
    onDone: (_fullContent, parsedJson) => {
      const parsed =
        parsedJson && typeof parsedJson === 'object' ?
          (parsedJson as Record<string, unknown>)
        : null
      const worldSetting =
        typeof parsed?.worldSetting === 'string' ?
          parsed.worldSetting.trim()
        : ''
      const styleGuide =
        typeof parsed?.styleGuide === 'string' ? parsed.styleGuide.trim() : ''
      form.worldSetting = worldSetting || generatedText.trim()
      form.styleGuide = styleGuide
    },
    onError: (error) => {
      form.worldSetting = generatedText.trim()
      message.error(formatAiGenerateError(error))
    }
  })
}

async function handleCreateNovel() {
  try {
    await formRef.value?.validate()
  } catch (error) {
    message.error(getFirstFormErrorMessage(error))
    scrollToFirstFormError()
    return
  }

  creatingNovel.value = true
  try {
    const novel = await createNovel({
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      genre: form.genre || undefined,
      worldSetting: form.worldSetting.trim() || undefined,
      styleGuide: form.styleGuide.trim() || undefined,
      aiTemperature: form.aiTemperature || undefined,
      aiExtraPrompt: form.aiExtraPrompt.trim() || undefined
    })
    message.success('小说创建成功')
    show.value = false
    emit('created', novel)
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : '创建小说失败'
    message.error(errorMessage)
  } finally {
    creatingNovel.value = false
  }
}
</script>

<template>
  <NModal
    v-model:show="show"
    preset="card"
    :title="t('novel.create')"
    style="max-width: 720px"
    :mask-closable="!busy"
    :close-on-esc="!busy"
    :closable="!busy"
  >
    <div class="mb-5 grid grid-cols-3 gap-2 text-xs text-(--ui-text-muted)">
      <button
        v-for="(item, index) in stepItems"
        :key="item"
        type="button"
        class="rounded-xl border px-3 py-2 text-left transition-colors"
        :class="
          createStep === index + 1 ?
            'border-primary-500 bg-primary-500/10 text-primary-600'
          : 'border-(--ui-border) bg-(--ui-bg-muted)'
        "
        @click="createStep = index + 1"
      >
        <span class="block text-[10px] opacity-70">STEP {{ index + 1 }}</span>
        <span class="mt-0.5 block font-medium">{{ item }}</span>
      </button>
    </div>

    <NForm
      ref="formRef"
      :model="form"
      label-placement="top"
    >
      <div
        v-show="createStep === 1"
        class="space-y-4"
      >
        <NFormItem
          label="小说类型"
          path="genre"
          :rule="{
            required: true,
            message: '请选择小说类型',
            trigger: ['change']
          }"
        >
          <NSelect
            v-model:value="form.genre"
            :options="genreOptions"
            placeholder="选择主类型，模板会按类型推荐"
            filterable
          />
        </NFormItem>

        <NFormItem
          v-if="templateOptions.length"
          label="类型模板"
          path="templateId"
        >
          <NSelect
            v-if="templateOptions.length > 1"
            v-model:value="form.templateId"
            :options="templateOptions"
            placeholder="选择模板自动填充写作设定"
            filterable
            clearable
          />
          <div
            v-else-if="selectedTemplate"
            class="flex items-center justify-between gap-3 rounded-lg border border-(--ui-border) bg-(--ui-bg-muted) px-3 py-2"
          >
            <div class="min-w-0">
              <p class="truncate text-sm text-(--ui-text-highlighted)">
                {{ selectedTemplateLabel }}
              </p>
              <p class="mt-0.5 text-xs text-(--ui-text-muted)">
                写作风格、AI 提示词和温度已随模板带入
              </p>
            </div>
            <Icon
              icon="lucide:check"
              class="h-4 w-4 shrink-0 text-primary-500"
            />
          </div>
        </NFormItem>

        <div
          class="rounded-2xl border border-(--ui-border) bg-(--ui-bg-muted) p-4"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-(--ui-text-highlighted)">
                {{ t(selectedGenreMeta.labelKey) }}
              </p>
              <p class="mt-1 text-xs leading-5 text-(--ui-text-muted)">
                {{
                  selectedTemplate?.name ||
                  '选择模板后会带入默认世界观、文风和创作温度。'
                }}
              </p>
            </div>
            <span
              class="h-9 w-9 shrink-0 rounded-full"
              :style="{ backgroundColor: getNovelGenreColor(form.genre) }"
            />
          </div>
          <NButton
            v-if="selectedTemplate"
            class="mt-3"
            size="small"
            secondary
            :disabled="busy"
            @click="reapplySelectedTemplate"
          >
            <template #icon><Icon icon="lucide:wand-sparkles" /></template>
            覆盖写作设定
          </NButton>
        </div>
      </div>

      <div
        v-show="createStep === 2"
        class="space-y-4"
      >
        <NFormItem
          label="小说标题"
          path="title"
          :rule="{
            required: true,
            message: '请输入小说标题',
            trigger: ['blur', 'input']
          }"
        >
          <NInput
            v-model:value="form.title"
            placeholder="输入小说标题"
            size="large"
            :maxlength="200"
            show-count
            autofocus
            @keyup.enter="goNext"
          />
        </NFormItem>

        <NFormItem
          label="简介"
          path="description"
        >
          <template #label>
            <div
              class="flex w-full flex-wrap items-center justify-between gap-3"
            >
              <span>简介</span>
              <div class="flex items-center gap-2">
                <span class="text-xs text-(--ui-text-muted)">候选数</span>
                <NInputNumber
                  v-model:value="descriptionCandidateCount"
                  size="tiny"
                  :min="1"
                  :max="6"
                  :show-button="false"
                  :disabled="busy"
                  class="w-16"
                />
                <NTooltip :disabled="canGenerateDescription">
                  <template #trigger>
                    <NButton
                      size="tiny"
                      quaternary
                      :loading="generatingDescriptionCandidates"
                      :disabled="!canGenerateDescription"
                      @click="generateDescription"
                    >
                      <template #icon><Icon icon="lucide:sparkles" /></template>
                      {{ descriptionGenerateLabel }}
                    </NButton>
                  </template>
                  请先填写标题和类型；也可以先写想法，再让 AI 丰满。
                </NTooltip>
              </div>
            </div>
          </template>
          <div class="w-full space-y-3">
            <NInput
              v-model:value="form.description"
              type="textarea"
              placeholder="先写你的故事想法，或留空让 AI 生成简介"
              :rows="4"
              :maxlength="5000"
              show-count
            />

            <div
              v-if="hasDescriptionCandidates"
              class="grid gap-2"
            >
              <button
                v-for="(candidate, index) in descriptionCandidates"
                :key="`${candidate.label}-${index}`"
                type="button"
                class="rounded-xl border p-3 text-left transition-colors"
                :class="
                  selectedDescriptionCandidateIndex === index ?
                    'border-primary-500 bg-primary-500/10'
                  : 'border-(--ui-border) bg-(--ui-bg-muted) hover:border-primary-300'
                "
                @click="selectDescriptionCandidate(candidate, index)"
              >
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="rounded-full bg-primary-500/10 px-2 py-0.5 text-xs font-medium text-primary-600"
                  >
                    {{ candidate.label }}
                  </span>
                  <span class="text-xs text-(--ui-text-muted)">
                    {{ candidate.style }}
                  </span>
                </div>
                <p class="mt-2 text-sm leading-6 text-(--ui-text-highlighted)">
                  {{ candidate.description }}
                </p>
                <div
                  v-if="
                    candidate.strengths.length || candidate.riskNotes.length
                  "
                  class="mt-2 flex flex-wrap gap-1.5 text-xs text-(--ui-text-muted)"
                >
                  <span
                    v-for="strength in candidate.strengths"
                    :key="`strength-${index}-${strength}`"
                    class="rounded-full bg-emerald-500/10 px-2 py-0.5 text-emerald-600"
                  >
                    {{ strength }}
                  </span>
                  <span
                    v-for="riskNote in candidate.riskNotes"
                    :key="`risk-${index}-${riskNote}`"
                    class="rounded-full bg-amber-500/10 px-2 py-0.5 text-amber-600"
                  >
                    {{ riskNote }}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </NFormItem>
      </div>

      <div
        v-show="createStep === 3"
        class="space-y-4"
      >
        <div
          class="flex items-center justify-between gap-3 rounded-2xl border border-(--ui-border) bg-(--ui-bg-muted) p-3"
        >
          <div>
            <p class="text-sm font-medium text-(--ui-text-highlighted)">
              设定预览
            </p>
            <p class="mt-1 text-xs text-(--ui-text-muted)">
              世界观和写作风格可选，创建后仍可继续调整。
            </p>
          </div>
          <NButton
            size="small"
            secondary
            :loading="generatingWorldbuilding"
            :disabled="!canGenerateWorldbuilding"
            @click="generateWorldbuilding"
          >
            <template #icon><Icon icon="lucide:sparkles" /></template>
            AI 生成设定
          </NButton>
        </div>

        <NFormItem
          label="世界观"
          path="worldSetting"
        >
          <NInput
            v-model:value="form.worldSetting"
            type="textarea"
            placeholder="时代背景、地理环境、势力格局、核心规则等"
            :rows="5"
            :maxlength="20000"
            show-count
          />
        </NFormItem>

        <NFormItem
          label="写作风格"
          path="styleGuide"
        >
          <NInput
            v-model:value="form.styleGuide"
            type="textarea"
            placeholder="叙事口吻、节奏、语言风格、禁用表达等"
            :rows="4"
            :maxlength="10000"
            show-count
          />
        </NFormItem>

        <NFormItem
          label="AI 附加提示词"
          path="aiExtraPrompt"
        >
          <NInput
            v-model:value="form.aiExtraPrompt"
            type="textarea"
            placeholder="可选，用于补充 AI 写作时需要长期遵守的题材规则"
            :rows="3"
            :maxlength="5000"
            show-count
          />
        </NFormItem>
      </div>
    </NForm>

    <template #footer>
      <div class="flex justify-between gap-3">
        <NButton
          v-if="createStep > 1"
          size="small"
          quaternary
          :disabled="busy"
          @click="goPrevious"
        >
          <template #icon><Icon icon="lucide:arrow-left" /></template>
          上一步
        </NButton>
        <span v-else />

        <div class="flex gap-2">
          <NButton
            size="small"
            :disabled="busy"
            @click="show = false"
            >{{ t('common.cancel') }}</NButton
          >
          <NButton
            v-if="createStep < 3"
            type="primary"
            size="small"
            :disabled="busy"
            @click="goNext"
          >
            下一步
          </NButton>
          <NButton
            v-else
            type="primary"
            size="small"
            :loading="creatingNovel"
            @click="handleCreateNovel"
          >
            {{ t('common.create') }}
          </NButton>
        </div>
      </div>
    </template>
  </NModal>
</template>
