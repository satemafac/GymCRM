// Rasterize the placeholder brand SVG into PWA icons. Re-run after swapping brand-icon.svg.
//   node scripts/gen-icons.mjs
import sharp from 'sharp'
import { readFileSync, mkdirSync } from 'node:fs'

const svg = readFileSync(new URL('./brand-icon.svg', import.meta.url))
mkdirSync(new URL('../public/icons/', import.meta.url), { recursive: true })

const targets = {
  'icon-192.png': 192,
  'icon-512.png': 512,
  'maskable-512.png': 512,
  'apple-touch-icon.png': 180,
}

for (const [name, size] of Object.entries(targets)) {
  await sharp(svg)
    .resize(size, size)
    .png()
    .toFile(new URL(`../public/icons/${name}`, import.meta.url).pathname)
  console.log(`✓ public/icons/${name}`)
}
