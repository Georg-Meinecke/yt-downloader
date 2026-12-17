import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * Baut die Pakete DER LAUFENDEN Plattform und schreibt ein Update-Fragment.
 *
 * Ablauf:
 *   1. Version in package.json und package-lock.json erhöhen (standardmäßig Patch)
 *   2. `npm run icon` + `npm run build` + electron-builder
 *   3. dist/feed-<platform>-<arch>.json schreiben (Fragment für latest.json)
 *   4. lokal: Update-Ordner mit latest.json füllen (für Update-Tests)
 *   5. optional mit `--github`: scripts/assemble-release.mjs starten, das
 *      alle Fragmente zu latest.json zusammenführt und das Release pflegt
 *
 * Windows baut NSIS (+ optional Portable), macOS DMG/ZIP, Linux AppImage/deb.
 * Der vollständige Update-Feed entsteht in der CI (alle Plattformen) über
 * `node scripts/assemble-release.mjs --github`.
 *
 * Aufruf:
 *   npm run release                Patch-Version erhöhen und veröffentlichen
 *   npm run release -- --minor     Minor-Version erhöhen
 *   npm run release -- --major     Major-Version erhöhen
 *   npm run release -- --no-bump   Aktuelle Version neu bauen/veröffentlichen
 *   npm run release -- --skip-build Nur Fragment aus vorhandenen Paketen schreiben
 *   npm run release -- --portable  Zusätzlich die portable EXE bauen (Windows)
 *   npm run release -- --github    GitHub-Release anlegen/ergänzen
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const noBump = args.has('--no-bump')
const skipBuild = args.has('--skip-build')
const major = args.has('--major')
const minor = args.has('--minor')
const portable = args.has('--portable')
const github = args.has('--github')

const platform = process.platform
const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
const platformKey = `${platform}-${arch}`

