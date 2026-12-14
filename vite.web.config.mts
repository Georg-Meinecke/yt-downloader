import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const rendererDir = path.join(rootDir, 'src/renderer')
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
  version: string
}

/**
 * Sorgt dafür, dass der Web-Build als `index.html` (Einstiegspunkt von GitHub
 * Pages) liegt und das App-Icon als Favicon mitgeliefert wird.
 */
function webBuild (): Plugin {
  return {
    name: 'yt-web-build',
    generateBundle () {
      this.emitFile({
        type: 'asset',
        fileName: 'icon.png',
        source: fs.readFileSync(path.join(rootDir, 'build/icon.png'))
      })
    },
    closeBundle () {
      // GitHub Pages und `vite preview` erwarten `index.html` am Einstiegspunkt.
      const from = path.join(rootDir, 'dist-web', 'web.html')
      const to = path.join(rootDir, 'dist-web', 'index.html')
      if (fs.existsSync(from)) fs.renameSync(from, to)
    }
  }
}

/**
 * Baut die reine Web-Version für GitHub Pages.
 *
 * Anders als der Electron-Build existiert hier kein Hauptprozess: die
 * Renderer-Oberfläche läuft mit dem Web-Adapter (oEmbed + localStorage).
 */
export default defineConfig({
  root: rendererDir,
  // Projekt-Seite: https://<user>.github.io/yt-downloader/
  base: '/yt-downloader/',
  plugins: [react(), webBuild()],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version)
  },
  build: {
    outDir: path.join(rootDir, 'dist-web'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: path.join(rendererDir, 'web.html')
    }
  },
  server: {
    port: 5174
  }
})
