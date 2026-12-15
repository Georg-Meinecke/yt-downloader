import { execSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * Prüft die gemeinsame yt-dlp-Argument-Logik (`src/shared`).
 *
 * Die Dateien werden mit tsc nach CommonJS übersetzt und direkt geladen – so
 * laufen dieselben Funktionen wie im Hauptprozess und in der Web-Version,
 * ohne dass ein Bündler oder ein Test-Framework nötig ist.
 *
 * Aufruf: `npm run check:args`
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const entries = ['command.ts', 'args.ts', 'format.ts', 'types.ts', 'download-options.ts']
const outDir = mkdtempSync(path.join(os.tmpdir(), 'yt-args-'))

let failed = 0
let passed = 0

function check (label, actual, expected) {
  const isObject =
    (actual !== null && typeof actual === 'object') ||
    (expected !== null && typeof expected === 'object')
  const same = isObject
    ? JSON.stringify(actual) === JSON.stringify(expected)
    : actual === expected
  if (same) {
    passed += 1
    return
  }
  failed += 1
  console.error(`FAIL ${label}`)
  console.error(`  erwartet: ${JSON.stringify(expected)}`)
  console.error(`  erhalten: ${JSON.stringify(actual)}`)
}

function ok (label, condition) {
  if (condition) {
    passed += 1
    return
  }
  failed += 1
  console.error(`FAIL ${label}`)
}

try {
  const files = entries.map((file) => path.join('src', 'shared', file))
  execSync(
    [
      'npx tsc',
      ...files,
      '--ignoreConfig',
      '--outDir', `"${outDir}"`,
      '--module commonjs',
      '--target es2022',
      '--esModuleInterop',
      '--skipLibCheck',
      '--strict'
    ].join(' '),
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: true }
  )
} catch (err) {
  console.error(String(err.stdout ?? ''))
  console.error(String(err.stderr ?? err.message))
  rmSync(outDir, { recursive: true, force: true })
  process.exit(1)
}

const require = createRequire(path.join(root, 'package.json'))
const { buildYtDlpCommand } = require(path.join(outDir, 'command.js'))
const {
  buildOptionArgs,
  isValidTime,
  outputTemplate,
  sectionArg,
  splitArgs,
  subtitleLanguages
} = require(path.join(outDir, 'args.js'))
const { formatSelector } = require(path.join(outDir, 'format.js'))
const { sanitizeDownloadOptions, migrateDownloadOptions, DOWNLOAD_OPTION_DEFAULTS } = require(
  path.join(outDir, 'download-options.js')
)

const settings = {
  filenameTemplate: '%(title)s [%(id)s].%(ext)s',
  cookiesBrowser: 'chrome',
  subtitles: 'de',
  audioBitrate: 192,
  videoCodec: 'auto',
  maxFps: 0,
  embedSubs: false,
  sponsorBlock: 'off',
  sponsorBlockCategories: ['sponsor', 'selfpromo'],
  splitChapters: false,
  writeInfoJson: false,
  writeDescription: false,
  rateLimit: '',
  concurrentFragments: 1,
  proxy: '',
  extraArgs: ''
}

const request = {
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  title: 'Testvideo',
  mode: 'both',
  quality: 1080,
  videoContainer: 'mp4',
  audioFormat: 'mp3',
  bothContainer: 'mkv',
  embedMeta: true,
  embedThumbnail: false,
  saveThumbnail: false,
  thumbnailFormat: 'jpg'
}

/* ---------------- Format-Selektor ---------------- */

check(
  'video/mp4/1080',
  formatSelector({ ...request, mode: 'video' }, settings),
  'bv*[height<=1080][vcodec^=avc1]/bv*[height<=1080]/bv*'
)
check(
  'video/webm/beste Qualität',
  formatSelector({ ...request, mode: 'video', quality: 0, videoContainer: 'webm' }, settings),
  'bv*[vcodec^=vp9]/bv*[vcodec^=av01]/bv*/bv*'
)
check('audio', formatSelector({ ...request, mode: 'audio' }, settings), 'ba/b')
check(
  'both/mkv',
  formatSelector(request, settings),
  'bv*[height<=1080]+ba/b'
)
check(
  'both/mp4',
  formatSelector({ ...request, bothContainer: 'mp4' }, settings),
  'bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/bv*[height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b'
)
check(
  'Frameraten-Limit',
  formatSelector({ ...request, mode: 'video' }, { ...settings, maxFps: 30 }),
  'bv*[height<=1080][fps<=30][vcodec^=avc1]/bv*[height<=1080][fps<=30]/bv*'
)
check(
  'Codec-Präferenz VP9',
  formatSelector({ ...request, mode: 'video' }, { ...settings, videoCodec: 'vp9' }),
  'bv*[height<=1080][vcodec^=vp9]/bv*[height<=1080]/bv*'
)

/* ---------------- Vorlagen & Ausschnitt ---------------- */

