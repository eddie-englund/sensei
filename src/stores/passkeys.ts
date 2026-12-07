import { ref } from 'vue'
import { defineStore } from 'pinia'
import { supabase } from '@/utils/supabase'

export interface Passkey {
  id: string
  friendly_name?: string
  created_at: string
  last_used_at?: string
}

/** True when the browser can create and use passkeys. */
export function passkeysSupported() {
  return typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function'
}

export const usePasskeysStore = defineStore('passkeys', () => {
  const passkeys = ref<Passkey[]>([])
  const loading = ref(false)

  async function load() {
    loading.value = true
    const { data, error } = await supabase.auth.passkey.list()
    loading.value = false
    if (!error) passkeys.value = data

    return { error }
  }

  /** Starts the browser prompt and saves the new passkey for the signed-in user. */
  async function register() {
    const { data, error } = await supabase.auth.registerPasskey()
    if (!error) passkeys.value = [...passkeys.value, data]

    return { error }
  }

  async function remove(passkeyId: string) {
    const { error } = await supabase.auth.passkey.delete({ passkeyId })
    if (!error) passkeys.value = passkeys.value.filter((passkey) => passkey.id !== passkeyId)

    return { error }
  }

  return { passkeys, loading, load, register, remove }
})