const pkgPath = path.join(root, 'package.json')
const lockPath = path.join(root, 'package-lock.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
const previousVersion = pkg.version
let previousLock = null
let version = previousVersion

if (!noBump) {
  const [maj, min, patch] = previousVersion.split('.').map((part) => Number.parseInt(part, 10) || 0)
  if (major) version = `${maj + 1}.0.0`
  else if (minor) version = `${maj}.${min + 1}.0`
  else version = `${maj}.${min}.${patch + 1}`

  pkg.version = version
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  if (fs.existsSync(lockPath)) {
    previousLock = fs.readFileSync(lockPath, 'utf8')
    try {
      const lock = JSON.parse(previousLock)
      lock.version = version
      if (lock.packages && typeof lock.packages === 'object' && lock.packages['']) {
        lock.packages[''].version = version
      }
      fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8')
    } catch (err) {
      console.warn(`package-lock.json konnte nicht aktualisiert werden: ${err.message}`)
    }
  }
  console.log(`\nVersion: ${previousVersion} → ${version}\n`)
}

function restoreVersion () {
  if (noBump) return
  const current = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
  current.version = previousVersion
  fs.writeFileSync(pkgPath, `${JSON.stringify(current, null, 2)}\n`, 'utf8')
  if (previousLock !== null) {
    try {
      fs.writeFileSync(lockPath, previousLock, 'utf8')
    } catch {
      /* Lockfile unverändert lassen */
    }
  }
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

/** Installations- bzw. Datenordner der App (für den lokalen Update-Test). */
function userDataDir () {
  if (platform === 'win32') {
    const appData = process.env.APPDATA || path.join(process.env.USERPROFILE ?? root, 'AppData', 'Roaming')
    return path.join(appData, 'yt-downloader')
  }
  if (platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'yt-downloader')
  }
  const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(config, 'yt-downloader')
}

/** Alle Pakete dieser Plattform für die gegebene Version. */
function collectAssets (version) {
  const distDir = path.join(root, 'dist')
  const prefix = `YT-Downloader-${version}`
  const patterns =
    platform === 'win32'
      ? [/\.exe$/]
      : platform === 'darwin'
        ? [/\.(dmg|zip)$/]
        : [/\.(AppImage|deb)$/]
  return fs
    .readdirSync(distDir)
    .filter((name) => name.startsWith(prefix))
    .filter((name) => patterns.some((pattern) => pattern.test(name)))
    .filter((name) => !name.endsWith('.blockmap'))
    .sort()
}

/** Die Datei, die der Update-Loader dieser Plattform installiert. */
function primaryAsset (version, assets) {
  if (platform === 'win32') {
    const name = `YT-Downloader-${version}-setup.exe`
    return assets.includes(name) ? { name, kind: 'silent' } : null
  }
  // electron-builder schreibt Architektur-Namen je Ziel anders
  // (dmg: x64/arm64, AppImage: x86_64/arm64, deb: amd64/arm64).
  const extension = platform === 'darwin' ? '.dmg' : '.AppImage'
  const candidates = assets.filter((name) => name.endsWith(extension))
  const exact = candidates.find((name) => name.includes(`-${arch}`)) ?? candidates[0]
  if (!exact) return null
  return { name: exact, kind: platform === 'darwin' ? 'dmg' : 'appimage' }
}

/** Räumt alte Pakete, damit dist/ nicht unbegrenzt wächst. */
function cleanup (version) {
  const distDir = path.join(root, 'dist')
  for (const name of fs.readdirSync(distDir)) {
    if (name.startsWith('YT-Downloader-') && !name.includes(`-${version}-`)) {
      fs.rmSync(path.join(distDir, name), { force: true })
    }
    if (name.startsWith('feed-') && name.endsWith('.json')) {
      try {
        const fragment = JSON.parse(fs.readFileSync(path.join(distDir, name), 'utf8'))
        if (fragment.version !== version) fs.rmSync(path.join(distDir, name), { force: true })
      } catch {
        fs.rmSync(path.join(distDir, name), { force: true })
      }
    }
  }
}

try {
  if (!skipBuild) {
    console.log('Baue Icons, Renderer/Main …')
    execSync('npm run icon', { cwd: root, stdio: 'inherit' })
    execSync('npm run build', { cwd: root, stdio: 'inherit' })

    const targets =
      platform === 'win32'
        ? `--win nsis${portable ? ' portable' : ''}`
        : platform === 'darwin'
          ? '--mac'
          : '--linux'
    console.log(`\nErstelle Pakete (${platform}/${arch}) …`)
    execSync(`npx electron-builder ${targets}`, { cwd: root, stdio: 'inherit' })
  }

  const distDir = path.join(root, 'dist')
  const assets = collectAssets(version)
  if (assets.length === 0) {
    throw new Error(`Keine Pakete für ${version} in dist/ gefunden.`)
  }

  const primary = primaryAsset(version, assets)
  if (!primary) {
    throw new Error(`Update-Paket für ${platformKey} fehlt (${version}).`)
  }

  const primaryPath = path.join(distDir, primary.name)
  const fragment = {
    key: platformKey,
    platform,
    arch,
    version,
    kind: primary.kind,
    file: primary.name,
    size: fs.statSync(primaryPath).size,
    sha512: await sha512(primaryPath),
    assets,
    builtAt: Date.now()
  }

  const fragmentPath = path.join(distDir, `feed-${platformKey}.json`)
  fs.writeFileSync(fragmentPath, `${JSON.stringify(fragment, null, 2)}\n`, 'utf8')
  console.log(`\nFragment: ${path.relative(root, fragmentPath)}`)
  console.log(`  Primärpaket: ${primary.name} (${(fragment.size / (1024 * 1024)).toFixed(1)} MB)`)

  // Lokaler Update-Ordner: absoluter Pfad, damit der Update-Test auch aus
  // einem anderen Ordner heraus funktioniert.
  const updatesDir = path.join(userDataDir(), 'updates')
  fs.mkdirSync(updatesDir, { recursive: true })
  const localFeed = {
    version,
    file: primary.name,
    path: primaryPath,
    size: fragment.size,
    sha512: fragment.sha512,
    releasedAt: Date.now(),
    notes: pkg.description ?? '',
    // Auch lokal im neuen Format testen; `path` bleibt für absolute Wege.
    platforms: {
      [platformKey]: {
        kind: primary.kind,
        file: primary.name,
        path: primaryPath,
        size: fragment.size,
        sha512: fragment.sha512
      }
    }
  }
  fs.writeFileSync(
    path.join(updatesDir, 'latest.json'),
    `${JSON.stringify(localFeed, null, 2)}\n`,
    'utf8'
  )
  console.log(`  Update-Ordner: ${updatesDir}`)

  cleanup(version)

  if (github) {
    console.log('\nVeröffentliche auf GitHub …')
    execSync('node scripts/assemble-release.mjs --github', {
      cwd: root,
      stdio: 'inherit',
      env: process.env
    })
  }

  console.log('\nUpdate-Fragment geschrieben:')
  console.log(`  Version: ${version}`)
  console.log(`  Plattform: ${platformKey}`)
  console.log(`  Pakete: ${assets.join(', ')}`)
  console.log('\nDer Feed für alle Plattformen entsteht mit')
  console.log('  node scripts/assemble-release.mjs --github\n')
} catch (err) {
  restoreVersion()
  console.error(`\nRelease fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}\n`)
  process.exitCode = 1
}
