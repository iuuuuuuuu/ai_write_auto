<script setup lang="ts">
import { Icon } from '@iconify/vue'
import {
  cleanAiChapterTitle,
  formatAiTitleUsage,
  type AiTitleUsage
} from '../../utils/chapter-title'
import type {
  ChapterDirectionCandidate,
  ChapterWorkflowStartPayload
} from '../../utils/chapter-workflow-types'

interface ChapterRefOption {
  label: string
  value: number
}

interface ExistingOutlineInput {
  chapterNumber: number
  description: string
}

interface Props {
  show: boolean
  novelId: number
  novelAiConfigId?: number | null
  nextChapterNumber: number
  previousChapterTitle?: string | null
  position?: 'end' | 'before' | 'after'
  refChapterId?: number | null
  chapterRefOptions?: ChapterRefOption[]
  existingOutlines?: ExistingOutlineInput[]
}

const props = withDefaults(defineProps<Props>(), {
  position: 'end',
  refChapterId: null,
  chapterRefOptions: () => [],
  existingOutlines: () => []
})
const emit = defineEmits<{
  'update:show': [value: boolean]
  created: [value: { chapterId: number; payload: ChapterWorkflowStartPayload }]
}>()

const message = useMessage()
const currentStep = ref(1)
const candidateCount = ref(3)
const idea = ref('')
const candidates = ref<ChapterDirectionCandidate[]>([])
const selectedCandidateIndex = ref<number | null>(null)
const generatingCandidates = ref(false)
const titleDraft = ref('')
const suggestedTitleUsage = ref<AiTitleUsage | null>(null)
const generatingTitle = ref(false)
const creatingChapter = ref(false)
const chapterPosition = ref<'end' | 'before' | 'after'>(props.position)
const chapterRefId = ref<number | null>(props.refChapterId)

const visible = computed({
  get: () => props.show,
  set: (value) => emit('update:show', value)
})
const selectedCandidate = computed(() => {
  if (selectedCandidateIndex.value == null) return null
  return candidates.value[selectedCandidateIndex.value] || null
})

watch(
  () => props.show,
  (show) => {
    if (show) resetState()
  }
)

watch(
  () => props.position,
  (position) => {
    chapterPosition.value = position
  }
)

watch(
  () => props.refChapterId,
  (refChapterId) => {
    chapterRefId.value = refChapterId
  }
)

function resetState() {
  currentStep.value = 1
  candidateCount.value = 3
  idea.value = ''
  candidates.value = []
  selectedCandidateIndex.value = null
  titleDraft.value = ''
  suggestedTitleUsage.value = null
  chapterPosition.value = props.position
  chapterRefId.value = props.refChapterId
}

