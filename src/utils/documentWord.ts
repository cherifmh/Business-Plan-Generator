import { AlignmentType, BorderStyle, Paragraph, Table, TextRun, type IParagraphOptions, type IRunOptions, type ITableOptions } from "docx";
import { containsArabic, keepDocumentMeasuresTogether, startsRightToLeft } from "./documentUnicode";
import { documentPalette } from "./documentData";

const arabicFont = { ascii: "Calibri", hAnsi: "Calibri", cs: "Arial", hint: "cs" };

export function wordBidiNumbers(text: string) {
  return text.replace(/[+−-]?\d+(?:\u00a0\d{3})*(?:[.,]\d+)?(?:\u00a0?%)?/gu, number => "\u200e" + number + "\u200e");
}

export function wordRuns(text: string, style: IRunOptions = {}): TextRun[] {
  text = keepDocumentMeasuresTogether(text);
  if (containsArabic(text)) text = wordBidiNumbers(text);
  if (!containsArabic(text) && !text.includes("\n")) return [new TextRun({ ...style, text })];
  const runs: TextRun[] = [];
  for (const [index, line] of text.split(/\r?\n/u).entries()) {
    if (index) runs.push(new TextRun({ break: 1 }));
    // Word uses the paragraph's bidi setting to position neutral characters
    // while shaping both scripts in a single logical run.
    runs.push(new TextRun({
      ...style,
      ...(containsArabic(line) ? {
        font: arabicFont, sizeComplexScript: style.size ?? 21,
        boldComplexScript: style.bold, italicsComplexScript: style.italics,
        language: { bidirectional: "ar-TN" },
      } : {}),
      text: line,
    }));
  }
  return runs;
}

export class DocumentParagraph extends Paragraph {
  constructor(options: IParagraphOptions) {
    const { text, ...properties } = options;
    const rtl = text !== undefined && startsRightToLeft(text);
    super(text === undefined ? options : {
      ...properties,
      bidirectional: rtl || properties.bidirectional,
      alignment: properties.alignment ?? (rtl ? AlignmentType.START : undefined),
      children: wordRuns(text),
    });
  }
}

export const wordCellMargins = { top: 76, bottom: 76, left: 100, right: 100 };
export const wordTotalShading = { fill: documentPalette.tint };

export class DocumentTable extends Table {
  constructor(options: ITableOptions) {
    const rule = { style: BorderStyle.SINGLE, size: 4, color: documentPalette.line };
    super({
      ...options,
      borders: {
        top: rule, bottom: rule, left: rule, right: rule,
        insideHorizontal: rule, insideVertical: rule,
        ...options.borders,
      },
    });
  }
}
