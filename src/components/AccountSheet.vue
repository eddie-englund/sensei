<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import PasskeyList from '@/components/PasskeyList.vue'
import RepRangeSheet from '@/components/RepRangeSheet.vue'
import { useRepGuidelinesStore } from '@/stores/repGuidelines'
import { DEFAULT_REP_RANGE, formatRepRange, type RepRange } from '@/utils/repGuidelines'
import { passkeysSupported } from '@/stores/passkeys'

const open = defineModel<boolean>('open', { default: false })
const auth = useAuthStore()
const router = useRouter()
const showPasskeys = passkeysSupported()
const repGuidelines = useRepGuidelinesStore()
const repRangeOpen = ref(false)
const repRangeError = ref('')

watch(open, (isOpen) => {
  if (!isOpen) return
  repGuidelines.fetchGlobal()
})

function close() {
  open.value = false
}

function goToExercises() {
  close()
  router.push({ name: '/exercises' })
}

function openRepRange() {
  repRangeError.value = ''
  close()
  repRangeOpen.value = true
}

async function saveRepRange(range: RepRange) {
  const { error } = await repGuidelines.saveGlobal(range)
  if (!error) return
  // The rep range sheet is closed at this time: show the error in this sheet.
  repRangeError.value = 'Could not save the rep guidelines. Try again.'
  open.value = true
}

function signOut() {
  close()
  auth.signOut()
}
</script>

<template>
  <AppBottomSheet v-model:open="open">
    <AppSheetHeader title="Account" @close="close" />

    <div class="flex flex-col gap-1 rounded-xl border border-line bg-surface-raised px-4 py-3">
      <p class="eyebrow text-mist">Signed in as</p>
      <p class="truncate text-base text-chalk">{{ auth.user?.email }}</p>
    </div>

    <AppSheetAction @click="goToExercises">
      Exercises
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-4 w-4 shrink-0 text-mist"
        aria-hidden="true"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </AppSheetAction>
    <AppSheetAction @click="openRepRange">
      Rep guidelines
      <span class="display shrink-0 text-xl tabular-nums text-mist">
        {{ formatRepRange(repGuidelines.globalRange) }}
      </span>
    </AppSheetAction>
    <p v-if="repRangeError" class="text-sm text-ember" role="alert">{{ repRangeError }}</p>
    <PasskeyList v-if="open && showPasskeys" />

    <AppSheetAction tone="danger" @click="signOut">Sign out</AppSheetAction>
  </AppBottomSheet>

  <RepRangeSheet
    v-model:open="repRangeOpen"
    title="Rep guidelines"
    eyebrow="All exercises"
    description="The app tells you when a set is out of this range. An exercise can have its own range: set it from the exercise options in a workout."
    :initial-range="repGuidelines.globalRange"
    :reset-label="`Reset to ${formatRepRange(DEFAULT_REP_RANGE)}`"
    @save="saveRepRange"
    @reset="saveRepRange({ ...DEFAULT_REP_RANGE })"
  />
</template>
