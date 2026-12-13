#!/usr/bin/env node
/**
 * Erzeugt build/icon.ico (Mehrgrößen-Icon) ohne externe Abhängigkeiten.
 * Motiv: abgerundetes Quadrat mit Farbverlauf + weißem Play-Symbol.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'build')
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const SS = 4 // Supersampling

const lerp = (a, b, t) => a + (b - a) * t
const clamp01 = (v) => Math.min(1, Math.max(0, v))

function insideRoundedRect (x, y, size, radius) {
  const half = size / 2
  const qx = Math.abs(x - half) - (half - radius)
  const qy = Math.abs(y - half) - (half - radius)
  const ox = Math.max(qx, 0)
  const oy = Math.max(qy, 0)
  return Math.hypot(ox, oy) <= radius
}

function insideTriangle (x, y, ax, ay, bx, by, cx, cy) {
  const d1 = (x - bx) * (ay - by) - (ax - bx) * (y - by)
  const d2 = (x - cx) * (by - cy) - (bx - cx) * (y - cy)
  const d3 = (x - ax) * (cy - ay) - (cx - ax) * (y - ay)
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0
  return !(hasNeg && hasPos)
}

function render (size) {
  const dim = size * SS
  const radius = dim * 0.235
  const ax = dim * 0.375
  const ay = dim * 0.255
  const bx = dim * 0.375
  const by = dim * 0.745
  const cx = dim * 0.775
  const cy = dim * 0.5

  const img = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x * SS + sx + 0.5
          const py = y * SS + sy + 0.5
          if (!insideRoundedRect(px, py, dim, radius)) continue
          a += 1
          const t = clamp01((px + py) / (dim * 2))
          let cr = lerp(255, 255, t)
          let cg = lerp(55, 128, t)
          let cb = lerp(92, 60, t)
          if (insideTriangle(px, py, ax, ay, bx, by, cx, cy)) {
            cr = 255; cg = 255; cb = 255
          }
          r += cr
          g += cg
          b += cb
        }
      }
      const total = SS * SS
      const i = (y * size + x) * 4
      if (a > 0) {
        img[i] = Math.round(r / a)
        img[i + 1] = Math.round(g / a)
        img[i + 2] = Math.round(b / a)
        img[i + 3] = Math.round((a / total) * 255)
      }
    }
  }
  return img
}

function toBmp (size, pixels) {
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0)
  header.writeInt32LE(size, 4)
  header.writeInt32LE(size * 2, 8) // Höhe inkl. Maske
  header.writeUInt16LE(1, 12)
  header.writeUInt16LE(32, 14)
  header.writeUInt32LE(0, 16)
  header.writeUInt32LE(size * size * 4, 20)

  const pixelsBuf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y
    for (let x = 0; x < size; x++) {
      const s = (srcY * size + x) * 4
      const d = (y * size + x) * 4
      pixelsBuf[d] = pixels[s + 2] // B
      pixelsBuf[d + 1] = pixels[s + 1] // G
      pixelsBuf[d + 2] = pixels[s] // R
      pixelsBuf[d + 3] = pixels[s + 3] // A
    }
  }

  const maskRowBytes = Math.ceil(size / 32) * 4
  const mask = Buffer.alloc(maskRowBytes * size)
  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y
    for (let x = 0; x < size; x++) {
      if (pixels[(srcY * size + x) * 4 + 3] < 128) {
        mask[y * maskRowBytes + (x >> 3)] |= 0x80 >> (x & 7)
      }
    }
  }

  return { header, data: Buffer.concat([pixelsBuf, mask]) }
}

async function main () {
  const images = SIZES.map((size) => ({ size, ...toBmp(size, render(size)) }))

  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)

  const entries = []
  let offset = 6 + images.length * 16
  for (const img of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 0)
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 1)
    entry.writeUInt8(0, 2)
    entry.writeUInt8(0, 3)
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(img.header.length + img.data.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += img.header.length + img.data.length
    entries.push(entry)
  }

  const ico = Buffer.concat([
    header,
    ...entries,
    ...images.flatMap((img) => [img.header, img.data])
  ])

  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(path.join(outDir, 'icon.ico'), ico)
  console.log(`✓ build/icon.ico erzeugt (${SIZES.join(', ')} px)`)
}

main().catch((err) => {
  console.error('✖', err.message)
  process.exit(1)
})
