<script setup lang="ts">
/**
 * 通用候选选择器：数量输入 + 生成按钮 + 候选卡片列表（选中态）。
 * 大纲候选 / 剧情计划候选 / 正文开头候选共用，父组件把领域候选映射成 CandidateDisplay。
 */
export interface CandidateDisplay {
  title?: string
  subtitle?: string
  body: string
  tags?: string[]
}

const props = withDefaults(
  defineProps<{
    items: CandidateDisplay[]
    loading?: boolean
    disabled?: boolean
    generateLabel?: string
    countMin?: number
    countMax?: number
    emptyHint?: string
  }>(),
  {
    loading: false,
    disabled: false,
    generateLabel: 'AI 生成候选',
    countMin: 1,
    countMax: 8,
    emptyHint: ''
  }
)

const count = defineModel<number>('count', { default: 3 })
const selectedIndex = defineModel<number | null>('selectedIndex', {
  default: null
})

const emit = defineEmits<{ generate: [] }>()

function selectItem(index: number) {
  selectedIndex.value = index
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-end gap-2">
      <span class="text-xs text-(--ui-text-muted)">候选数</span>
      <NInputNumber
        v-model:value="count"
        size="tiny"
        :min="countMin"
        :max="countMax"
        :show-button="false"
        :disabled="disabled || loading"
        class="w-16"
      />
      <NButton
        size="tiny"
        secondary
        :loading="loading"
        :disabled="disabled"
        @click="emit('generate')"
      >
        <template #icon><Icon icon="lucide:sparkles" /></template>
        {{ generateLabel }}
      </NButton>
    </div>

    <p
      v-if="emptyHint && !items.length && !loading"
      class="text-xs text-(--ui-text-muted)"
    >
      {{ emptyHint }}
    </p>

    <div
      v-if="items.length"
      class="grid gap-2"
    >
      <button
        v-for="(item, index) in items"
        :key="`candidate-${index}`"
        type="button"
        class="rounded-xl border p-3 text-left transition-colors"
        :class="
          selectedIndex === index ?
            'border-primary-500 bg-primary-500/10'
          : 'border-(--ui-border) bg-(--ui-bg-muted) hover:border-primary-300'
        "
        @click="selectItem(index)"
      >
        <div
          v-if="item.title || item.subtitle"
          class="flex flex-wrap items-center gap-2"
        >
          <span
            v-if="item.title"
            class="rounded-full bg-primary-500/10 px-2 py-0.5 text-xs font-medium text-primary-600"
          >
            {{ item.title }}
          </span>
          <span
            v-if="item.subtitle"
            class="text-xs text-(--ui-text-muted)"
          >
            {{ item.subtitle }}
          </span>
        </div>
        <p
          class="mt-2 whitespace-pre-wrap text-sm leading-6 text-(--ui-text-highlighted)"
        >
          {{ item.body }}
        </p>
        <div
          v-if="item.tags && item.tags.length"
          class="mt-2 flex flex-wrap gap-1.5 text-xs text-(--ui-text-muted)"
        >
          <span
            v-for="tag in item.tags"
            :key="`tag-${index}-${tag}`"
            class="rounded-full bg-(--ui-bg) px-2 py-0.5"
          >
            {{ tag }}
          </span>
        </div>
      </button>
    </div>
  </div>
</template>
