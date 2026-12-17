import type { Language } from './types'
import languages from './locales/languages.json'
import de from './locales/de.json'
import en from './locales/en.json'
import es from './locales/es.json'
import fr from './locales/fr.json'
import it from './locales/it.json'
import nl from './locales/nl.json'
import pl from './locales/pl.json'
import pt from './locales/pt.json'
import ru from './locales/ru.json'
import tr from './locales/tr.json'
import ja from './locales/ja.json'
import zh from './locales/zh.json'

export interface LanguageInfo {
  code: Language
  locale: string
  nativeName: string
}

/** All selectable UI languages, in the order shown in the settings dialog. */
export const LANGUAGES: readonly LanguageInfo[] = languages as LanguageInfo[]

/** New installations start in English unless the user picks another language. */
export const DEFAULT_LANGUAGE: Language = 'en'

export const LANGUAGE_CODES: Language[] = LANGUAGES.map((entry) => entry.code)

const dictionaries: Record<Language, Record<string, string>> = {
  de,
  en,
  es,
  fr,
  it,
  nl,
  pl,
  pt,
  ru,
  tr,
  ja,
  zh
}

/** BCP 47 locale for number/date formatting of a UI language. */
export function localeFor (lang: Language): string {
  return LANGUAGES.find((entry) => entry.code === lang)?.locale ?? 'en-US'
}

export type TFn = (key: string, vars?: Record<string, string | number>) => string

export function translate (
  lang: Language,
  key: string,
  vars?: Record<string, string | number>
): string {
  // English is the default and fallback language; German remains a second
  // fallback for very old keys that were never translated to English.
  const raw = dictionaries[lang]?.[key] ?? dictionaries.en[key] ?? dictionaries.de[key] ?? key
  if (!vars) return raw
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}

export function createT (lang: Language): TFn {
  return (key, vars) => translate(lang, key, vars)
}
