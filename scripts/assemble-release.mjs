import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * Führt die Update-Fragmente `dist/feed-*.json` (je Plattform ein Fragment,
 * geschrieben von scripts/release.mjs) zu `dist/latest.json` zusammen,
 * erzeugt `dist/SHA256SUMS.txt` und veröffentlicht auf GitHub.
 *
 * Der Feed besitzt pro Plattform einen Eintrag unter `platforms`; die
 * Top-Level-Felder (`file`, `size`, `sha512`) bleiben für ältere Windows-
 * Clients (bis 1.5.0) erhalten. Bereits vorhandene Plattform-Einträge eines
 * bestehenden Releases bleiben erhalten.
 *
 * Aufruf:
 *   node scripts/assemble-release.mjs            # Feed nur lokal schreiben
 *   node scripts/assemble-release.mjs --github   # Release anlegen/ergänzen
 *
 * Die CI führt diesen Schritt nach allen Build-Jobs aus; lokal genügt er nach
 * `npm run release -- --github`.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const github = args.has('--github')
const distDir = path.join(root, 'dist')

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const tag = `v${version}`
const repo = 'Georg-Meinecke/yt-downloader'
const releasePage = `https://github.com/${repo}/releases/tag/${tag}`

function sha256 (file) {
  const hash = createHash('sha256')
  hash.update(fs.readFileSync(file))
  return hash.digest('hex').toLowerCase()
}

/** Liest den CHANGELOG-Abschnitt einer Version als Release-Notizen. */
function changelogNotes (version) {
  try {
    const text = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')
    const blocks = text.split(/^## \[/m)
    const block = blocks.find((part) => part.startsWith(`${version}]`))
    if (!block) return null
    const body = block.replace(/^[^\n]*\n/, '').trim()
    return body.length > 0 ? body : null
  } catch {
    return null
  }
}

function readFragments () {
  const files = fs
    .readdirSync(distDir)
    .filter((name) => /^feed-.+\.json$/.test(name))
    .sort()

  const fragments = []
  for (const name of files) {
    try {
      const fragment = JSON.parse(fs.readFileSync(path.join(distDir, name), 'utf8'))
      if (fragment.version !== version) continue
      fragments.push(fragment)
    } catch (err) {
      console.warn(`! Fragment ${name} übersprungen: ${err.message}`)
    }
  }
  return fragments
}

/** Liest einen bereits veröffentlichten Feed, falls das Release existiert. */
function readExistingFeed () {
  if (!github) return null
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-feed-'))
  try {
    execSync(`gh release download "${tag}" -p latest.json -D "${tmp}" --clobber`, {
      cwd: root,
      stdio: 'ignore'
    })
    const file = path.join(tmp, 'latest.json')
    if (!fs.existsSync(file)) return null
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

async function main () {
  const fragments = readFragments()
  if (fragments.length === 0) {
    throw new Error('Keine Update-Fragmente gefunden (dist/feed-*.json).')
  }

  const existing = readExistingFeed()

  // Plattform-Einträge: bestehende bleiben, neue werden ergänzt/überschrieben.
  const platforms = { ...(existing?.platforms ?? {}) }
  for (const fragment of fragments) {
    platforms[fragment.key] = {
      kind: fragment.kind,
      file: fragment.file,
      size: fragment.size,
      sha512: fragment.sha512
    }
  }

  const windows = platforms['win32-x64']
  const feed = {
    version,
    releasedAt: existing?.releasedAt ?? Date.now(),
    notes: pkg.description ?? '',
    page: releasePage,
    // Abwärtskompatibilität: ältere Clients kennen nur das Windows-Setup.
    ...(windows ? { file: windows.file, size: windows.size, sha512: windows.sha512 } : {}),
    platforms
  }

  const feedPath = path.join(distDir, 'latest.json')
  fs.writeFileSync(feedPath, `${JSON.stringify(feed, null, 2)}\n`, 'utf8')
  console.log(`✓ latest.json (${Object.keys(platforms).length} Plattform(en): ${Object.keys(platforms).join(', ')})`)

  // Alle Pakete dieser Version + latest.json aufnehmen.
  const assets = fs
    .readdirSync(distDir)
    .filter((name) => name.startsWith(`YT-Downloader-${version}`))
    .filter((name) => !name.endsWith('.blockmap'))
    .filter((name) => !name.startsWith('latest') && !name.endsWith('.yml'))
    .sort()

  const sums = assets
    .map((name) => `${sha256(path.join(distDir, name))} *${name}`)
    .concat(`${sha256(feedPath)} *latest.json`)
  const sumsPath = path.join(distDir, 'SHA256SUMS.txt')
  fs.writeFileSync(sumsPath, `${sums.join('\n')}\n`, 'utf8')
  console.log(`✓ SHA256SUMS.txt (${assets.length} Paket(e))`)

  if (!github) return

  const upload = [
    ...assets.map((name) => path.join(distDir, name)),
    feedPath,
    sumsPath
  ]
    .filter((file) => fs.existsSync(file))
    .map((file) => `"${file}"`)
    .join(' ')

  const notes = changelogNotes(version) ?? pkg.description ?? `YT Downloader ${version}`
  const notesPath = path.join(distDir, 'RELEASE_NOTES.md')
  fs.writeFileSync(notesPath, `${notes}\n`, 'utf8')

  console.log(`\nVeröffentliche ${tag} mit ${upload.split(' ').length} Datei(en) …`)
  try {
    execSync(
      `gh release create "${tag}" ${upload} --title "${tag}" --notes-file "${notesPath}" --verify-tag`,
      { cwd: root, stdio: 'inherit', env: process.env }
    )
  } catch {
    // Release existiert schon (z. B. erneuter Push): Assets überschreiben.
    execSync(`gh release upload "${tag}" ${upload} --clobber`, {
      cwd: root,
      stdio: 'inherit',
      env: process.env
    })
  }
  fs.rmSync(notesPath, { force: true })
  console.log(`✓ https://github.com/${repo}/releases/tag/${tag}`)
}

main().catch((err) => {
  console.error(`\n✖ ${err instanceof Error ? err.message : String(err)}\n`)
  process.exitCode = 1
})
