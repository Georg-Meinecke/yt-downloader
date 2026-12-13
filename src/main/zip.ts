import fs from 'node:fs'
import fsp from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import zlib from 'node:zlib'

/**
 * Minimaler ZIP-Writer (Store-Verfahren, ZIP64).
 *
 * Medien sind bereits komprimiert, deshalb ist "store" schneller und
 * schont die CPU. ZIP64 wird automatisch verwendet, sobald eine Datei
 * oder das Archiv 4 GB überschreitet.
 */

const ZIP64_LIMIT = 0xffffffff
const MAX16 = 0xffff
const UTF8_FLAG = 0x0800

export interface ZipInput {
  path: string
  /** Name innerhalb des Archivs, mit "/" als Trenner. */
  name: string
}

export interface ZipProgress {
  bytesDone: number
  bytesTotal: number
}

export class ZipCanceledError extends Error {
  constructor () {
    super('ZIP-Erstellung abgebrochen')
    this.name = 'ZipCanceledError'
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[i] = value >>> 0
  }
  return table
})()

const nativeCrc = (zlib as unknown as {
  crc32?: (data: Uint8Array, value?: number) => number
}).crc32

function crc32Update (crc: number, data: Buffer): number {
  if (typeof nativeCrc === 'function') {
    return nativeCrc(data, crc) >>> 0
  }
  let value = (crc ^ 0xffffffff) >>> 0
  for (let i = 0; i < data.length; i += 1) {
    value = CRC_TABLE[(value ^ data[i]) & 0xff] ^ (value >>> 8)
  }
  return (value ^ 0xffffffff) >>> 0
}

function dosDateTime (date: Date): { time: number; date: number } {
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f)
  const day =
    (((date.getFullYear() - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0xf) << 5) |
    (date.getDate() & 0x1f)
  return { time, date: day }
}

function zip64Extra (values: Array<number | undefined>): Buffer {
  const present = values.filter((value): value is number => value !== undefined)
  if (present.length === 0) return Buffer.alloc(0)
  const buffer = Buffer.alloc(4 + present.length * 8)
  buffer.writeUInt16LE(0x0001, 0)
  buffer.writeUInt16LE(present.length * 8, 2)
  present.forEach((value, index) => {
    buffer.writeBigUInt64LE(BigInt(value), 4 + index * 8)
  })
  return buffer
}

function localHeader (
  name: Buffer,
  size: number,
  time: number,
  date: number
): Buffer {
  const zip64 = size >= ZIP64_LIMIT
  const extra = zip64 ? zip64Extra([size, size]) : Buffer.alloc(0)
  const header = Buffer.alloc(30 + name.length + extra.length)
  header.writeUInt32LE(0x04034b50, 0)
  header.writeUInt16LE(zip64 ? 45 : 20, 4)
  header.writeUInt16LE(UTF8_FLAG, 6)
  header.writeUInt16LE(0, 8)
  header.writeUInt16LE(time, 10)
  header.writeUInt16LE(date, 12)
  header.writeUInt32LE(0, 14)
  header.writeUInt32LE(zip64 ? ZIP64_LIMIT : size, 18)
  header.writeUInt32LE(zip64 ? ZIP64_LIMIT : size, 22)
  header.writeUInt16LE(name.length, 26)
  header.writeUInt16LE(extra.length, 28)
  name.copy(header, 30)
  extra.copy(header, 30 + name.length)
  return header
}

function centralHeader (
  name: Buffer,
  size: number,
  crc: number,
  localOffset: number,
  time: number,
  date: number
): Buffer {
  const size64 = size >= ZIP64_LIMIT
  const offset64 = localOffset >= ZIP64_LIMIT
  const zip64 = size64 || offset64
  const extra = zip64
    ? zip64Extra([
        size64 ? size : undefined,
        size64 ? size : undefined,
        offset64 ? localOffset : undefined
      ])
    : Buffer.alloc(0)

  const header = Buffer.alloc(46 + name.length + extra.length)
  header.writeUInt32LE(0x02014b50, 0)
  header.writeUInt16LE((3 << 8) | 45, 4)
  header.writeUInt16LE(zip64 ? 45 : 20, 6)
  header.writeUInt16LE(UTF8_FLAG, 8)
  header.writeUInt16LE(0, 10)
  header.writeUInt16LE(time, 12)
  header.writeUInt16LE(date, 14)
  header.writeUInt32LE(crc >>> 0, 16)
  header.writeUInt32LE(size64 ? ZIP64_LIMIT : size, 20)
  header.writeUInt32LE(size64 ? ZIP64_LIMIT : size, 24)
  header.writeUInt16LE(name.length, 28)
  header.writeUInt16LE(extra.length, 30)
  header.writeUInt16LE(0, 32)
  header.writeUInt16LE(0, 34)
  header.writeUInt16LE(0, 36)
  header.writeUInt32LE(0, 38)
  header.writeUInt32LE(offset64 ? ZIP64_LIMIT : localOffset, 42)
  name.copy(header, 46)
  extra.copy(header, 46 + name.length)
  return header
}

