<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMesocyclesStore, type CoachUpdate } from '@/stores/mesocycles'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import AppButton from '@/components/AppButton.vue'
import PlanChangeList from '@/components/PlanChangeList.vue'

/** Opens by itself when a coach changed the mesocycle. Shows each change one time. */
const props = defineProps<{ mesocycleId: string | null }>()

const mesocycles = useMesocyclesStore()

const updates = ref<CoachUpdate[]>([])
const changes = computed(() => updates.value.flatMap((update) => update.changes))

const open = computed({
  get: () => updates.value.length > 0,
  set: (isOpen) => {
    if (!isOpen) close()
  },
})

function close() {
  if (updates.value.length === 0) return
  const ids = updates.value.map((update) => update.id)
  updates.value = []
  void mesocycles.markCoachUpdatesSeen(ids)
}

watch(
  () => props.mesocycleId,
  async (mesocycleId) => {
    updates.value = []
    if (!mesocycleId) return
    const found = await mesocycles.fetchCoachUpdates(mesocycleId)
    // The user can open a different mesocycle before the answer comes.
    if (props.mesocycleId === mesocycleId) updates.value = found
  },
  { immediate: true },
)
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader eyebrow="From your coach" title="Your plan changed" @close="close" />

    <PlanChangeList :changes="changes" class="min-h-0 overflow-y-auto" />

    <p class="text-sm leading-relaxed text-mist">
      Completed workouts and the sets you logged did not change.
    </p>

    <AppButton @click="close">Got it</AppButton>
  </AppBottomSheet>
</template>