function formatCandidateForIdea(candidate: ChapterDirectionCandidate | null) {
  if (!candidate) return idea.value.trim()
  return [
    `已选章节方向：${candidate.title}`,
    `主题：${candidate.theme}`,
    `剧情走向：${candidate.direction}`,
    candidate.keyBeats.length ?
      `关键节拍：${candidate.keyBeats.join('；')}`
    : '',
    candidate.riskNotes.length ?
      `风险提醒：${candidate.riskNotes.join('；')}`
    : '',
    idea.value.trim() ? `用户补充：${idea.value.trim()}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}

async function generateCandidates() {
  if (generatingCandidates.value) return
  generatingCandidates.value = true
  selectedCandidateIndex.value = null
  candidates.value = []
  try {
    const result = await $fetch<{ candidates: ChapterDirectionCandidate[] }>(
      '/api/ai/generate-chapter-direction-candidates',
      {
        method: 'POST',
        body: {
          novelId: props.novelId,
          chapterNumber: props.nextChapterNumber,
          count: candidateCount.value,
          idea: idea.value.trim() || undefined,
          position: chapterPosition.value,
          refChapterId: chapterRefId.value || undefined,
          existingOutlines: props.existingOutlines
        }
      }
    )
    candidates.value = result.candidates
    if (!result.candidates.length) {
      message.warning('AI 未返回有效方向候选')
    }
  } catch (error: unknown) {
    message.error(error instanceof Error ? error.message : '生成方向候选失败')
  } finally {
    generatingCandidates.value = false
  }
}

function selectCandidate(index: number) {
  selectedCandidateIndex.value = index
  titleDraft.value = candidates.value[index]?.title || ''
  suggestedTitleUsage.value = null
}

async function generateTitle() {
  if (generatingTitle.value) return
  generatingTitle.value = true
  suggestedTitleUsage.value = null
  try {
    const candidate = selectedCandidate.value
    const result = await $fetch<{ title: string; usage?: AiTitleUsage }>(
      '/api/ai/suggest-title',
      {
        method: 'POST',
        body: {
          novelId: props.novelId,
          chapterNumber: props.nextChapterNumber,
          previousChapterTitle: props.previousChapterTitle || undefined,
          direction: candidate?.direction || undefined,
          theme: candidate?.theme || undefined,
          keyBeats: candidate?.keyBeats || undefined,
          idea: idea.value.trim() || undefined
        }
      }
    )
    const cleaned = cleanAiChapterTitle(result.title)
    if (!cleaned) {
      message.warning('AI 未能生成有效标题')
      return
    }
    titleDraft.value = cleaned
    suggestedTitleUsage.value = result.usage || null
  } catch (error: unknown) {
    message.error(error instanceof Error ? error.message : '生成章节名失败')
  } finally {
    generatingTitle.value = false
  }
}

function nextStep() {
  if (currentStep.value === 1 && !selectedCandidate.value) {
    message.warning('请先选择一个方向候选')
    return
  }
  if (currentStep.value === 2 && !titleDraft.value.trim()) {
    message.warning('请先确认章节名')
    return
  }
  currentStep.value = Math.min(currentStep.value + 1, 3)
}

function previousStep() {
  currentStep.value = Math.max(currentStep.value - 1, 1)
}

async function createChapter() {
  const title = titleDraft.value.trim()
  if (!title) {
    message.warning('请先确认章节名')
    return
  }
  creatingChapter.value = true
  try {
    const body: Record<string, unknown> = { title }
    if (chapterPosition.value !== 'end' && chapterRefId.value) {
      body.position = chapterPosition.value
      body.refChapterId = chapterRefId.value
    }
    const result = await $fetch<{ id: number }>(
      `/api/novels/${props.novelId}/chapters`,
      { method: 'POST', body }
    )
    emit('created', {
      chapterId: result.id,
      payload: {
        candidate: selectedCandidate.value,
        idea: formatCandidateForIdea(selectedCandidate.value),
        title
      }
    })
    visible.value = false
  } catch (error: unknown) {
    message.error(error instanceof Error ? error.message : '创建章节失败')
  } finally {
    creatingChapter.value = false
  }
}
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    title="工作流生成新章节"
    style="width: min(92vw, 760px); max-width: 92vw"
  >
    <div class="space-y-4">
      <NSteps
        :current="currentStep"
        size="small"
      >
        <NStep title="方向候选" />
        <NStep title="章节名" />
        <NStep title="创建章节" />
      </NSteps>

      <div
        v-show="currentStep === 1"
        class="space-y-4"
      >
        <NForm label-placement="top">
          <div
            class="grid grid-cols-1 gap-3 md:grid-cols-[160px_minmax(0,1fr)]"
          >
            <NFormItem label="候选数量">
              <NInputNumber
                v-model:value="candidateCount"
                :min="1"
                :max="8"
                class="w-full"
              />
            </NFormItem>
            <NFormItem label="补充要求">
              <NInput
                v-model:value="idea"
                type="textarea"
                placeholder="可选：希望下一章重点推进什么，或避免什么"
                :rows="2"
              />
            </NFormItem>
          </div>
          <div
            v-if="chapterRefOptions.length"
            class="grid grid-cols-1 gap-3 md:grid-cols-2"
          >
            <NFormItem label="章节位置">
              <NSelect
                v-model:value="chapterPosition"
                :options="[
                  { label: '添加到末尾', value: 'end' },
                  { label: '插入到指定章节之前', value: 'before' },
                  { label: '插入到指定章节之后', value: 'after' }
                ]"
              />
            </NFormItem>
            <NFormItem
              v-if="chapterPosition !== 'end'"
              label="参考章节"
            >
              <NSelect
                v-model:value="chapterRefId"
                filterable
                placeholder="选择参考章节"
                :options="chapterRefOptions"
              />
            </NFormItem>
          </div>
        </NForm>
        <div class="flex justify-end">
          <NButton
            type="primary"
            :loading="generatingCandidates"
            @click="generateCandidates"
          >
            <template #icon>
              <Icon icon="lucide:sparkles" />
            </template>
            生成方向候选
          </NButton>
        </div>
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <button
            v-for="(candidate, index) in candidates"
            :key="`${candidate.title}-${index}`"
            type="button"
            class="rounded-lg border p-3 text-left transition-colors"
            :class="
              selectedCandidateIndex === index ?
                'border-primary-400 bg-primary-50 dark:bg-primary-950/30'
              : 'border-(--ui-border) bg-(--ui-bg) hover:border-primary-300'
            "
            @click="selectCandidate(index)"
          >
            <div class="font-medium text-(--ui-text-highlighted)">
              {{ candidate.title }}
            </div>
            <div class="mt-1 text-xs text-primary-500">
              {{ candidate.theme }}
            </div>
            <p class="mt-2 text-sm leading-relaxed text-(--ui-text-muted)">
              {{ candidate.direction }}
            </p>
            <div
              v-if="candidate.keyBeats.length"
              class="mt-2 text-xs text-(--ui-text-dimmed)"
            >
              {{ candidate.keyBeats.join(' / ') }}
            </div>
          </button>
        </div>
      </div>

      <div
        v-show="currentStep === 2"
        class="space-y-4"
      >
        <NAlert
          v-if="selectedCandidate"
          type="info"
          :show-icon="false"
        >
          已选方向：{{ selectedCandidate.title }} -
          {{ selectedCandidate.theme }}
        </NAlert>
        <NForm label-placement="top">
          <NFormItem label="章节名">
            <NInput
              v-model:value="titleDraft"
              placeholder="确认或修改章节名"
            />
          </NFormItem>
        </NForm>
        <div
          v-if="suggestedTitleUsage"
          class="text-xs text-(--ui-text-dimmed)"
        >
          {{ formatAiTitleUsage(suggestedTitleUsage) }}
        </div>
        <div class="flex justify-end">
          <NButton
            secondary
            type="primary"
            :loading="generatingTitle"
            @click="generateTitle"
          >
            <template #icon>
              <Icon icon="lucide:sparkles" />
            </template>
            重新生成章节名
          </NButton>
        </div>
      </div>

      <div
        v-show="currentStep === 3"
        class="space-y-4"
      >
        <NAlert
          type="success"
          :show-icon="false"
        >
          将创建「{{
            titleDraft || '未命名章节'
          }}」，然后进入本章大纲、剧情计划和正文生成工作流。
        </NAlert>
        <div
          v-if="selectedCandidate"
          class="rounded-lg border border-(--ui-border) bg-(--ui-bg-muted) p-3 text-sm"
        >
          <div class="font-medium text-(--ui-text-highlighted)">
            {{ selectedCandidate.title }}
          </div>
          <p class="mt-1 text-(--ui-text-muted)">
            {{ selectedCandidate.direction }}
          </p>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex justify-between gap-2">
        <NButton @click="visible = false">取消</NButton>
        <div class="flex gap-2">
          <NButton
            :disabled="currentStep <= 1"
            @click="previousStep"
          >
            上一步
          </NButton>
          <NButton
            v-if="currentStep < 3"
            type="primary"
            @click="nextStep"
          >
            下一步
          </NButton>
          <NButton
            v-else
            type="primary"
            :loading="creatingChapter"
            @click="createChapter"
          >
            创建并继续
          </NButton>
        </div>
      </div>
    </template>
  </NModal>
</template>
