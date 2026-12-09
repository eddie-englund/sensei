<script setup lang="ts">
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import type { SetMarker } from '@/stores/workouts'

const props = defineProps<{
  setNumber: number
  isSkipped: boolean
  isLogged: boolean
  isTrailingSet: boolean
  marker: SetMarker | null
  /** The RIR of the set: the recorded value, or the value the set gets when it is logged. */
  rir?: number | null
  targetRir?: number | null
}>()

const RIR_CHOICES = [0, 1, 2, 3, 4, 5, 6]

const emit = defineEmits<{
  skip: []
  unskip: []
  remove: []
  'set-marker': [SetMarker | null]
  'set-rir': [number]
}>()

const open = defineModel<boolean>('open', { default: false })

function close() {
  open.value = false
}

function chooseSkip() {
  close()
  emit('skip')
}

function chooseUnskip() {
  close()
  emit('unskip')
}

function chooseRemove() {
  close()
  emit('remove')
}

function chooseRir(value: number) {
  close()
  emit('set-rir', value)
}

function chooseMarker(marker: SetMarker) {
  close()
  emit('set-marker', marker)
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader :title="`Set ${setNumber}`" @close="close" />

    <section
      v-if="!props.isSkipped"
      aria-labelledby="set-rir-title"
      class="flex flex-col gap-3 rounded-xl border border-line bg-surface-raised p-4"
    >
      <div class="flex items-baseline justify-between gap-3">
        <h3 id="set-rir-title" class="eyebrow text-chalk">Reps in reserve</h3>
        <span v-if="props.targetRir != null" class="text-xs text-mist">
          Target {{ props.targetRir }}
        </span>
      </div>
      <div class="grid grid-cols-7 gap-1.5">
        <button
          v-for="value in RIR_CHOICES"
          :key="value"
          type="button"
          :aria-label="`RIR ${value}`"
          :aria-pressed="props.rir === value"
          class="relative flex h-11 items-center justify-center rounded-lg border font-display text-xl font-extrabold tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-volt/50"
          :class="
            props.rir === value
              ? 'border-volt bg-volt text-ink'
              : 'border-line bg-surface text-chalk hover:border-volt/50 hover:text-volt'
          "
          @click="chooseRir(value)"
        >
          {{ value }}
          <span
            v-if="props.targetRir === value && props.rir !== value"
            class="absolute bottom-1 h-1 w-1 rounded-full bg-volt"
            aria-hidden="true"
          />
        </button>
      </div>
      <p class="text-xs leading-relaxed text-mist">
        <template v-if="props.isLogged">
          How many more reps you could do. Tap a number to correct this set.
        </template>
        <template v-else-if="props.targetRir != null">
          How many more reps you could do. The set is logged at the target unless you change it.
        </template>
        <template v-else>How many more reps you could do. Not recorded unless you set it.</template>
      </p>
    </section>

    <AppSheetAction v-if="!props.isLogged && !props.isSkipped" @click="chooseSkip">
      Skip set
    </AppSheetAction>

    <AppSheetAction v-if="props.isSkipped" @click="chooseUnskip"> Unskip set </AppSheetAction>

    <AppSheetAction
      v-if="props.isTrailingSet && !props.isLogged"
      tone="danger"
      @click="chooseRemove"
    >
      Remove set
    </AppSheetAction>

    <AppSheetAction @click="chooseMarker('myo_rep')">
      Myo-rep
      <svg
        v-if="props.marker === 'myo_rep'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-5 w-5 text-volt"
      >
        <path d="M5 13l4 4L19 7" />
      </svg>
    </AppSheetAction>

    <AppSheetAction @click="chooseMarker('myo_rep_match')">
      Myo-rep match
      <svg
        v-if="props.marker === 'myo_rep_match'"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-5 w-5 text-volt"
      >
        <path d="M5 13l4 4L19 7" />
      </svg>
    </AppSheetAction>
  </AppBottomSheet>
</template>
