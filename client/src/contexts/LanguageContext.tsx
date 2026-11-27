/** Global, local-only Chinese script presentation. React/app data remains original. */
import { createContext, useContext, useState, useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { isLanguage, LANGUAGE_CHANGE_EVENT, LANGUAGE_STORAGE_KEY, type Language } from "@/lib/language/convert";
import { createLanguagePresentation } from "@/lib/language/presentation";
export type { Language } from "@/lib/language/convert";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  /** Canonical UI source, displayed by the document adapter. Not a payload translator. */
  t: (key: string) => string;
}

const sourceText = (key: string) => key;
function getInitialLanguage(): Language {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch { /* Storage can be unavailable in private/embedded browsers. */ }
  return "zh-TW";
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "zh-TW", setLanguage: () => {}, t: sourceText,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getInitialLanguage);
  const presentation = useRef<ReturnType<typeof createLanguagePresentation> | null>(null);
  const currentLanguage = useRef(language);

  const applyLanguage = useCallback((next: unknown, notifyShell: boolean) => {
    if (!isLanguage(next)) return;
    currentLanguage.current = next;
    presentation.current?.setLanguage(next);
    setLanguageState(next);
    try { localStorage.setItem(LANGUAGE_STORAGE_KEY, next); } catch { /* Best effort. */ }
    if (notifyShell) {
      try {
        const bridge = (window as Window & { ReactNativeWebView?: { postMessage?: (message: string) => void } }).ReactNativeWebView;
        bridge?.postMessage?.(JSON.stringify({ type: "piggy-language", language: next }));
      } catch { /* A missing/unavailable shell must not prevent the web switch. */ }
    }
  }, []);
  const setLanguage = useCallback((next: Language) => applyLanguage(next, true), [applyLanguage]);

  useLayoutEffect(() => {
    const controller = createLanguagePresentation(document, currentLanguage.current);
    presentation.current = controller;
    const receiveShellLanguage = (event: Event) => applyLanguage((event as CustomEvent<unknown>).detail, false);
    const receiveStorageLanguage = (event: StorageEvent) => {
      if (event.key === LANGUAGE_STORAGE_KEY && isLanguage(event.newValue)) applyLanguage(event.newValue, false);
    };
    window.addEventListener(LANGUAGE_CHANGE_EVENT, receiveShellLanguage);
    window.addEventListener("storage", receiveStorageLanguage);
    // Catch a document-start/load shell injection which happened before this effect.
    applyLanguage(getInitialLanguage(), false);
    return () => {
      window.removeEventListener(LANGUAGE_CHANGE_EVENT, receiveShellLanguage);
      window.removeEventListener("storage", receiveStorageLanguage);
      controller.stop();
      if (presentation.current === controller) presentation.current = null;
    };
  }, [applyLanguage]);

  const value = useMemo(() => ({ language, setLanguage, t: sourceText }), [language, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() { return useContext(LanguageContext); }
export function useT() { return useContext(LanguageContext).t; }
