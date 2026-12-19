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
const entries = [
  'command.ts',
  'args.ts',
  'format.ts',
  'types.ts',
  'download-options.ts',
  'profile.ts',
  'archive.ts',
  'url.ts',
  'frames.ts'
]
const outDir = mkdtempSync(path.join(os.tmpdir(), 'yt-args-'))
// Main-process builder (uses buildDownloadArgs for the resume flags).
const mainOutDir = mkdtempSync(path.join(os.tmpdir(), 'yt-main-'))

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
  execSync(
    [
      'npx tsc',
      'src/main/ytdlp.ts',
      '--ignoreConfig',
      '--outDir', `"${mainOutDir}"`,
      '--module commonjs',
      '--target es2022',
      '--esModuleInterop',
      '--skipLibCheck',
      '--strict',
      '--types', 'node'
    ].join(' '),
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], shell: true }
  )
} catch (err) {
  console.error(String(err.stdout ?? ''))
  console.error(String(err.stderr ?? err.message))
  rmSync(outDir, { recursive: true, force: true })
  rmSync(mainOutDir, { recursive: true, force: true })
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
const {
  sanitizeDownloadOptions,
  migrateDownloadOptions,
  DOWNLOAD_OPTION_DEFAULTS,
  SETTINGS_REV
} = require(path.join(outDir, 'download-options.js'))
const {
  archiveToken,
  archiveEntry,
  archiveEntries,
  archiveKind,
  archiveMatchKind,
  archivedTokens
} = require(
  path.join(outDir, 'archive.js')
)
const { canonicalUrlKey, parseUrlList } = require(path.join(outDir, 'url.js'))
const {
  profileFromSettings,
  sanitizePresets,
  sanitizeSubtitleLangs,
  builtinPresets,
  allPresets,
  presetMatches
} = require(path.join(outDir, 'profile.js'))
const { buildDownloadArgs } = require(path.join(mainOutDir, 'main', 'ytdlp.js'))
const {
  frameSequencePattern,
  frameEntryName,
  framesZipName,
  framesZipNameWithCounter,
  wantsFrames
} = require(path.join(outDir, 'frames.js'))

const settings = {
  filenameTemplate: '%(title)s [%(id)s].%(ext)s',
  cookiesBrowser: 'chrome',
  embedMeta: true,
  embedThumbnail: false,
  saveThumbnail: false,
  thumbnailFormat: 'jpg',
  subtitleLangs: ['de', 'de-de'],
  includeAutoSubs: true,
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

check('Untertitel-Sprachenliste', subtitleLanguages(['de', 'en', 'pt-br']), 'de,en,pt-br')
check('Untertitel-Sprachen leer', subtitleLanguages([]), '')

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
  migrateDownloadOptions({ concurrentFragments: 1, settingsRev: SETTINGS_REV }, { concurrentFragments: 1 })
    .concurrentFragments,
  1
)
check(
  'Migration: bewusst gewählte 4 bleibt',
  migrateDownloadOptions({ concurrentFragments: 4, settingsRev: SETTINGS_REV }, { concurrentFragments: 4 })
    .concurrentFragments,
  4
)
check(
  'Migration: fehlender Wert bleibt Standard',
  migrateDownloadOptions({}, { concurrentFragments: 8 }).concurrentFragments,
  8
)

/* ---------------- Untertitel-Sprachen & Migration (1.10.0) ---------------- */

check('Standard-Untertitel leer', DOWNLOAD_OPTION_DEFAULTS.subtitleLangs, [])
check('Standard includeAutoSubs', DOWNLOAD_OPTION_DEFAULTS.includeAutoSubs, true)
check(
  'Migration Rev 3: de → de, de-de',
  migrateDownloadOptions({ subtitles: 'de', settingsRev: 2 }, { subtitleLangs: [] }).subtitleLangs,
  ['de', 'de-de']
)
check(
  'Migration Rev 3: en → en, en-us',
  migrateDownloadOptions({ subtitles: 'en', settingsRev: 2 }, { subtitleLangs: [] }).subtitleLangs,
  ['en', 'en-us']
)
check(
  'Migration Rev 3: both → 4 Codes',
  migrateDownloadOptions({ subtitles: 'both', settingsRev: 2 }, { subtitleLangs: [] }).subtitleLangs,
  ['de', 'de-de', 'en', 'en-us']
)
check(
  'Migration Rev 3: none → leer',
  migrateDownloadOptions({ subtitles: 'none', settingsRev: 2 }, { subtitleLangs: ['de'] })
    .subtitleLangs,
  []
)
check(
  'Migration Rev 3: bereits migriert bleibt',
  migrateDownloadOptions({ subtitleLangs: ['es'], settingsRev: 3 }, { subtitleLangs: ['es'] })
    .subtitleLangs,
  ['es']
)
check(
  'Untertitel-Codes bereinigt',
  sanitizeDownloadOptions(
    { subtitleLangs: ['DE', 'kein code', 'pt-br', 'de', 7] },
    { ...settings, ...DOWNLOAD_OPTION_DEFAULTS }
  ).subtitleLangs,
  ['de', 'pt-br']
)
const autoOff = buildOptionArgs(request, { ...settings, includeAutoSubs: false })
ok('ohne Auto-Untertitel kein --write-auto-subs', !autoOff.includes('--write-auto-subs'))
ok('mit Auto-Untertiteln --write-auto-subs', optionArgs.includes('--write-auto-subs'))
ok(
  'Untertitel-Sprachen in den Argumenten',
  optionArgs[optionArgs.indexOf('--sub-langs') + 1] === 'de,de-de'
)
const noSubs = buildOptionArgs(request, { ...settings, subtitleLangs: [] })
ok('keine Sprachen → keine Untertitel-Flags', !noSubs.includes('--write-subs'))
check('sanitizeSubtitleLangs begrenzt', sanitizeSubtitleLangs(['de', 'de']), ['de'])

/* ---------------- Frames-ZIP (Benennung) ---------------- */

check('Frame-Muster JPG', frameSequencePattern('jpg'), '%08d.jpg')
check('Frame-Muster PNG', frameSequencePattern('png'), '%08d.png')
check('Frame-Eintrag 1', frameEntryName(1, 'jpg'), 'frames/00000001.jpg')
check('Frame-Eintrag 123456', frameEntryName(123456, 'png'), 'frames/00123456.png')
check('Frames-ZIP-Name', framesZipName('Video [id]'), 'Video [id] - Frames.zip')
check('Frames-ZIP-Name ohne Kollision', framesZipNameWithCounter('Video [id]', 1), 'Video [id] - Frames.zip')
check('Frames-ZIP-Name Kollision', framesZipNameWithCounter('Video [id]', 2), 'Video [id] - Frames (2).zip')
const framesReq = { ...request, mode: 'video', framesZip: true, framesFormat: 'png' }
const framesAudioReq = { ...request, mode: 'audio', framesZip: true }
const framesBundleReq = { ...request, mode: 'both', framesZip: true, bundle: { zip: true, thumbnailFormat: 'jpg' } }
const framesSplitReq = { ...request, mode: 'video', framesZip: true, profile: { splitChapters: true } }
check('Frames-ZIP nur bei Video/Both', wantsFrames(framesReq), true)
check('Frames-ZIP nicht bei Audio', wantsFrames(framesAudioReq), false)
check('Frames-ZIP nicht bei Bundle', wantsFrames(framesBundleReq), false)
check('Frames-ZIP nicht bei Kapitel-Split', wantsFrames(framesSplitReq), false)

/* ---------------- URL-Helfer (Batch & Archiv) ---------------- */

check('yt:watch-Kurzform', canonicalUrlKey('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'yt:dQw4w9WgXcQ')
check(
  'yt:watch mit Tracking-Parametern gleich',
  canonicalUrlKey('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s&feature=share'),
  'yt:dQw4w9WgXcQ'
)
check(
  'Nicht-YouTube ohne Tracking',
  canonicalUrlKey('https://www.example.com/video?id=5&utm_source=x'),
  'url:example.com/video?id=5'
)
check(
  'Batch-Liste: Zeilen, Komma, ohne Protokoll, dedupliziert',
  parseUrlList(
    'https://youtu.be/dQw4w9WgXcQ\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ, youtu.be/abcdefghijk\nkein link'
  ),
  ['https://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/abcdefghijk']
)

/* ---------------- Download-Archiv ---------------- */

const videoReq = { ...request, mode: 'video', videoContainer: 'mp4', quality: 1080 }
const audioReq = {
  ...request,
  mode: 'audio',
  audioFormat: 'mp3',
  profile: { audioBitrate: 320 }
}
const bundleReq = {
  ...request,
  bundle: { zip: true, thumbnailFormat: 'jpg' }
}
check('Archiv-Art Video', archiveKind(videoReq), 'video:mp4:1080')
check('Archiv-Art Audio mit Bitrate', archiveKind(audioReq), 'audio:mp3:320')
check('Archiv-Art Bundle', archiveKind(bundleReq), 'bundle:zip')
check(
  'Archiv-Token Video',
  archiveToken(videoReq),
  'yt:dQw4w9WgXcQ|video:mp4:1080'
)
const storedEntries = [archiveEntry(videoReq), archiveEntry(bundleReq)].filter(Boolean)
check(
  'Archiv: gleiche Art vorhanden',
  archivedTokens(storedEntries, [videoReq]),
  ['yt:dQw4w9WgXcQ|video:mp4:1080']
)
check(
  'Archiv: andere Art blockiert nicht',
  archivedTokens(storedEntries, [audioReq]),
  []
)
check(
  'Archiv: doppelte Anfragen einmal',
  archivedTokens(storedEntries, [videoReq, videoReq]),
  ['yt:dQw4w9WgXcQ|video:mp4:1080']
)
check('Archiv-Art Frames', archiveMatchKind(framesReq), 'video:mp4:1080:frames')
check('Archiv-Token Frames', archiveToken({ ...videoReq, framesZip: true }), 'yt:dQw4w9WgXcQ|video:mp4:1080:frames')
check('Archiv: Video blockiert Frames nicht', archivedTokens(storedEntries, [framesReq]), [])
check(
  'Archiv: Frames-Einträge speichern Haupt- und Frames-Art',
  archiveEntries({ ...videoReq, framesZip: true }).map((entry) => entry.kind),
  ['video:mp4:1080', 'video:mp4:1080:frames']
)
const framesArchive = [...storedEntries, ...archiveEntries({ ...videoReq, framesZip: true })]
check(
  'Archiv: Frames vorhanden blockiert Frames',
  archivedTokens(framesArchive, [framesReq]),
  ['yt:dQw4w9WgXcQ|video:mp4:1080:frames']
)
check(
  'Archiv: Frames vorhanden blockiert auch normales Video',
  archivedTokens(framesArchive, [videoReq]),
  ['yt:dQw4w9WgXcQ|video:mp4:1080']
)
check(
  'Archiv: Audio bleibt trotz Frames-Eintrag frei',
  archivedTokens(framesArchive, [audioReq]),
  []
)

/* ---------------- Presets (Smart Mode) ---------------- */

const presets = builtinPresets()
check('fünf Built-in-Presets', presets.length, 5)
ok('Built-ins haben i18n-Schlüssel', presets.every((preset) => Boolean(preset.nameKey)))
ok(
  'Built-in-IDs eindeutig',
  new Set(presets.map((preset) => preset.id)).size === presets.length
)
const cleanedPresets = sanitizePresets([
  { id: 'custom-1', name: '  Mein Test  ', mode: 'audio', quality: 99999, profile: { subtitleLangs: ['es'] } },
  { id: 'custom-1', name: 'Doppelt', mode: 'video' },
  { id: 'x', name: '   ' }
])
check('Presets bereinigt', cleanedPresets.length, 1)
check('Preset-Name getrimmt', cleanedPresets[0].name, 'Mein Test')
check('Preset-Qualität begrenzt', cleanedPresets[0].quality, 4320)
check('Preset-Profil Untertitel', cleanedPresets[0].profile.subtitleLangs, ['es'])
const snapshot = profileFromSettings(settings)
check('Profil-Schnappschuss Untertitel', snapshot.subtitleLangs, ['de', 'de-de'])
check('Profil-Schnappschuss Bitrate', snapshot.audioBitrate, 192)
const uiMatch = {
  mode: 'video',
  quality: 1080,
  videoContainer: 'mp4',
  audioFormat: 'mp3',
  bothContainer: 'mkv',
  embedThumbnail: false,
  zip: false
}
const builtinVideo = presets.find((preset) => preset.id === 'builtin-video-1080')
ok('Preset passt zur Auswahl', presetMatches(builtinVideo, uiMatch, builtinVideo.profile))
ok(
  'Preset passt nicht bei anderer Qualität',
  !presetMatches(builtinVideo, { ...uiMatch, quality: 720 }, builtinVideo.profile)
)
check('allPresets: Built-ins zuerst', allPresets(cleanedPresets).length, 6)

/* ---------------- Pause/Fortsetzen-Argumente ---------------- */

const fakeBins = {
  ytDlp: 'yt-dlp',
  ffmpeg: 'ffmpeg',
  ffprobe: 'ffprobe',
  deno: 'deno-not-there',
  binDir: outDir
}
const freshArgs = buildDownloadArgs(request, outDir, fakeBins, settings)
ok(
  'frischer Download überschreibt',
  freshArgs.includes('--force-overwrites') && !freshArgs.includes('--continue')
)
ok('Download-Argumente protokollieren (--no-quiet)', freshArgs.includes('--no-quiet'))
const resumeArgs = buildDownloadArgs(request, outDir, fakeBins, settings, undefined, true)
ok(
  'Fortsetzen lädt weiter statt zu überschreiben',
  resumeArgs.includes('--continue') && !resumeArgs.includes('--force-overwrites')
)

rmSync(outDir, { recursive: true, force: true })
rmSync(mainOutDir, { recursive: true, force: true })

console.log(`check-args: ${passed} Prüfungen bestanden, ${failed} fehlgeschlagen.`)
process.exit(failed === 0 ? 0 : 1)
