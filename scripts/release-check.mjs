import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * Klassifiziert die Änderungen seit dem letzten Release-Tag und sagt, ob ein
 * Full Release nötig ist oder ein Small Update (Push auf main) genügt.
 *
 * Siehe RELEASE_POLICY.md.
 *
 * Aufruf:
 *   npm run release:check
 *   npm run release:check -- --web-only
 *   npm run release:check -- --json
 *   npm run release:check -- --tag v1.11.0
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const jsonOut = args.includes('--json')
const webOnlyOverride = args.includes('--web-only')
let tagArg = null
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--tag' && args[i + 1]) {
    tagArg = args[++i]
  } else if (args[i].startsWith('--tag=')) {
    tagArg = args[i].slice('--tag='.length)
  }
}

function git (gitArgs) {
  return execFileSync('git', gitArgs, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  }).trim()
}

function lines (text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function readJsonAtTag (tag, file) {
  try {
    return JSON.parse(git(['show', `${tag}:${file}`]))
  } catch {
    return null
  }
}

let tag = tagArg
if (!tag) {
  try {
    tag = git(['describe', '--tags', '--abbrev=0', '--match', 'v*'])
  } catch {
    tag = null
  }
}

const changed = new Set()
if (tag) {
  for (const file of lines(git(['diff', '--name-only', `${tag}..HEAD`]))) changed.add(file)
} else {
  // Ohne Tag gilt der gesamte getrackte Stand als Änderung (konservativ).
  for (const file of lines(git(['ls-files']))) changed.add(file)
}
// Arbeitsbaum: gestaged + unstaged gegenüber HEAD.
try {
  for (const file of lines(git(['diff', '--name-only', 'HEAD']))) changed.add(file)
} catch {
  /* noch keine Commits */
}
for (const file of lines(git(['ls-files', '--others', '--exclude-standard']))) changed.add(file)

const files = [...changed].map((file) => file.replace(/\\/g, '/')).sort()

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const tagVersion = tag ? tag.replace(/^v/, '') : null

const WEB_ONLY_PATHS = new Set([
  'src/renderer/src/api/web.ts',
  'src/renderer/web.html',
  'vite.web.config.mts'
])
const FULL_PATHS = new Set([
  'electron.vite.config.ts',
  'electron-builder.yml',
  'scripts/fetch-binaries.mjs',
  'scripts/make-icon.mjs'
])
const PACKAGE_RUNTIME_KEYS = [
  'version',
  'main',
  'type',
  'engines',
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies'
]

function normalizeObject (value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, value[key]])
  )
}

function packageRuntimeChanged () {
  const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const base = tag ? readJsonAtTag(tag, 'package.json') : null
  if (!base) return true
  for (const key of PACKAGE_RUNTIME_KEYS) {
    if (JSON.stringify(normalizeObject(base[key])) !== JSON.stringify(normalizeObject(current[key]))) {
      return true
    }
  }
  return false
}

function isPagesPath (file) {
  return (
    file === 'src/renderer/web.html' ||
    file === 'vite.web.config.mts' ||
    file === 'build/icon.png' ||
    file === 'package.json' ||
    file === 'package-lock.json' ||
    file === '.github/workflows/pages.yml' ||
    file.startsWith('src/renderer/') ||
    file.startsWith('src/shared/')
  )
}

function classify (file) {
  if (WEB_ONLY_PATHS.has(file)) return 'webOnly'
  if (file === 'package.json') return packageRuntimeChanged() ? 'full' : 'tooling'
  if (file === 'package-lock.json') return 'full'
  if (file.startsWith('src/main/') || file.startsWith('src/preload/') || file.startsWith('build/')) {
    return 'full'
  }
  if (FULL_PATHS.has(file)) return 'full'
  if (/^tsconfig[^/]*\.json$/.test(file)) return 'full'
  if (file.startsWith('src/renderer/') || file.startsWith('src/shared/')) {
    return webOnlyOverride ? 'webOnly' : 'full'
  }
  if (file.startsWith('src/')) return 'full'
  if (
    file.startsWith('.github/') ||
    file.startsWith('docs/') ||
    file.startsWith('scripts/') ||
    file.startsWith('licenses/') ||
    file.startsWith('bin/') ||
    /^[^/]+\.md$/.test(file) ||
    ['LICENSE', '.gitignore', '.gitattributes'].includes(file)
  ) {
    return 'tooling'
  }
  return 'other'
}

const groups = { full: [], webOnly: [], tooling: [], other: [] }
for (const file of files) {
  groups[classify(file)].push(file)
}

const webDeploy = files.some(isPagesPath)
const hasFull = groups.full.length > 0
const hasWebOnly = groups.webOnly.length > 0
const hasOther = groups.other.length > 0

let recommendation = 'none'
if (hasFull) recommendation = 'full'
else if (hasWebOnly) recommendation = 'web'
else if (hasOther) recommendation = 'review'

if (jsonOut) {
  console.log(
    JSON.stringify(
      {
        tag,
        version,
        tagVersion,
        changedFiles: files,
        groups,
        fullRelease: hasFull,
        webDeploy,
        recommendation,
        webOnlyOverride
      },
      null,
      2
    )
  )
  process.exit(0)
}

console.log(`Letzter Release-Tag: ${tag ?? '(kein v*-Tag gefunden)'}`)
console.log(`Version: package.json ${version}${tagVersion ? `, letzter Tag ${tagVersion}` : ''}`)
console.log(`Geänderte Dateien seit ${tag ?? 'Beginn'}: ${files.length}`)
if (files.length === 0) {
  console.log('\nKeine Änderungen seit dem letzten Release-Tag – kein Release nötig.')
  process.exit(0)
}

function printGroup (label, list) {
  if (list.length === 0) return
  console.log(`\n${label} (${list.length}):`)
  const shown = list.slice(0, 40)
  for (const file of shown) console.log(`  ${file}`)
  if (list.length > shown.length) console.log(`  … und ${list.length - shown.length} weitere`)
}

printGroup('Full Release (Desktop)', groups.full)
printGroup('Web-only (Small Update)', groups.webOnly)
printGroup('Doku/Tooling (Small Update)', groups.tooling)
printGroup('Unbekannt (bitte prüfen)', groups.other)

if (webOnlyOverride && (groups.webOnly.length > 0 || files.some((f) => f.startsWith('src/renderer/') || f.startsWith('src/shared/')))) {
  console.log('\nHinweis: --web-only aktiv – Renderer-/Shared-Änderungen werden als Web-only behandelt.')
}

console.log('\nErgebnis:')
if (recommendation === 'full') {
  console.log('  Full Release: JA – für die Auslieferung an Desktop-Nutzer nötig (kleine Änderungen bis zum nächsten Release sammeln und bündeln).')
} else if (recommendation === 'web') {
  console.log('  Full Release: NEIN – Small Update (Web-only, Desktop erhält es mit dem nächsten Full Release).')
} else if (recommendation === 'review') {
  console.log('  Full Release: unklar – unbekannte Pfade bitte manuell prüfen.')
} else {
  console.log('  Full Release: NEIN – Small Update (nur Doku/Tooling/CI).')
}
console.log(`  Web-Deploy (Pages, automatisch): ${webDeploy ? 'JA – wird bei Push auf main deployt' : 'nein – keine Pages-relevanten Pfade'}`)
console.log(
  recommendation === 'full'
    ? '  Nächster Schritt: Desktop-Änderungen sammeln oder Full Release vorbereiten (RELEASE_POLICY.md).'
    : '  Nächster Schritt: npm run verify, committen und auf main pushen (kein Tag, kein Version-Bump).'
)
