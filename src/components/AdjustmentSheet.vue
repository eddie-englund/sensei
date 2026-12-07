<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'
import type { Adjustment } from '@/stores/feedback'
import {
  JOINT_PAIN_LABELS,
  PUMP_LABELS,
  REASON_TEXT,
  RECOVERY_LABELS,
  TREND_LABELS,
  WORKLOAD_LABELS,
} from '@/utils/progression/labels'

const props = defineProps<{ adjustment: Adjustment; exerciseName: string }>()

const emit = defineEmits<{ undo: []; modify: [sets: number] }>()

const open = defineModel<boolean>('open', { default: false })

const draftSets = ref(1)

watch(
  open,
  (isOpen) => {
    if (isOpen) draftSets.value = props.adjustment.newSets ?? 1
  },
  { immediate: true },
)

const previous = computed(() => props.adjustment.previousSets ?? 0)
const current = computed(() => props.adjustment.newSets ?? 0)
const changed = computed(() => draftSets.value !== current.value)

const facts = computed(() => {
  const snapshot = props.adjustment.feedbackSnapshot
  const list: { label: string; value: string }[] = []
  if (snapshot.recovery) list.push({ label: 'Recovery', value: RECOVERY_LABELS[snapshot.recovery] })
  if (snapshot.pump) list.push({ label: 'Pump', value: PUMP_LABELS[snapshot.pump] })
  if (snapshot.workload) list.push({ label: 'Workload', value: WORKLOAD_LABELS[snapshot.workload] })
  if (snapshot.jointPain)
    list.push({ label: 'Joint pain', value: JOINT_PAIN_LABELS[snapshot.jointPain] })
  list.push({ label: 'Performance', value: TREND_LABELS[snapshot.trend] })
  return list
})

function close() {
  open.value = false
}

function undo() {
  emit('undo')
  close()
}

function save() {
  emit('modify', draftSets.value)
  close()
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="exerciseName" @close="close" />

    <div class="flex flex-col gap-1">
      <span class="eyebrow text-mist">
        {{ adjustment.status === 'modified' ? 'Your change' : 'Automatic adjustment' }}
      </span>
      <p class="display flex items-baseline gap-3 text-5xl tabular-nums text-chalk">
        <span class="text-mist">{{ previous }}</span>
        <span class="text-2xl text-mist" aria-hidden="true">→</span>
        <span class="text-volt">{{ current }}</span>
        <span class="font-sans text-base font-normal normal-case text-mist">sets</span>
      </p>
      <p class="text-sm text-chalk/80">{{ REASON_TEXT[adjustment.reasonCode] }}</p>
    </div>

    <dl class="grid grid-cols-2 gap-2">
      <div
        v-for="fact in facts"
        :key="fact.label"
        class="flex flex-col rounded-xl border border-line px-3 py-2"
      >
        <dt class="eyebrow text-mist">{{ fact.label }}</dt>
        <dd class="text-sm font-medium text-chalk">{{ fact.value }}</dd>
      </div>
    </dl>

    <div
      class="flex items-center justify-between rounded-xl border border-line bg-surface-raised px-2 py-1"
    >
      <AppButton
        variant="icon"
        aria-label="One set less"
        :disabled="draftSets <= 1"
        @click="draftSets--"
      >
        <span class="display text-2xl" aria-hidden="true">−</span>
      </AppButton>
      <span class="flex items-baseline gap-2" aria-live="polite">
        <span class="display text-3xl tabular-nums text-chalk">{{ draftSets }}</span>
        <span class="text-sm text-mist">sets from week {{ adjustment.targetWeekNumber }}</span>
      </span>
      <AppButton variant="icon" aria-label="One set more" @click="draftSets++">
        <span class="display text-2xl" aria-hidden="true">+</span>
      </AppButton>
    </div>

    <AppButton v-if="changed" @click="save">Save {{ draftSets }} sets</AppButton>
    <AppButton v-else @click="close">Keep</AppButton>
    <AppButton variant="secondary" @click="undo">
      Undo: back to {{ previous }} {{ previous === 1 ? 'set' : 'sets' }}
    </AppButton>
  </AppBottomSheet>
</template>
