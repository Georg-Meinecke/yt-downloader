#!/usr/bin/env node
/**
 * Erzeugt die App-Icons ohne externe Abhängigkeiten:
 *   build/icon.ico  (Windows, Mehrgrößen)
 *   build/icon.png  (Linux + Ausgangsdatei für macOS)
 *   build/icon.icns (macOS, Mehrgrößen)
 *
 * Motiv: abgerundetes Quadrat mit Farbverlauf + weißem Play-Symbol.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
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

/* ------------------------------------------------------------- PNG + ICNS */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32 (buffer) {
  let crc = 0xffffffff
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk (type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, checksum])
}

/** Packt RGBA-Pixel in eine PNG-Datei (8 Bit, ohne Interlacing). */
function encodePng (size, pixels) {
  const stride = size * 4
  const raw = Buffer.alloc(size * (stride + 1))
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (stride + 1)
    raw[rowStart] = 0 // Filter: none
    Buffer.from(pixels.buffer, y * stride, stride).copy(raw, rowStart + 1)
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // Bit-Tiefe
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

/** ICNS-Container mit PNG-Einträgen (16 bis 1024 px, inkl. @2x). */
const ICNS_ENTRIES = [
  ['icp4', 16],
  ['icp5', 32],
  ['icp6', 64],
  ['ic11', 32],
  ['ic12', 64],
  ['ic13', 128],
  ['ic14', 256],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic10', 1024]
]

function encodeIcns () {
  const parts = []
  for (const [type, size] of ICNS_ENTRIES) {
    const png = encodePng(size, render(size))
    const header = Buffer.alloc(8)
    header.write(type, 0, 'ascii')
    header.writeUInt32BE(8 + png.length, 4)
    parts.push(header, png)
  }
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'ascii')
  head.writeUInt32BE(8 + body.length, 4)
  return Buffer.concat([head, body])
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

  // PNG (RGBA) für Linux und als Quelle für die Umwandlung.
  const pngSize = 1024
  const png = encodePng(pngSize, render(pngSize))
  await fs.writeFile(path.join(outDir, 'icon.png'), png)
  console.log(`✓ build/icon.png erzeugt (${pngSize} px)`)

  // ICNS für macOS – PNG-Einträge von 16 bis 1024 px.
  await fs.writeFile(path.join(outDir, 'icon.icns'), encodeIcns())
  console.log('✓ build/icon.icns erzeugt (16–1024 px)')
}

main().catch((err) => {
  console.error('✖', err.message)
  process.exit(1)
})
