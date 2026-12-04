export type Language = "fr" | "ar";

export function projectLanguage(value: unknown): Language {
  return value === "ar" ? "ar" : "fr";
}

export function languageDirection(language: Language) {
  return language === "ar" ? "rtl" : "ltr";
}

export function normalizeDecimalDigits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, digit =>
    String(digit.charCodeAt(0) - (digit >= "۰" ? 0x06f0 : 0x0660)),
  ).replace(/٫/g, ".");
}
