<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import AppBottomSheet from '@/components/AppBottomSheet.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppSheetHeader from '@/components/AppSheetHeader.vue'
import PasskeyList from '@/components/PasskeyList.vue'
import { passkeysSupported } from '@/stores/passkeys'

const open = defineModel<boolean>('open', { default: false })
const auth = useAuthStore()
const showPasskeys = passkeysSupported()

function close() {
  open.value = false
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

    <PasskeyList v-if="open && showPasskeys" />

    <AppSheetAction tone="danger" @click="signOut">Sign out</AppSheetAction>
  </AppBottomSheet>
</template>
