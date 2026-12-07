import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = createClient(supabaseUrl, supabaseKey, {
  // Supabase marks the passkey API as experimental. The client refuses the calls without this flag.
  auth: { experimental: { passkey: true } },
})
