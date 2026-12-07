<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import PasskeyList from '@/components/PasskeyList.vue'
import { passkeysSupported } from '@/stores/passkeys'

const open = defineModel<boolean>('open', { default: false })
const auth = useAuthStore()
const router = useRouter()
const showPasskeys = passkeysSupported()

function close() {
  open.value = false
}

function goToExercises() {
  close()
  router.push({ name: '/exercises' })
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
    <PasskeyList v-if="open && showPasskeys" />

    <AppSheetAction tone="danger" @click="signOut">Sign out</AppSheetAction>
  </AppBottomSheet>
</template>
