import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { TRANSLATIONS, CATEGORY_BN, CATEGORY_BANNER_BN, STATUS_BN } from '../data/translations.js';

const STORAGE_KEY = 'techvault_lang';
const LanguageContext = createContext(null);

function getInitialLang() {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'bn' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'en';
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(getInitialLang);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.setAttribute('data-lang', lang);
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    const normalized = nextLang === 'bn' ? 'bn' : 'en';
    setLangState(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next = prev === 'bn' ? 'en' : 'bn';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const t = useCallback(
    (key, fallback) => {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
      if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
      if (Object.prototype.hasOwnProperty.call(TRANSLATIONS.en, key)) return TRANSLATIONS.en[key];
      return fallback !== undefined ? fallback : key;
    },
    [lang]
  );

  const catName = useCallback(
    (slug, fallback) => (lang === 'bn' && CATEGORY_BN[slug] ? CATEGORY_BN[slug] : fallback),
    [lang]
  );

  const catBanner = useCallback(
    (cat) => {
      if (!cat) return { title: '', subtitle: '' };
      if (lang === 'bn' && CATEGORY_BANNER_BN[cat.slug]) {
        return CATEGORY_BANNER_BN[cat.slug];
      }
      return {
        title: cat.bannerTitle || cat.name,
        subtitle: cat.bannerSubtitle || cat.description,
      };
    },
    [lang]
  );

  const statusLabel = useCallback(
    (status) => (lang === 'bn' && STATUS_BN[status] ? STATUS_BN[status] : status),
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        isBn: lang === 'bn',
        setLang,
        toggleLang,
        t,
        catName,
        catBanner,
        statusLabel,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
