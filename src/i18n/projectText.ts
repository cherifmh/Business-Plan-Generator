import type { Language } from "./language";

export interface AcceptedTranslation {
  source: string;
  text: string;
  language: Language;
}

export function readAcceptedTranslations(value: unknown, fields: ReadonlySet<string>) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const translations: Record<string, AcceptedTranslation[]> = {};
  for (const [field, history] of Object.entries(value)) {
    if (!fields.has(field) || !Array.isArray(history)) continue;
    const valid = history.filter((entry): entry is AcceptedTranslation => entry &&
      typeof entry.source === "string" && typeof entry.text === "string" &&
      (entry.language === "fr" || entry.language === "ar"));
    if (valid.length) translations[field] = valid;
  }
  return translations;
}

function scriptCounts(text: string) {
  const arabic = text.match(/(?=\p{Letter})\p{Script=Arabic}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return { arabic, latin };
}

export function textUsesOtherLanguage(text: string, expected: Language) {
  const { arabic, latin } = scriptCounts(text);
  return expected === "ar" ? latin >= 8 && latin >= arabic : arabic >= 4 && arabic >= latin;
}

export function likelyDifferentLanguage(text: string, expected: Language) {
  return text.split(/\n+|[.!?؟](?:\s|$)/u).some(passage => {
    const { arabic, latin } = scriptCounts(passage);
    return expected === "ar" ? latin >= 8 && latin > arabic : arabic >= 6;
  });
}
