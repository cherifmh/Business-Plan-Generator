import type { Language } from "./language";
import { interfaceMessages } from "./interfaceMessages";
import { arabicTranslations } from "../utils/translations";
import { businessGlossary } from "./glossary";

export type TranslationValues = Record<string, string | number>;

export function createTranslator(language: Language) {
  return (key: keyof typeof interfaceMessages, values?: TranslationValues) => {
    const [french, arabic] = interfaceMessages[key];
    const pattern = language === "ar" ? arabic || french : french;
    return pattern.replace(/\{(\w+)\}/g, (placeholder, name) => String(values?.[name] ?? placeholder));
  };
}

const fixedArabic = new Map(Object.values(interfaceMessages).map(([fr, ar]) => [fr, ar]));
const financialArabic = new Map<string, string>(
  Object.values(businessGlossary).map(([fr, ar]) => [fr.toLowerCase().replace(/’/g, "'"), ar]),
);

/** Use for fixed labels supplied by legacy option catalogs and reports. */
export function translateFixedText(text: string, language: Language) {
  if (language === "fr" || !text) return text;
  return financialArabic.get(text.toLowerCase().replace(/’/g, "'")) ?? fixedArabic.get(text)
    ?? (Object.prototype.hasOwnProperty.call(arabicTranslations, text) ? arabicTranslations[text] : text);
}
