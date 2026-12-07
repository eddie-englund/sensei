<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { passkeysSupported } from '@/stores/passkeys'
import PlateMark from '@/components/PlateMark.vue'
import AppButton from '@/components/AppButton.vue'
import TurnstileWidget from '@/components/TurnstileWidget.vue'

const auth = useAuthStore()
const router = useRouter()

// Supabase Auth verifies the token on the server. Without a site key (for
// example in a fork), the form works as before and sends no token.
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY
const turnstile = useTemplateRef('turnstile')
const captchaToken = ref('')
const captchaFailed = ref(false)

const email = ref('')
const code = ref('')
const codeInput = useTemplateRef('codeInput')
const status = ref<'idle' | 'sending' | 'sent' | 'verifying' | 'passkey'>('idle')
const errorMessage = ref('')

const showPasskey = passkeysSupported()
const awaitingCode = computed(() => status.value === 'sent' || status.value === 'verifying')
const captchaReady = computed(() => !turnstileSiteKey || captchaToken.value !== '')
const canSubmit = computed(() => status.value === 'idle' && captchaReady.value)
// The project setting gives the code length. Supabase permits 6 to 10 digits.
const canVerify = computed(() => status.value === 'sent' && /^\d{6,10}$/.test(code.value))

async function handleSubmit() {
  if (!canSubmit.value) return

  status.value = 'sending'
  errorMessage.value = ''
  captchaFailed.value = false

  const { error } = await auth.signInWithOtp(email.value, captchaToken.value || undefined)

  // A token works one time only. Get a new one before the next attempt.
  turnstile.value?.reset()

  if (error) {
    status.value = 'idle'
    errorMessage.value = error.message
    return
  }

  status.value = 'sent'
  await nextTick()
  codeInput.value?.focus()
}

async function handleVerify() {
  if (!canVerify.value) return

  status.value = 'verifying'
  errorMessage.value = ''

  const { error } = await auth.verifyEmailCode(email.value, code.value)

  if (error) {
    status.value = 'sent'
    errorMessage.value = 'That code is incorrect or too old. Try again or get a new code.'
    return
  }

  router.replace({ name: '/' })
}

async function handlePasskey() {
  if (!canSubmit.value) return

  status.value = 'passkey'
  errorMessage.value = ''
  captchaFailed.value = false

  const { error } = await auth.signInWithPasskey(captchaToken.value || undefined)
  turnstile.value?.reset()

  if (error) {
    status.value = 'idle'
    // The browser gives an error when the user closes the prompt or has no passkey for this site.
    errorMessage.value =
      'name' in error && error.name === 'AuthApiError'
        ? error.message
        : 'The passkey sign-in did not complete. Try again or use an email code.'
    return
  }

  router.replace({ name: '/' })
}

function startAgain() {
  status.value = 'idle'
  code.value = ''
  errorMessage.value = ''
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
      <form v-if="!awaitingCode" class="flex flex-col gap-4" @submit.prevent="handleSubmit">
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

        <TurnstileWidget
          v-if="turnstileSiteKey"
          ref="turnstile"
          v-model="captchaToken"
          :site-key="turnstileSiteKey"
          action="login"
          @error="captchaFailed = true"
        />

        <AppButton type="submit" :disabled="!canSubmit" class="w-full">
          {{ status === 'sending' ? 'Sending…' : 'Email me a sign-in code' }}
        </AppButton>

        <template v-if="showPasskey">
          <div class="flex items-center gap-3" aria-hidden="true">
            <span class="h-px flex-1 bg-line" />
            <span class="eyebrow text-mist">or</span>
            <span class="h-px flex-1 bg-line" />
          </div>

          <AppButton
            variant="secondary"
            :disabled="!canSubmit"
            class="w-full"
            @click="handlePasskey"
          >
            {{ status === 'passkey' ? 'Waiting for passkey…' : 'Sign in with a passkey' }}
          </AppButton>
        </template>

        <p v-if="errorMessage" class="text-sm text-ember" role="alert">
          {{ errorMessage }}
        </p>
        <p v-else-if="captchaFailed && !captchaToken" class="text-sm text-ember" role="alert">
          The security check did not load. Reload the page and try again.
        </p>
      </form>

      <form v-else class="flex flex-col gap-4" @submit.prevent="handleVerify">
        <div class="card flex flex-col gap-2 border-volt/40 p-5">
          <p class="display text-3xl text-volt">Code sent</p>
          <p class="text-sm leading-relaxed text-mist">
            Check <span class="text-chalk">{{ email }}</span> for the code and type it here. The
            link in the email also works, but it can open in a different browser.
          </p>
        </div>

        <div class="flex flex-col gap-2">
          <label for="code" class="eyebrow text-mist">Sign-in code</label>
          <input
            id="code"
            ref="codeInput"
            v-model.trim="code"
            type="text"
            required
            autocomplete="one-time-code"
            inputmode="numeric"
            pattern="[0-9]*"
            maxlength="10"
            placeholder="••••••"
            class="field w-full px-4 py-3.5 text-center font-mono text-2xl tracking-[0.4em] tabular-nums"
          />
        </div>

        <AppButton type="submit" :disabled="!canVerify" class="w-full">
          {{ status === 'verifying' ? 'Signing in…' : 'Sign in' }}
        </AppButton>

        <p v-if="errorMessage" class="text-sm text-ember" role="alert">
          {{ errorMessage }}
        </p>

        <AppButton variant="ghost" class="self-center" @click="startAgain">
          Use a different email or get a new code
        </AppButton>
      </form>
    </div>
  </div>
</template>
