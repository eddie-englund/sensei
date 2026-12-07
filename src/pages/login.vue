<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import PlateMark from '@/components/PlateMark.vue'
import AppButton from '@/components/AppButton.vue'

const auth = useAuthStore()

const email = ref('')
const status = ref<'idle' | 'sending' | 'sent' | 'error'>('idle')
const errorMessage = ref('')

async function handleSubmit() {
  status.value = 'sending'
  errorMessage.value = ''

  const { error } = await auth.signInWithOtp(email.value)

  if (error) {
    status.value = 'error'
    errorMessage.value = error.message
    return
  }

  status.value = 'sent'
}
</script>

<template>
  <div class="relative flex min-h-dvh flex-col justify-end gap-12 overflow-hidden px-6 pt-16 pb-10">
    <div
      class="pointer-events-none absolute -top-40 left-1/2 h-112 w-md -translate-x-1/2 rounded-full bg-volt/20 blur-3xl"
      aria-hidden="true"
    />

    <div class="relative mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6">
      <PlateMark class="items-start!" />
      <div class="flex flex-col gap-3">
        <h1 class="display animate-rise text-8xl text-chalk">Sensei</h1>
        <p class="eyebrow animate-rise text-volt [animation-delay:80ms]">Mesocycle training log</p>
      </div>
    </div>

    <div class="relative mx-auto w-full max-w-sm animate-rise [animation-delay:160ms]">
      <form v-if="status !== 'sent'" class="flex flex-col gap-4" @submit.prevent="handleSubmit">
        <div class="flex flex-col gap-2">
          <label for="email" class="eyebrow text-mist">Email</label>
          <input
            id="email"
            v-model="email"
            type="email"
            required
            autocomplete="email"
            inputmode="email"
            placeholder="you@example.com"
            class="field w-full px-4 py-3.5"
          />
        </div>

        <AppButton type="submit" :disabled="status === 'sending'" class="w-full">
          {{ status === 'sending' ? 'Sending…' : 'Email me a sign-in link' }}
        </AppButton>

        <p v-if="status === 'error'" class="text-sm text-ember" role="alert">
          {{ errorMessage }}
        </p>
      </form>

      <div v-else class="card flex flex-col gap-2 border-volt/40 p-5">
        <p class="display text-3xl text-volt">Link sent</p>
        <p class="text-sm leading-relaxed text-mist">
          Check <span class="text-chalk">{{ email }}</span> for a link to sign in.
        </p>
      </div>
    </div>
  </div>
</template>
