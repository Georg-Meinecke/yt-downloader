import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * Baut einen neuen NSIS-Installer und veröffentlicht ihn im App-Update-Ordner.
 *
 * Ablauf:
 *   1. Version in package.json erhöhen (standardmäßig Patch)
 *   2. `npm run build` + electron-builder (nur NSIS)
 *   3. dist/latest.json + %APPDATA%\yt-downloader\updates\latest.json schreiben
 *   4. optional mit `--github`: GitHub-Release anlegen und Installer, Portable,
 *      latest.json und SHA256SUMS.txt als Assets hochladen
 *
 * Die installierte App liest latest.json, vergleicht die Version und installiert
 * das Update still im Hintergrund (`--updated /S --force-run`).
 *
 * Aufruf:
 *   npm run release                Patch-Version erhöhen und veröffentlichen
 *   npm run release -- --minor     Minor-Version erhöhen
 *   npm run release -- --major     Major-Version erhöhen
 *   npm run release -- --no-bump   Aktuelle Version neu bauen/veröffentlichen
 *   npm run release -- --skip-build Nur latest.json aus vorhandenem Setup schreiben
 *   npm run release -- --portable  Zusätzlich die portable EXE bauen
 *   npm run release -- --github    GitHub-Release anlegen und Assets hochladen
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const noBump = args.has('--no-bump')
const skipBuild = args.has('--skip-build')
const major = args.has('--major')
const minor = args.has('--minor')
const portable = args.has('--portable')
const github = args.has('--github')

const pkgPath = path.join(root, 'package.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
const previousVersion = pkg.version
let version = previousVersion

if (!noBump) {
  const [maj, min, patch] = previousVersion.split('.').map((part) => Number.parseInt(part, 10) || 0)
  if (major) version = `${maj + 1}.0.0`
  else if (minor) version = `${maj}.${min + 1}.0`
  else version = `${maj}.${min}.${patch + 1}`

  pkg.version = version
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  console.log(`\nVersion: ${previousVersion} → ${version}\n`)
}

function restoreVersion () {
  if (noBump) return
  const current = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  current.version = previousVersion
  fs.writeFileSync(pkgPath, `${JSON.stringify(current, null, 2)}\n`, 'utf8')
  console.log(`Version zurückgesetzt auf ${previousVersion}.`)
}

function sha512 (file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha512')
    const stream = fs.createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()))
  })
}

function sha256 (file) {
  const hash = createHash('sha256')
  hash.update(fs.readFileSync(file))
  return hash.digest('hex').toLowerCase()
}

try {
  if (!skipBuild) {
    console.log('Baue Renderer/Main …')
    execSync('npm run build', { cwd: root, stdio: 'inherit' })
    console.log('\nErstelle Installer …')
    execSync(`npx electron-builder --win nsis${portable ? ' portable' : ''}`, {
      cwd: root,
      stdio: 'inherit'
    })
  }

  const setupName = `YT-Downloader-${version}-setup.exe`
  const setupPath = path.join(root, 'dist', setupName)
  if (!fs.existsSync(setupPath)) {
    throw new Error(`Installer nicht gefunden: ${setupPath}`)
  }

  const stat = fs.statSync(setupPath)
  const digest = await sha512(setupPath)
  // Öffentlicher Feed (GitHub): nur Dateiname relativ zur Update-Quelle.
  const feed = {
    version,
    file: setupName,
    size: stat.size,
    sha512: digest,
    releasedAt: Date.now(),
    notes: pkg.description ?? ''
  }

  const feedJson = `${JSON.stringify(feed, null, 2)}\n`
  const distFeed = path.join(root, 'dist', 'latest.json')
  fs.writeFileSync(distFeed, feedJson, 'utf8')

  // Lokaler Feed: absolute Pfadangabe, damit der Installer auch aus einem
  // anderen Ordner als dem Update-Ordner gestartet werden kann.
  const appData = process.env.APPDATA || path.join(process.env.USERPROFILE ?? root, 'AppData', 'Roaming')
  const updatesDir = path.join(appData, 'yt-downloader', 'updates')
  fs.mkdirSync(updatesDir, { recursive: true })
  const localFeed = `${JSON.stringify({ ...feed, path: setupPath }, null, 2)}\n`
  fs.writeFileSync(path.join(updatesDir, 'latest.json'), localFeed, 'utf8')

  // Alte Installer aufräumen, damit dist/ nicht unbegrenzt wächst (die letzten 3 bleiben).
  const distDir = path.join(root, 'dist')
  const oldSetups = fs
    .readdirSync(distDir)
    .filter((name) => /^YT-Downloader-.*-setup\.exe$/.test(name))
    .map((name) => ({ name, mtime: fs.statSync(path.join(distDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
  for (const old of oldSetups.slice(3)) {
    for (const suffix of ['', '.blockmap']) {
      const file = path.join(distDir, `${old.name}${suffix}`)
      if (fs.existsSync(file)) fs.rmSync(file, { force: true })
    }
  }

  const oldPortables = fs
    .readdirSync(distDir)
    .filter((name) => /^YT-Downloader-.*-portable\.exe$/.test(name))
    .map((name) => ({ name, mtime: fs.statSync(path.join(distDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
  for (const old of oldPortables.slice(1)) {
    fs.rmSync(path.join(distDir, old.name), { force: true })
  }

  if (github) {
    console.log('\nErstelle GitHub-Release …')
    const tagName = `v${version}`
    const portablePath = path.join(root, 'dist', `YT-Downloader-${version}-portable.exe`)
    const assets = [setupPath, distFeed]
    if (fs.existsSync(portablePath)) assets.push(portablePath)

    const sums = assets.map((file) => `${sha256(file)} *${path.basename(file)}`)
    const sumsPath = path.join(root, 'dist', 'SHA256SUMS.txt')
    fs.writeFileSync(sumsPath, `${sums.join('\n')}\n`, 'utf8')
    assets.push(sumsPath)

    const assetArgs = assets.map((file) => `"${file}"`).join(' ')
    const createCmd =
      `gh release create "${tagName}" ${assetArgs} ` +
      `--title "${tagName}" --notes "YT Downloader ${version}" --verify-tag`
    try {
      execSync(createCmd, { cwd: root, stdio: 'inherit', env: process.env })
    } catch {
      // Release existiert bereits (z. B. erneuter Push): Assets überschreiben.
      execSync(`gh release upload "${tagName}" ${assetArgs} --clobber`, {
        cwd: root,
        stdio: 'inherit',
        env: process.env
      })
    }
  }

  console.log('\nUpdate veröffentlicht:')
  console.log(`  Version: ${version}`)
  console.log(`  Setup:   ${setupPath}`)
  console.log(`  Größe:   ${(stat.size / (1024 * 1024)).toFixed(1)} MB`)
  console.log(`  Quelle:  ${updatesDir}`)
  console.log('\nEine laufende Installation erkennt das Update innerhalb von etwa einer Minute')
  console.log('und installiert es automatisch (bzw. nach Abschluss laufender Aufgaben).\n')
} catch (err) {
  restoreVersion()
  console.error(`\nRelease fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}\n`)
  process.exitCode = 1
}
