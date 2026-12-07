import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const output = execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf-8' })
const status = JSON.parse(output)

// Cloudflare's public test site key. It passes on all hostnames, so local dev does not need
// the production widget. The local stack has no captcha check and ignores the token.
const turnstileTestSiteKey = '1x00000000000000000000AA'

const contents = `VITE_SUPABASE_URL=${status.API_URL}\nVITE_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}\nVITE_TURNSTILE_SITE_KEY=${turnstileTestSiteKey}\n`
writeFileSync('.env.local', contents)

console.log('Wrote .env.local from local Supabase status:')
console.log(contents)
