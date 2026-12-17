import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * Checks all locale dictionaries against English (the default language).
 *
 * Verifies:
 * - every language in `src/shared/locales/languages.json` has a dictionary
 * - all dictionaries contain exactly the same keys as `en.json`
 * - no empty values, no U+FFFD replacement characters
 * - placeholders like `{count}` match the English source
 * - `Language` in `src/shared/types.ts` lists the same codes
 *
 * Usage: `npm run check:i18n` or `node scripts/check-i18n.mjs <code>`
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const localesDir = path.join(root, 'src', 'shared', 'locales')
const only = process.argv[2]

const languages = JSON.parse(fs.readFileSync(path.join(localesDir, 'languages.json'), 'utf8'))
const reference = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'))
const refKeys = Object.keys(reference)

let failed = 0
let passed = 0
function check (label, condition, detail = '') {
  if (condition) {
    passed += 1
    return
  }
  failed += 1
  console.error(`FAIL ${label}${detail ? ' - ' + detail : ''}`)
}

const placeholders = (value) =>
  [...String(value).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')

// Metadata / type sync (always checked)
const codes = languages.map((entry) => entry.code)
check('language codes are unique', new Set(codes).size === codes.length)
for (const entry of languages) {
  check(`language ${entry.code} has locale`, typeof entry.locale === 'string' && entry.locale.length > 0)
  check(`language ${entry.code} has native name`, typeof entry.nativeName === 'string' && entry.nativeName.length > 0)
}
const typesSource = fs.readFileSync(path.join(root, 'src', 'shared', 'types.ts'), 'utf8')
const typeMatch = typesSource.match(/export type Language =([\s\S]*?)export type /)
const typeCodes = typeMatch
  ? [...typeMatch[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort()
  : []
check(
  'Language type matches languages.json',
  JSON.stringify(typeCodes) === JSON.stringify([...codes].sort()),
  `types.ts: ${typeCodes.join(', ')} | languages.json: ${[...codes].sort().join(', ')}`
)

for (const entry of languages) {
  const code = entry.code
  if (only && code !== only) continue
  const file = path.join(localesDir, `${code}.json`)
  if (!fs.existsSync(file)) {
    check(`${code}.json exists`, false)
    continue
  }
  let dict
  try {
    dict = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    check(`${code}.json is valid JSON`, false, err.message)
    continue
  }
  const keys = Object.keys(dict)
  const missing = refKeys.filter((key) => !(key in dict))
  const extra = keys.filter((key) => !(key in reference))
  check(`${code}: same keys as en`, missing.length === 0 && extra.length === 0,
    `missing ${missing.length}${missing.length ? ' (' + missing.slice(0, 8).join(', ') + ')' : ''}, extra ${extra.length}${extra.length ? ' (' + extra.slice(0, 8).join(', ') + ')' : ''}`)
  let empty = 0
  let badPlaceholder = 0
  let badChars = 0
  const examples = []
  for (const key of refKeys) {
    if (!(key in dict)) continue
    const value = dict[key]
    if (typeof value !== 'string' || value.trim() === '') {
      empty += 1
      if (examples.length < 5) examples.push(`${key}=empty`)
      continue
    }
    if (value.includes('\uFFFD')) badChars += 1
    if (placeholders(value) !== placeholders(reference[key])) {
      badPlaceholder += 1
      if (examples.length < 5) examples.push(`${key}=placeholder(${placeholders(value)} vs ${placeholders(reference[key])})`)
    }
  }
  check(`${code}: no empty values`, empty === 0, `${empty}`)
  check(`${code}: placeholders match en`, badPlaceholder === 0, `${badPlaceholder}${examples.length ? ' e.g. ' + examples.join('; ') : ''}`)
  check(`${code}: no replacement characters`, badChars === 0, `${badChars}`)
}

if (only) {
  check(`unknown language code ${only}`, codes.includes(only))
}

if (failed > 0) {
  console.error(`check-i18n: ${failed} failed, ${passed} passed.`)
  process.exit(1)
}
console.log(`check-i18n: ${passed} checks passed (${languages.length} languages, ${refKeys.length} keys).`)