check(
  'Vorlage ohne Kapitel',
  outputTemplate('%(title)s [%(id)s].%(ext)s', false),
  '%(title)s [%(id)s].%(ext)s'
)
check(
  'Vorlage mit Kapiteln',
  outputTemplate('%(title)s [%(id)s].%(ext)s', true),
  '%(title)s [%(id)s] - %(section_number)02d - %(section_title)s.%(ext)s'
)
check('kein Ausschnitt', sectionArg('', ''), null)
check('Ausschnitt vollständig', sectionArg('01:30', '04:15'), '*01:30-04:15')
check('nur Start', sectionArg('10', ''), '*10-')
check('nur Ende', sectionArg('', '2:00'), '*-2:00')
check('ungültige Zeit', sectionArg('später', ''), null)
check('Zeitprüfung gültig', isValidTime(' 1:02:03 '), true)
check('Zeitprüfung ungültig', isValidTime('1:2:3:4'), false)

check('Untertitel beider Sprachen', subtitleLanguages('both'), 'de,de-DE,en,en-US')
check('Untertitel Deutsch', subtitleLanguages('de'), 'de,de-DE')
check('Untertitel Englisch', subtitleLanguages('en'), 'en,en-US')

check(
  'Argumente mit Anführungszeichen',
  splitArgs('--foo "a b" --bar=\'c d\''),
  ['--foo', 'a b', '--bar=c d']
)
check('leere Eingabe', splitArgs('   '), [])

/* ---------------- Gemeinsame Optionen ---------------- */

const optionArgs = buildOptionArgs(request, settings)
check('kein Zielordner in den Optionen', optionArgs.includes('-o'), false)
check(
  'Format & Container',
  optionArgs.slice(optionArgs.indexOf('-f'), optionArgs.indexOf('-f') + 2),
  ['-f', 'bv*[height<=1080]+ba/b']
)
ok('Untertitel-Flags', optionArgs.includes('--write-subs') && optionArgs.includes('--convert-subs'))
ok('Metadaten', optionArgs.includes('--embed-metadata') && optionArgs.includes('--embed-chapters'))
ok('Cookies', optionArgs.includes('--cookies-from-browser'))
ok(
  'keine Desktop-Flags',
  !optionArgs.some((arg) =>
    ['--ffmpeg-location', '--progress-template', '--print', '--windows-filenames'].includes(arg)
  )
)

const audioArgs = buildOptionArgs(
  { ...request, mode: 'audio', audioFormat: 'mp3' },
  settings
)
ok('Audio-Bitrate 192K', audioArgs.includes('192K') && audioArgs.includes('--audio-quality'))
ok('Audio ohne Untertitel', !audioArgs.includes('--write-subs'))

const sponsor = buildOptionArgs(request, {
  ...settings,
  sponsorBlock: 'remove',
  sponsorBlockCategories: ['sponsor', 'selfpromo', 'intro']
})
ok(
  'SponsorBlock entfernen',
  sponsor.includes('--sponsorblock-remove') &&
    sponsor[sponsor.indexOf('--sponsorblock-remove') + 1] === 'sponsor,selfpromo,intro'
)
const audioSponsor = buildOptionArgs(
  { ...request, mode: 'audio', audioFormat: 'mp3' },
  { ...settings, sponsorBlock: 'remove' }
)
ok('kein SponsorBlock im Audio-Modus', !audioSponsor.includes('--sponsorblock-remove'))

const clip = buildOptionArgs({ ...request, sectionStart: '1:30', sectionEnd: '4:15' }, settings)
ok(
  'Ausschnitt',
  clip.includes('--download-sections') &&
    clip[clip.indexOf('--download-sections') + 1] === '*1:30-4:15' &&
    clip.includes('--force-keyframes-at-cuts')
)

const network = buildOptionArgs(request, {
  ...settings,
  rateLimit: '2M',
  concurrentFragments: 4,
  proxy: 'socks5://127.0.0.1:9050'
})
ok(
  'Netzwerk-Optionen',
  network.includes('--limit-rate') &&
    network[network.indexOf('--limit-rate') + 1] === '2M' &&
    network.includes('--concurrent-fragments') &&
    network[network.indexOf('--concurrent-fragments') + 1] === '4' &&
    network.includes('--proxy')
)

const sidecars = buildOptionArgs(request, {
  ...settings,
  writeInfoJson: true,
  writeDescription: true,
  embedSubs: true,
  splitChapters: true
})
ok('Sidecars', sidecars.includes('--write-info-json') && sidecars.includes('--write-description'))
ok('Untertitel einbetten', sidecars.includes('--embed-subs'))
ok('Kapitel splitten', sidecars.includes('--split-chapters'))

/* ---------------- Fertiger Web-Befehl ---------------- */

