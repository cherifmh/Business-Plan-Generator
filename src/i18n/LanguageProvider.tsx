import { useLayoutEffect, useState, type ReactNode } from "react";
import { languageDirection, projectLanguage, type Language } from "./language";
import { LanguageContext } from "./languageContext";

const preferenceKey = "bpg_interface_language";

function readPreference(): Language {
  const requested = new URLSearchParams(window.location.search).get("lang");
  if (requested === "fr" || requested === "ar") return requested;
  try { return projectLanguage(localStorage.getItem(preferenceKey)); }
  catch { return "fr"; }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(readPreference);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = languageDirection(language);
    try { localStorage.setItem(preferenceKey, language); }
    catch { /* The current session can still change language. */ }
  }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage }}>{children}</LanguageContext.Provider>;
}