async function writeAt (
  handle: FileHandle,
  buffer: Buffer,
  position: number
): Promise<void> {
  let written = 0
  while (written < buffer.length) {
    const result = await handle.write(
      buffer,
      written,
      buffer.length - written,
      position + written
    )
    if (result.bytesWritten <= 0) throw new Error('Schreibfehler beim Erstellen der ZIP-Datei.')
    written += result.bytesWritten
  }
}

/** Erstellt eine ZIP-Datei und meldet den Fortschritt in Bytes. */
export async function createZip (
  dest: string,
  entries: ZipInput[],
  onProgress?: (progress: ZipProgress) => void,
  isCanceled?: () => boolean
): Promise<void> {
  const prepared = await Promise.all(
    entries.map(async (entry) => {
      const stat = await fsp.stat(entry.path)
      return { ...entry, size: stat.size, mtime: stat.mtime }
    })
  )
  const bytesTotal = prepared.reduce((sum, entry) => sum + entry.size, 0)
  let bytesDone = 0
  let offset = 0
  let centralSize = 0
  const centralBuffer: Buffer[] = []

  if (isCanceled?.()) throw new ZipCanceledError()

  const handle = await fsp.open(dest, 'w')
  try {
    for (const entry of prepared) {
      if (isCanceled?.()) throw new ZipCanceledError()
      const name = entry.name.replace(/\\/g, '/')
      const nameBuffer = Buffer.from(name, 'utf8')
      const { time, date } = dosDateTime(entry.mtime)
      const header = localHeader(nameBuffer, entry.size, time, date)
      const localOffset = offset
      const crcOffset = localOffset + 14

      await writeAt(handle, header, offset)
      offset += header.length

      let crc = 0
      const readStream = fs.createReadStream(entry.path, { highWaterMark: 1024 * 1024 })
      try {
        for await (const chunk of readStream) {
          if (isCanceled?.()) throw new ZipCanceledError()
          const buffer = chunk as Buffer
          await writeAt(handle, buffer, offset)
          offset += buffer.length
          crc = crc32Update(crc, buffer)
          bytesDone += buffer.length
          onProgress?.({ bytesDone, bytesTotal })
        }
      } finally {
        readStream.destroy()
      }

      const crcBuffer = Buffer.alloc(4)
      crcBuffer.writeUInt32LE(crc >>> 0, 0)
      await writeAt(handle, crcBuffer, crcOffset)

      const central = centralHeader(nameBuffer, entry.size, crc, localOffset, time, date)
      centralBuffer.push(central)
      centralSize += central.length
    }

    const centralOffset = offset
    for (const central of centralBuffer) {
      await writeAt(handle, central, offset)
      offset += central.length
    }

    const needsZip64 =
      centralOffset >= ZIP64_LIMIT ||
      centralSize >= ZIP64_LIMIT ||
      prepared.length > MAX16

    if (needsZip64) {
      const zip64Offset = offset
      const eocd64 = Buffer.alloc(56)
      eocd64.writeUInt32LE(0x06064b50, 0)
      eocd64.writeBigUInt64LE(44n, 4)
      eocd64.writeUInt16LE(45, 12)
      eocd64.writeUInt16LE(45, 14)
      eocd64.writeUInt32LE(0, 16)
      eocd64.writeUInt32LE(0, 20)
      eocd64.writeBigUInt64LE(BigInt(prepared.length), 24)
      eocd64.writeBigUInt64LE(BigInt(prepared.length), 32)
      eocd64.writeBigUInt64LE(BigInt(centralSize), 40)
      eocd64.writeBigUInt64LE(BigInt(centralOffset), 48)
      await writeAt(handle, eocd64, offset)
      offset += eocd64.length

      const locator = Buffer.alloc(20)
      locator.writeUInt32LE(0x07064b50, 0)
      locator.writeUInt32LE(0, 4)
      locator.writeBigUInt64LE(BigInt(zip64Offset), 8)
      locator.writeUInt32LE(1, 16)
      await writeAt(handle, locator, offset)
      offset += locator.length
    }

    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)
    eocd.writeUInt16LE(0, 4)
    eocd.writeUInt16LE(0, 6)
    eocd.writeUInt16LE(needsZip64 ? MAX16 : prepared.length, 8)
    eocd.writeUInt16LE(needsZip64 ? MAX16 : prepared.length, 10)
    eocd.writeUInt32LE(needsZip64 ? ZIP64_LIMIT : centralSize, 12)
    eocd.writeUInt32LE(needsZip64 ? ZIP64_LIMIT : centralOffset, 16)
    eocd.writeUInt16LE(0, 20)
    await writeAt(handle, eocd, offset)
  } catch (err) {
    try {
      await handle.close()
    } catch {
      /* egal */
    }
    try {
      await fsp.rm(dest, { force: true })
    } catch {
      /* egal */
    }
    throw err
  }

  await handle.close()
}
