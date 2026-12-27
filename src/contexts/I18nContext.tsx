import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { UI_DICT, type Translations } from '../lib/i18n';
import type { UILanguage } from '../types/guion';

interface I18nContextValue {
  lang: UILanguage;
  setLang: (next: UILanguage) => void;
  t: Translations;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'es',
  setLang: () => undefined,
  t: UI_DICT.es,
});

export function I18nProvider({
  lang,
  setLang,
  children,
}: {
  lang: UILanguage;
  setLang: (next: UILanguage) => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t: UI_DICT[lang],
    }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
