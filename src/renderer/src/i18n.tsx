import { createContext, useContext } from 'react'
import { createT, type TFn } from '../../shared/i18n'
import type { Language } from '../../shared/types'

interface I18nValue {
  lang: Language
  t: TFn
}

export const I18nContext = createContext<I18nValue>({ lang: 'en', t: createT('en') })

export function useI18n (): I18nValue {
  return useContext(I18nContext)
}
