import type { jsPDF } from "jspdf";

const arabic = /\p{Script=Arabic}/u;
export const containsArabic = (text: string) => arabic.test(text);
export const needsPdfUnicode = (text: string) => containsArabic(text) || /[\u2190-\u22ff\u2713\u2717]/u.test(text);
export function startsRightToLeft(text: string) {
  const firstLetter = text.match(/\p{L}/u)?.[0];
  return firstLetter !== undefined && containsArabic(firstLetter);
}

function hasUnicodeDocumentText(value: unknown): boolean {
  if (typeof value === "string") return needsPdfUnicode(value);
  if (Array.isArray(value)) return value.some(hasUnicodeDocumentText);
  return typeof value === "object" && value !== null && Object.values(value).some(hasUnicodeDocumentText);
}

export function keepDocumentMeasuresTogether(text: string) {
  return text.replace(/(?<=\p{N})[ \u202f](?=\p{N}{3}(?!\p{N}))/gu, "\u00a0")
    .replace(/(?<=\p{N})[ \u202f](?=(?:TND|د\.ت|[%٪])(?!\p{L}))/gu, "\u00a0");
}

export const pdfCellDirections = new WeakMap<jsPDF, boolean>();
export const pdfUnicodeFamily = "DocumentUnicode";
interface BidiOptions {
  isInputVisual: boolean;
  isInputRtl: boolean;
  isOutputVisual: boolean;
  isOutputRtl: boolean;
  isSymmetricSwapping: boolean;
}
type PdfConstructor = typeof jsPDF & {
  __bidiEngine__: new (options: BidiOptions) => { doBidiReorder(text: string): string };
};
type ShapingPdf = jsPDF & { processArabic(text: string): string };
let fontData: Promise<string> | undefined;

function loadFont() {
  fontData ??= fetch(import.meta.env.BASE_URL + "fonts/DejaVuSans.ttf")
    .then(async response => {
      if (!response.ok) throw new Error("La police arabe locale est indisponible.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      return btoa(binary);
    })
    .catch(error => {
      fontData = undefined;
      throw error;
    });
  return fontData;
}

// jsPDF measures and wraps the logical strings. Shape and reorder only complete lines
// immediately before painting, while the saved project retains the original Unicode.
export async function setupUnicodePdf(pdf: jsPDF, constructor: typeof jsPDF, source: unknown) {
  if (!hasUnicodeDocumentText(source)) return;
  const file = "DejaVuSans.ttf";
  pdf.addFileToVFS(file, await loadFont());
  pdf.addFont(file, pdfUnicodeFamily, "normal");
  const Engine = (constructor as PdfConstructor).__bidiEngine__;
  const options = { isInputVisual: false, isOutputVisual: true, isOutputRtl: false, isSymmetricSwapping: true };
  const ltr = new Engine({ ...options, isInputRtl: false });
  const rtl = new Engine({ ...options, isInputRtl: true });
  const withFont = <T>(operation: () => T): T => {
    const previous = pdf.getFont();
    pdf.setFont(pdfUnicodeFamily, "normal");
    try {
      return operation();
    } finally {
      pdf.setFont(previous.fontName, previous.fontStyle);
    }
  };
  const originalSplit = pdf.splitTextToSize.bind(pdf);
  pdf.splitTextToSize = (text: string | string[], width, options) => {
    const lines = Array.isArray(text) ? text : [text];
    const wrapped = lines.map(keepDocumentMeasuresTogether);
    const render = () => originalSplit(wrapped.join("\n"), width, options);
    return lines.some(needsPdfUnicode) ? withFont(render) : render();
  };
  const originalText = pdf.text.bind(pdf);
  pdf.text = (input, x, y, options, transform) => {
    const lines = typeof input === "string" ? [input] : input;
    if (!lines.some(needsPdfUnicode)) return originalText(input, x, y, options, transform);
    const visual = lines.map(line => {
      if (!containsArabic(line)) return line;
      const direction = (options?.isInputRtl ?? pdfCellDirections.get(pdf) ?? startsRightToLeft(lines[0])) ? rtl : ltr;
      return direction.doBidiReorder((pdf as ShapingPdf).processArabic(line));
    });
    const logicalHex = lines.join("\n").split("").map(character => character.charCodeAt(0).toString(16).padStart(4, "0")).join("");
    const write = (pdf.internal as typeof pdf.internal & { write(text: string): void }).write;
    write("/Span << /ActualText <FEFF" + logicalHex + "> >> BDC");
    try {
      return withFont(() => originalText(typeof input === "string" ? visual[0] : visual, x, y, {
        ...options, isInputVisual: true, isOutputVisual: true, isInputRtl: false, isOutputRtl: false,
      }, transform));
    } finally {
      write("EMC");
    }
  };
}
