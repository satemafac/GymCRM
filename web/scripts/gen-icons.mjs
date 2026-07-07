// Generate PWA icons from the brand logo. Crops the brain mark (drops the wordmark
// so it stays crisp at small sizes) and composites it centered on black.
//   node scripts/gen-icons.mjs
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../public/brand/untapped-logo.png', import.meta.url))
mkdirSync(new URL('../public/icons/', import.meta.url), { recursive: true })

// The logo is 500x500 on black; the brain mark occupies roughly this region.
const brain = await sharp(SRC).extract({ left: 85, top: 15, width: 330, height: 335 }).png().toBuffer()

// name -> [canvas size, inner mark size] (smaller inner = more padding / maskable safe zone)
const targets = {
  'icon-192.png': [192, 168],
  'icon-512.png': [512, 452],
  'maskable-512.png': [512, 360],
  'apple-touch-icon.png': [180, 158],
}

for (const [name, [size, inner]] of Object.entries(targets)) {
  const mark = await sharp(brain)
    .resize(inner, inner, { fit: 'contain', background: '#000000' })
    .toBuffer()
  await sharp({
    create: { width: size, height: size, channels: 4, background: '#0D0D0D' },
  })
    .composite([{ input: mark, gravity: 'center' }])
    .png()
    .toFile(new URL(`../public/icons/${name}`, import.meta.url).pathname)
  console.log(`✓ public/icons/${name}`)
}
