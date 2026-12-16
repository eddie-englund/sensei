<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { usePasskeysStore, type Passkey } from '@/stores/passkeys'
import AppButton from '@/components/AppButton.vue'
import AppConfirmDialog from '@/components/AppConfirmDialog.vue'
import AppSheetAction from '@/components/AppSheetAction.vue'
import AppSkeleton from '@/components/AppSkeleton.vue'

const store = usePasskeysStore()
const { passkeys, loading } = storeToRefs(store)

const adding = ref(false)
const errorMessage = ref('')
const pendingRemoval = ref<Passkey | null>(null)

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

function describe(passkey: Passkey) {
  const added = `Added ${dateFormat.format(new Date(passkey.created_at))}`
  if (!passkey.last_used_at) return added
  return `${added} · Used ${dateFormat.format(new Date(passkey.last_used_at))}`
}

onMounted(async () => {
  const { error } = await store.load()
  if (error) errorMessage.value = 'The passkeys did not load.'
})

async function add() {
  adding.value = true
  errorMessage.value = ''
  const { error } = await store.register()
  adding.value = false

  if (error) {
    // The browser gives an error when the user closes the prompt.
    errorMessage.value =
      error.name === 'AuthApiError'
        ? error.message
        : 'The passkey was not added. Try again when you are ready.'
  }
}

async function confirmRemoval() {
  const passkey = pendingRemoval.value
  pendingRemoval.value = null
  if (!passkey) return

  errorMessage.value = ''
  const { error } = await store.remove(passkey.id)
  if (error) errorMessage.value = 'The passkey was not removed. Try again.'
}
</script>

<template>
  <section class="flex flex-col gap-2" aria-labelledby="passkeys-heading">
    <p id="passkeys-heading" class="eyebrow text-mist">Passkeys</p>

    <ul v-if="passkeys.length" class="flex flex-col gap-2">
      <li
        v-for="passkey in passkeys"
        :key="passkey.id"
        class="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised py-2 pr-1 pl-4"
      >
        <div class="flex min-w-0 flex-col">
          <span class="truncate text-base text-chalk">{{
            passkey.friendly_name || 'Passkey'
          }}</span>
          <span class="truncate text-xs text-mist">{{ describe(passkey) }}</span>
        </div>
        <AppButton
          variant="icon"
          :aria-label="`Remove ${passkey.friendly_name || 'passkey'}`"
          class="hover:text-ember!"
          @click="pendingRemoval = passkey"
        >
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
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
          </svg>
        </AppButton>
      </li>
    </ul>
    <AppSkeleton
      v-else-if="loading"
      label="Loading your passkeys"
      class="flex h-[62px] flex-col justify-center gap-2 rounded-xl border border-line bg-surface-raised px-4 [--bone-color:var(--color-line)]"
    >
      <div class="bone h-4 w-32 rounded-sm" />
      <div class="bone h-3 w-44 rounded-sm" />
    </AppSkeleton>
    <p v-else class="text-sm leading-relaxed text-mist">
      Sign in with your face, fingerprint or screen lock. No email is necessary.
    </p>

    <AppSheetAction :disabled="adding" @click="add">
      {{ adding ? 'Waiting for passkey…' : 'Add a passkey' }}
      <span class="text-volt" aria-hidden="true">+</span>
    </AppSheetAction>

    <p v-if="errorMessage" class="text-sm text-ember" role="alert">{{ errorMessage }}</p>

    <AppConfirmDialog
      :open="pendingRemoval !== null"
      title="Remove passkey?"
      message="You cannot sign in with this passkey after you remove it."
      confirm-label="Remove"
      danger
      @confirm="confirmRemoval"
      @cancel="pendingRemoval = null"
    />
  </section>
</template>
