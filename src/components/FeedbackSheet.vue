<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppButton from '@/components/AppButton.vue'
import { muscleGroupLabel } from '@/utils/progression/labels'
import {
  STEP_LABELS,
  STEP_OPTIONS,
  stepQuestion,
  type FeedbackStep,
  type FeedbackSummaryItem,
} from '@/utils/progression/questions'

const props = withDefaults(
  defineProps<{
    steps: FeedbackStep[]
    /** Shown after the last step, when the page has a result. */
    summary?: FeedbackSummaryItem[] | null
    evaluating?: boolean
  }>(),
  { summary: null, evaluating: false },
)

const emit = defineEmits<{
  answer: [step: FeedbackStep, value: string]
  done: []
}>()

const open = defineModel<boolean>('open', { default: false })

const index = ref(0)

watch(open, (isOpen) => {
  if (isOpen) index.value = 0
})

const step = computed(() => props.steps[index.value] ?? null)
const options = computed(() => (step.value ? STEP_OPTIONS[step.value.kind] : []))
const showResult = computed(
  () => step.value === null && (props.evaluating || props.summary !== null),
)
const resultGroup = computed(() => {
  const last = props.steps[props.steps.length - 1]
  return last ? muscleGroupLabel(last.muscleGroup) : ''
})

function advance() {
  index.value++
  if (index.value >= props.steps.length) emit('done')
}

function choose(value: string) {
  if (!step.value) return
  emit('answer', step.value, value)
  advance()
}

function close() {
  open.value = false
}

const toneClasses: Record<FeedbackSummaryItem['tone'], string> = {
  up: 'bg-volt text-ink',
  down: 'border border-chalk/40 text-chalk',
  neutral: 'border border-line text-mist',
  caution: 'border border-ember/60 text-ember',
}

const toneGlyph: Record<FeedbackSummaryItem['tone'], string> = {
  up: '+',
  down: '−',
  neutral: '=',
  caution: '!',
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <span class="eyebrow text-volt">
          <template v-if="step">
            {{ muscleGroupLabel(step.muscleGroup) }} · {{ STEP_LABELS[step.kind] }}
          </template>
          <template v-else>{{ resultGroup }} · Next week</template>
        </span>
        <h2 class="display text-3xl text-chalk">
          <template v-if="step">{{ stepQuestion(step) }}</template>
          <template v-else-if="evaluating">Updating your plan</template>
          <template v-else>Your plan</template>
        </h2>
      </div>
      <AppButton variant="icon" aria-label="Close" class="-mt-1 -mr-2" @click="close">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="h-5 w-5"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </AppButton>
    </div>

    <template v-if="step">
      <div
        class="flex gap-1"
        role="progressbar"
        :aria-valuenow="index + 1"
        :aria-valuemax="steps.length"
        aria-label="Question"
      >
        <span
          v-for="(_, dotIndex) in steps"
          :key="dotIndex"
          class="h-1 flex-1 rounded-full transition-colors"
          :class="dotIndex <= index ? 'bg-volt' : 'bg-line'"
        />
      </div>

      <div :key="`${index}-${step.kind}`" class="flex animate-fade-in flex-col gap-2">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          class="group flex min-h-16 items-center gap-4 rounded-xl border px-4 py-3 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-volt/50 active:scale-[0.99]"
          :class="
            step.current === option.value
              ? 'border-volt bg-volt/10'
              : option.caution
                ? 'border-line bg-surface-raised hover:border-ember/60'
                : 'border-line bg-surface-raised hover:border-volt/60'
          "
          @click="choose(option.value)"
        >
          <span class="flex h-7 shrink-0 items-end gap-0.5" aria-hidden="true">
            <span
              v-for="bar in options.length"
              :key="bar"
              class="w-1.5 rounded-sm transition-colors"
              :style="{ height: `${30 + (70 * bar) / options.length}%` }"
              :class="bar <= option.level ? (option.caution ? 'bg-ember' : 'bg-volt') : 'bg-line'"
            />
          </span>
          <span class="flex min-w-0 flex-col">
            <span
              class="text-base font-semibold"
              :class="option.caution ? 'text-chalk group-hover:text-ember' : 'text-chalk'"
            >
              {{ option.label }}
            </span>
            <span class="text-sm text-mist">{{ option.hint }}</span>
          </span>
        </button>
      </div>

      <AppButton variant="ghost" class="-mb-1 self-end" @click="advance">Skip</AppButton>
    </template>

    <template v-else-if="showResult">
      <div v-if="evaluating" class="flex items-center gap-3 py-4 text-sm text-mist">
        <span class="h-2 w-2 animate-pulse rounded-full bg-volt" aria-hidden="true" />
        Checking your feedback and performance…
      </div>

      <ul v-else class="flex flex-col gap-3">
        <li
          v-for="(item, itemIndex) in summary"
          :key="itemIndex"
          class="flex animate-rise gap-3"
          :style="{ animationDelay: `${itemIndex * 60}ms` }"
        >
          <span
            class="display flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl"
            :class="toneClasses[item.tone]"
            aria-hidden="true"
          >
            {{ toneGlyph[item.tone] }}
          </span>
          <span class="flex min-w-0 flex-col">
            <span class="text-base font-semibold text-chalk">{{ item.title }}</span>
            <span class="text-sm text-mist">{{ item.detail }}</span>
          </span>
        </li>
      </ul>

      <AppButton :disabled="evaluating" @click="close">Done</AppButton>
    </template>
  </AppBottomSheet>
</template>
