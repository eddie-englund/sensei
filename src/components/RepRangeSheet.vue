<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppButton from '@/components/AppButton.vue'
import { REP_LIMITS, isValidRepRange, type RepRange } from '@/utils/repGuidelines'

const props = withDefaults(
  defineProps<{
    title: string
    eyebrow?: string
    description?: string
    initialRange: RepRange
    /** Shows a second action that emits `reset`, for example "Use the global range". */
    resetLabel?: string
  }>(),
  { eyebrow: '', description: '', resetLabel: '' },
)

const emit = defineEmits<{ save: [RepRange]; reset: [] }>()
const open = defineModel<boolean>('open', { default: false })

// Empty while the user clears a field to type a new number.
const min = ref<number | ''>(props.initialRange.min)
const max = ref<number | ''>(props.initialRange.max)

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    min.value = props.initialRange.min
    max.value = props.initialRange.max
  },
  { immediate: true },
)

const draft = computed<RepRange | null>(() => {
  if (min.value === '' || max.value === '') return null
  const range = { min: Number(min.value), max: Number(max.value) }
  return isValidRepRange(range) ? range : null
})

const errorMessage = computed(() => {
  if (draft.value) return ''
  if (min.value === '' || max.value === '') return 'Enter the two numbers.'
  if (Number(max.value) < Number(min.value)) return 'The maximum must not be below the minimum.'
  return `Use whole numbers from ${REP_LIMITS.min} to ${REP_LIMITS.max}.`
})

// The rail shows 0 to 30 reps, or more when the range goes higher.
const railScale = computed(() => Math.max(30, (draft.value?.max ?? 0) + 5))
const railStyle = computed(() => {
  if (!draft.value) return { left: '0%', width: '0%' }
  const left = ((draft.value.min - 1) / railScale.value) * 100
  const right = (draft.value.max / railScale.value) * 100
  return { left: `${left}%`, width: `${right - left}%` }
})

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value))
}

function step(field: 'min' | 'max', delta: number) {
  const target = field === 'min' ? min : max
  const fallback = field === 'min' ? props.initialRange.min : props.initialRange.max
  const current = target.value === '' ? fallback : Number(target.value)
  const next = clamp(Math.round(current) + delta, REP_LIMITS.min, REP_LIMITS.max)
  target.value = next
  // The two ends push each other: the range is always in the correct order.
  if (field === 'min' && max.value !== '' && Number(max.value) < next) max.value = next
  if (field === 'max' && min.value !== '' && Number(min.value) > next) min.value = next
}

function close() {
  open.value = false
}

function save() {
  if (!draft.value) return
  emit('save', draft.value)
  close()
}

function reset() {
  emit('reset')
  close()
}

const fields = [
  { key: 'min', label: 'Minimum', hint: 'Fewer reps: decrease the weight.', model: min },
  { key: 'max', label: 'Maximum', hint: 'More reps: increase the weight.', model: max },
] as const
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="title" :eyebrow="eyebrow" @close="close" />

    <p v-if="description" class="text-sm leading-relaxed text-mist">{{ description }}</p>

    <div class="flex flex-col gap-2" aria-hidden="true">
      <div class="relative h-2.5 overflow-hidden rounded-full bg-surface-raised">
        <span
          class="absolute inset-y-0 rounded-full bg-volt transition-[left,width] duration-200 ease-out"
          :style="railStyle"
        />
      </div>
      <div class="eyebrow flex justify-between text-mist">
        <span>Too heavy</span>
        <span class="text-volt">In range</span>
        <span>Too light</span>
      </div>
    </div>

    <div
      v-for="field in fields"
      :key="field.key"
      class="flex items-center gap-3 rounded-xl border border-line bg-surface-raised p-3 pl-4"
    >
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <label :for="`rep-range-${field.key}`" class="eyebrow text-chalk">{{ field.label }}</label>
        <span class="text-xs leading-snug text-mist">{{ field.hint }}</span>
      </div>
      <button
        type="button"
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-xl text-chalk outline-none transition-colors hover:border-volt/50 hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-40"
        :aria-label="`Decrease ${field.label.toLowerCase()}`"
        :disabled="field.model.value !== '' && Number(field.model.value) <= REP_LIMITS.min"
        @click="step(field.key, -1)"
      >
        −
      </button>
      <input
        :id="`rep-range-${field.key}`"
        v-model.number="field.model.value"
        type="number"
        inputmode="numeric"
        :min="REP_LIMITS.min"
        :max="REP_LIMITS.max"
        class="w-12 [appearance:textfield] bg-transparent text-center font-display text-3xl font-extrabold tabular-nums text-chalk outline-none focus-visible:text-volt [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-xl text-chalk outline-none transition-colors hover:border-volt/50 hover:text-volt focus-visible:ring-2 focus-visible:ring-volt/50 disabled:cursor-not-allowed disabled:opacity-40"
        :aria-label="`Increase ${field.label.toLowerCase()}`"
        :disabled="field.model.value !== '' && Number(field.model.value) >= REP_LIMITS.max"
        @click="step(field.key, 1)"
      >
        +
      </button>
    </div>

    <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>
    <p v-else class="text-xs leading-relaxed text-mist">
      Myo-rep sets have no maximum. The minimum applies to all sets.
    </p>

    <AppButton :disabled="!draft" @click="save">Save</AppButton>
    <AppSheetAction v-if="resetLabel" @click="reset">{{ resetLabel }}</AppSheetAction>
  </AppBottomSheet>
</template>
