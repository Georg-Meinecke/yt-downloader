#!/usr/bin/env node
/**
 * electron-builder-Hook: die macOS-App ad-hoc signieren.
 *
 * Ohne Apple-Entwickler-Zertifikat gibt es kein echtes Signieren und keine
 * Notarisierung. Auf Apple Silicon muss die Anwendung aber signiert sein,
 * damit sie überhaupt startet – deshalb wird hier mit `codesign --sign -`
 * (ad-hoc, nur lokal gültig) signiert und anschließend geprüft.
 *
 * Nutzer öffnen die App per Rechtsklick → „Öffnen“ (siehe README).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export default async function afterPack (context) {
  if (context.electronPlatformName !== 'darwin') return

  const appPath = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`
  )
  if (!fs.existsSync(appPath)) {
    throw new Error(`App-Bundle nicht gefunden: ${appPath}`)
  }

  console.log(`  • ad-hoc signing ${appPath}`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
    stdio: 'inherit'
  })
  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], {
    stdio: 'inherit'
  })
}
