// Renders the link-preview image and the home-screen icon into public/.
// Run with `pnpm og:render` after a change to og-image.html or to the icon.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const file = (path) => fileURLToPath(new URL(path, import.meta.url))

const browser = await chromium.launch()

const card = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await card.goto(new URL('./og-image.html', import.meta.url).href)
await card.evaluate(() => document.fonts.ready)
await card.screenshot({ path: file('../../public/og-image.png') })

// iOS adds its own corner radius and does not support transparency, so the
// icon fills the full square.
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } })
const svg = readFileSync(file('../../public/favicon.svg'), 'utf8').replace('rx="20"', 'rx="0"')
await icon.setContent(`<style>body{margin:0}svg{display:block;width:180px;height:180px}</style>${svg}`)
await icon.screenshot({ path: file('../../public/apple-touch-icon.png') })

await browser.close()
