import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Job } from '../shared/types'

const MAX_ITEMS = 200

/** Persistiert abgeschlossene Downloads, damit sie nach einem Neustart sichtbar bleiben. */
export class HistoryStore {
  private file: string
  private items: Job[]

  constructor () {
    this.file = path.join(app.getPath('userData'), 'history.json')
    this.items = this.load()
  }

  private load (): Job[] {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (!Array.isArray(raw)) return []
      return raw.filter((item): item is Job => Boolean(item && item.id && item.request))
    } catch {
      return []
    }
  }

  private save (): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file, JSON.stringify(this.items, null, 2), 'utf8')
    } catch (err) {
      console.error('Verlauf konnte nicht gespeichert werden:', err)
    }
  }

  list (): Job[] {
    return this.items.map((job) => ({ ...job, request: { ...job.request } }))
  }

  add (job: Job): void {
    const entry: Job = {
      ...job,
      request: { ...job.request },
      status: 'done',
      finishedAt: job.finishedAt ?? Date.now()
    }
    this.items = [entry, ...this.items.filter((item) => item.id !== job.id)].slice(0, MAX_ITEMS)
    this.save()
  }

  remove (id: string): void {
    this.items = this.items.filter((item) => item.id !== id)
    this.save()
  }

  clear (): void {
    this.items = []
    this.save()
  }
}
