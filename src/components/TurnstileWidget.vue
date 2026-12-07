<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { useScriptTag } from '@vueuse/core'

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      action?: string
      theme?: 'light' | 'dark' | 'auto'
      size?: 'normal' | 'flexible' | 'compact'
      callback?: (token: string) => void
      'expired-callback'?: () => void
      'timeout-callback'?: () => void
      'error-callback'?: (code?: string) => boolean | void
    },
  ) => string | undefined
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

const props = defineProps<{
  siteKey: string
  action: string
}>()

const emit = defineEmits<{
  error: []
}>()

// Empty string means "no usable token". Tokens are single-use: the parent must
// call reset() after each request that consumed one.
const token = defineModel<string>({ default: '' })

const container = useTemplateRef<HTMLDivElement>('container')
let widgetId: string | undefined
let unmounted = false

const { load } = useScriptTag(SCRIPT_URL, undefined, { manual: true })

function clearToken() {
  token.value = ''
}

onMounted(async () => {
  try {
    await load()
  } catch {
    emit('error')
    return
  }
  if (unmounted || !container.value || !window.turnstile) {
    if (!unmounted) emit('error')
    return
  }

  widgetId = window.turnstile.render(container.value, {
    sitekey: props.siteKey,
    action: props.action,
    theme: 'dark',
    size: 'flexible',
    callback: (value) => {
      token.value = value
    },
    'expired-callback': clearToken,
    'timeout-callback': clearToken,
    'error-callback': () => {
      clearToken()
      emit('error')
    },
  })
})

onBeforeUnmount(() => {
  unmounted = true
  if (widgetId !== undefined) window.turnstile?.remove(widgetId)
  widgetId = undefined
})

function reset() {
  clearToken()
  if (widgetId !== undefined) window.turnstile?.reset(widgetId)
}

defineExpose({ reset })
</script>

<template>
  <div ref="container" class="min-h-[65px] w-full" />
</template>
