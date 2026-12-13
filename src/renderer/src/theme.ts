import type { Accent, ThemeName } from '../../shared/types'

export type ResolvedTheme = 'dark' | 'light' | 'amoled'

export function resolveTheme (theme: ThemeName): ResolvedTheme {
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return theme
}

export function applyTheme (theme: ThemeName, accent: Accent): void {
  const root = document.documentElement
  root.dataset.theme = resolveTheme(theme)
  root.dataset.accent = accent
}

export const ACCENT_COLORS: Record<Accent, [string, string]> = {
  red: ['#ff3b5c', '#ff7a45'],
  blue: ['#3b82f6', '#22d3ee'],
  violet: ['#8b5cf6', '#d946ef'],
  green: ['#22c55e', '#84cc16'],
  pink: ['#ec4899', '#f472b6']
}
