import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { ArchiveEntry } from '../shared/archive'
import { archiveEntries, archivedTokens } from '../shared/archive'
import type { DownloadRequest } from '../shared/types'

const MAX_ENTRIES = 5000

/**
 * Persistiert abgeschlossene Downloads, damit Batch- und Playlist-Laeufe
 * bereits vorhandene Videos ueberspringen koennen.
 *
 * Unabhaengig vom sichtbaren Verlauf (der auf 200 Eintraege begrenzt ist)
 * und von `saveHistory`: auch ohne Verlauf bleibt der Schutz erhalten.
 */
export class ArchiveStore {
  private file: string
  private entries: ArchiveEntry[]

  constructor () {
    this.file = path.join(app.getPath('userData'), 'archive.json')
    this.entries = this.load()
  }

  private load (): ArchiveEntry[] {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (!Array.isArray(raw)) return []
      return raw.filter(
        (item): item is ArchiveEntry =>
          Boolean(
            item &&
            typeof item === 'object' &&
            typeof item.key === 'string' &&
            item.key &&
            typeof item.kind === 'string' &&
            item.kind
          )
      )
    } catch {
      return []
    }
  }

  private save (): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file, JSON.stringify(this.entries, null, 2), 'utf8')
    } catch (err) {
      console.error('Download-Archiv konnte nicht gespeichert werden:', err)
    }
  }

  list (): ArchiveEntry[] {
    return this.entries.map((entry) => ({ ...entry }))
  }

  /** Nimmt einen erfolgreich abgeschlossenen Auftrag auf. */
  add (req: DownloadRequest): void {
    const incoming = archiveEntries(req)
    if (incoming.length === 0) return
    const tokens = new Set(incoming.map((item) => `${item.key}|${item.kind}`))
    this.entries = [
      ...incoming,
      ...this.entries.filter((item) => !tokens.has(`${item.key}|${item.kind}`))
    ].slice(0, MAX_ENTRIES)
    this.save()
  }

  /** Liefert die `key|kind`-Token der Auftraege, die bereits vorhanden sind. */
  check (reqs: DownloadRequest[]): string[] {
    return archivedTokens(this.entries, reqs)
  }

  clear (): void {
    this.entries = []
    this.save()
  }
}
