import { createContext, useContext } from "react";
import { createTranslator, translateFixedText } from "./messages";
import type { Language } from "./language";

export const LanguageContext = createContext<{
  language: Language;
  setLanguage: (language: Language) => void;
}>({ language: "fr", setLanguage: () => undefined });

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useMessages() {
  return createTranslator(useLanguage().language);
}

export function useFixedText() {
  const { language } = useLanguage();
  return (text: string) => translateFixedText(text, language);
}