const command = buildYtDlpCommand(request, settings)
// Die URL enthält `?` und wird deshalb in Anführungszeichen gesetzt.
const quotedUrl = `"${request.url}"`
ok('Beginnt mit yt-dlp', command.startsWith('yt-dlp --no-playlist'))
ok('Endet mit der URL', command.endsWith(quotedUrl))
ok('enthält -o', command.includes('-o "%(title)s [%(id)s].%(ext)s"'))
ok('kein Fortschritts-Template', !command.includes('--progress-template'))
ok(
  'eigene Argumente stehen vor der URL',
  buildYtDlpCommand(request, { ...settings, extraArgs: '--no-mtime' }).endsWith(
    `--no-mtime ${quotedUrl}`
  )
)
ok(
  'Kapitel-Vorlage im Befehl',
  buildYtDlpCommand(request, { ...settings, splitChapters: true }).includes(
    '-o "%(title)s [%(id)s] - %(section_number)02d - %(section_title)s.%(ext)s"'
  )
)

/* ---------------- Einstellungs-Validierung ---------------- */

const sanitized = sanitizeDownloadOptions(
  {
    audioBitrate: 999,
    videoCodec: 'hevc',
    maxFps: 144,
    sponsorBlock: 'zap',
    sponsorBlockCategories: ['sponsor', 'unbekannt', 'intro'],
    rateLimit: 'so schnell wie möglich',
    concurrentFragments: 7,
    proxy: 'kein Protokoll',
    extraArgs: '  --no-mtime  '
  },
  { ...settings, ...DOWNLOAD_OPTION_DEFAULTS }
)

check('ungültige Bitrate', sanitized.audioBitrate, DOWNLOAD_OPTION_DEFAULTS.audioBitrate)
check('ungültiger Codec', sanitized.videoCodec, DOWNLOAD_OPTION_DEFAULTS.videoCodec)
check('ungültige Framerate', sanitized.maxFps, DOWNLOAD_OPTION_DEFAULTS.maxFps)
check('ungültige SponsorBlock-Aktion', sanitized.sponsorBlock, 'off')
check('Kategorien gefiltert', sanitized.sponsorBlockCategories, ['sponsor', 'intro'])
check('ungültiges Tempo-Limit', sanitized.rateLimit, '')
check('ungültige Fragment-Anzahl', sanitized.concurrentFragments, DOWNLOAD_OPTION_DEFAULTS.concurrentFragments)
check('ungültiger Proxy', sanitized.proxy, '')
check('eigene Argumente getrimmt', sanitized.extraArgs, '--no-mtime')

const valid = sanitizeDownloadOptions(
  { audioBitrate: 256, rateLimit: '500K', proxy: 'http://127.0.0.1:8080', concurrentFragments: 16 },
  { ...settings, ...DOWNLOAD_OPTION_DEFAULTS }
)
check('gültige Bitrate', valid.audioBitrate, 256)
check('gültiges Tempo-Limit', valid.rateLimit, '500K')
check('gültiger Proxy', valid.proxy, 'http://127.0.0.1:8080')
check('gültige Fragment-Anzahl', valid.concurrentFragments, 16)

/* ---------------- Tempo-Standard & Migration (1.9.0) ---------------- */

check('Standard-Fragmente', DOWNLOAD_OPTION_DEFAULTS.concurrentFragments, 8)

const defaultArgs = buildOptionArgs(request, { ...settings, ...DOWNLOAD_OPTION_DEFAULTS })
ok(
  'Standard erzeugt --concurrent-fragments 8',
  defaultArgs.includes('--concurrent-fragments') &&
    defaultArgs[defaultArgs.indexOf('--concurrent-fragments') + 1] === '8'
)
const singleArg = buildOptionArgs(request, { ...settings, concurrentFragments: 1 })
ok('Fragmente 1 erzeugen kein Flag', !singleArg.includes('--concurrent-fragments'))

// Migration: alte settings.json/localStorage mit dem alten Default 1.
check(
  'Migration: alter Default 1 → 8',
  migrateDownloadOptions({ concurrentFragments: 1 }, { concurrentFragments: 1 }).concurrentFragments,
  8
)
check(
  'Migration: bereits migriert bleibt',
  migrateDownloadOptions({ concurrentFragments: 1, settingsRev: 2 }, { concurrentFragments: 1 })
    .concurrentFragments,
  1
)
check(
  'Migration: bewusst gewählte 4 bleibt',
  migrateDownloadOptions({ concurrentFragments: 4, settingsRev: 2 }, { concurrentFragments: 4 })
    .concurrentFragments,
  4
)
check(
  'Migration: fehlender Wert bleibt Standard',
  migrateDownloadOptions({}, { concurrentFragments: 8 }).concurrentFragments,
  8
)

rmSync(outDir, { recursive: true, force: true })

console.log(`check-args: ${passed} Prüfungen bestanden, ${failed} fehlgeschlagen.`)
process.exit(failed === 0 ? 0 : 1)
