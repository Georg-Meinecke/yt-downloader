import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

/**
 * Minimaler ZIP-Leser: entpackt einen einzelnen Eintrag in einen Ordner.
 *
 * Bewusst ohne externe Abhängigkeit – die App soll auch offline und ohne
 * Systemwerkzeuge (PowerShell, unzip, tar) reparieren können. Es werden nur
 * die Verfahren gelesen, die bei den offiziellen Archiven von FFmpeg und Deno
 * vorkommen: `store` (0) und `deflate` (8).
 */

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_EOCD = 0x06054b50
const SIG_EOCD64_LOCATOR = 0x07064b50
const SIG_EOCD64 = 0x06064b50
const SIG_ZIP64_EXTRA = 0x0001

const FLAG_ENCRYPTED = 0x1

interface CentralEntry {
  flags: number
  method: number
  compSize: number
  uncompSize: number
  localOffset: number
}

function readAt (fd: number, position: number, length: number): Buffer {
  const buffer = Buffer.alloc(length)
  let offset = 0
  while (offset < length) {
    const read = fs.readSync(fd, buffer, offset, length - offset, position + offset)
    if (read <= 0) throw new Error('ZIP-Archiv ist unvollständig.')
    offset += read
  }
  return buffer
}

/** Sucht das Endverzeichnis (auch ZIP64) und liefert Position + Größe. */
function readCentralDirectory (fd: number, fileSize: number): { offset: number; size: number } {
  const tailLength = Math.min(fileSize, 0xffff + 22)
  const tail = readAt(fd, fileSize - tailLength, tailLength)

  let eocdRel = -1
  for (let index = tail.length - 22; index >= 0; index -= 1) {
    if (tail.readUInt32LE(index) === SIG_EOCD) {
      eocdRel = index
      break
    }
  }
  if (eocdRel < 0) throw new Error('Kein gültiges ZIP-Archiv (Endverzeichnis fehlt).')

  let size = tail.readUInt32LE(eocdRel + 12)
  let offset = tail.readUInt32LE(eocdRel + 16)

  if (size === 0xffffffff || offset === 0xffffffff) {
    if (eocdRel < 20 || tail.readUInt32LE(eocdRel - 20) !== SIG_EOCD64_LOCATOR) {
      throw new Error('ZIP64-Endverzeichnis nicht gefunden.')
    }
    const recordOffset = Number(tail.readBigUInt64LE(eocdRel - 20 + 8))
    const record = readAt(fd, recordOffset, 56)
    if (record.readUInt32LE(0) !== SIG_EOCD64) {
      throw new Error('ZIP64-Endverzeichnis beschädigt.')
    }
    size = Number(record.readBigUInt64LE(40))
    offset = Number(record.readBigUInt64LE(48))
  }

  return { offset, size }
}

/** Ergänzt 32-Bit-Platzhalter (0xffffffff) aus dem ZIP64-Extrafeld. */
function applyZip64Extra (entry: CentralEntry, extra: Buffer): void {
  let position = 0
  while (position + 4 <= extra.length) {
    const id = extra.readUInt16LE(position)
    const length = extra.readUInt16LE(position + 2)
    const data = extra.subarray(position + 4, position + 4 + length)
    if (id === SIG_ZIP64_EXTRA) {
      let cursor = 0
      if (entry.uncompSize === 0xffffffff && cursor + 8 <= data.length) {
        entry.uncompSize = Number(data.readBigUInt64LE(cursor))
        cursor += 8
      }
      if (entry.compSize === 0xffffffff && cursor + 8 <= data.length) {
        entry.compSize = Number(data.readBigUInt64LE(cursor))
        cursor += 8
      }
      if (entry.localOffset === 0xffffffff && cursor + 8 <= data.length) {
        entry.localOffset = Number(data.readBigUInt64LE(cursor))
      }
      return
    }
    position += 4 + length
  }
}

function findEntry (fd: number, member: string): CentralEntry {
  const fileSize = fs.fstatSync(fd).size
  const directory = readCentralDirectory(fd, fileSize)
  const central = readAt(fd, directory.offset, directory.size)

  const wanted = path.basename(member).toLowerCase()
  let position = 0

  while (position + 46 <= central.length) {
    if (central.readUInt32LE(position) !== SIG_CENTRAL) break

    const nameLength = central.readUInt16LE(position + 28)
    const extraLength = central.readUInt16LE(position + 30)
    const commentLength = central.readUInt16LE(position + 32)

    const entry: CentralEntry = {
      flags: central.readUInt16LE(position + 8),
      method: central.readUInt16LE(position + 10),
      compSize: central.readUInt32LE(position + 20),
      uncompSize: central.readUInt32LE(position + 24),
      localOffset: central.readUInt32LE(position + 42)
    }
    const name = central
      .subarray(position + 46, position + 46 + nameLength)
      .toString('utf8')
      .toLowerCase()

    if (path.basename(name) === wanted) {
      applyZip64Extra(entry, central.subarray(position + 46 + nameLength, position + 46 + nameLength + extraLength))
      return entry
    }

    position += 46 + nameLength + extraLength + commentLength
  }

  throw new Error(`${path.basename(member)} wurde im Archiv nicht gefunden`)
}

function readEntryData (fd: number, entry: CentralEntry): Buffer {
  if (entry.flags & FLAG_ENCRYPTED) {
    throw new Error('ZIP-Archiv ist Passwort-geschützt.')
  }

  const header = readAt(fd, entry.localOffset, 30)
  if (header.readUInt32LE(0) !== SIG_LOCAL) {
    throw new Error('ZIP-Eintrag ist beschädigt.')
  }
  const nameLength = header.readUInt16LE(26)
  const extraLength = header.readUInt16LE(28)
  const dataOffset = entry.localOffset + 30 + nameLength + extraLength
  const raw = readAt(fd, dataOffset, entry.compSize)

  if (entry.method === 0) return raw
  if (entry.method === 8) return zlib.inflateRawSync(raw)
  throw new Error(`ZIP-Verfahren ${entry.method} wird nicht unterstützt.`)
}

/**
 * Entpackt `member` (Dateiname, Ordner werden ignoriert) aus `zipFile`
 * nach `destDir/Dateiname`.
 */
export function extractZipMember (zipFile: string, member: string, destDir: string): void {
  const fd = fs.openSync(zipFile, 'r')
  try {
    const entry = findEntry(fd, member)
    const data = readEntryData(fd, entry)
    const target = path.join(destDir, path.basename(member))
    fs.writeFileSync(target, data)
  } finally {
    fs.closeSync(fd)
  }
}
