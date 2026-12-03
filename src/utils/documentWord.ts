import { AlignmentType, BorderStyle, Paragraph, Table, TextRun, type IParagraphOptions, type IRunOptions, type ITableOptions } from "docx";
import { containsArabic, keepDocumentMeasuresTogether, startsRightToLeft } from "./documentUnicode";
import { documentPalette } from "./documentData";

const arabicFont = { ascii: "Calibri", hAnsi: "Calibri", cs: "Arial", hint: "cs" };

export function wordRuns(text: string, style: IRunOptions = {}): TextRun[] {
  text = keepDocumentMeasuresTogether(text);
  if (!containsArabic(text) && !text.includes("\n")) return [new TextRun({ ...style, text })];
  const runs: TextRun[] = [];
  for (const [index, line] of text.split(/\r?\n/u).entries()) {
    if (index) runs.push(new TextRun({ break: 1 }));
    // Give Arabic letters and their intervening spaces a complex-script run.
    // Digits and punctuation stay in logical order for Word's bidi layout.
    const segments = line.split(/([\p{Script=Arabic}\p{Mark}]+(?:[ \t]+[\p{Script=Arabic}\p{Mark}]+)*)/u);
    for (const segment of segments.filter(Boolean)) {
      const rtl = containsArabic(segment);
      runs.push(new TextRun({
        ...style,
        ...(rtl ? { font: arabicFont, rightToLeft: true, sizeComplexScript: style.size ?? 21, boldComplexScript: style.bold } : {}),
        text: segment,
      }));
    }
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
