import autoTable, { type UserOptions } from "jspdf-autotable";
import type { jsPDF } from "jspdf";
import { documentPalette } from "./documentData";
import { keepDocumentMeasuresTogether, needsPdfUnicode, pdfCellDirections, pdfUnicodeFamily, startsRightToLeft } from "./documentUnicode";

export const pdfMargin = 18;

export function drawDocumentTable(pdf: jsPDF, options: UserOptions, rtl = false) {
  const firstRow = options.head?.[0];
  if (Array.isArray(firstRow) && firstRow.length >= 8) {
    const isYear = (cell: unknown) => typeof cell === "string" && /^(?:Ann?(?:ée)?|السنة) \d+$/iu.test(cell);
    const firstYear = firstRow.findIndex(isYear);
    if (firstYear > 0 && firstRow.slice(firstYear).every(isYear)) {
      const fixed = firstRow.slice(0, firstYear).map((_, index) => index);
      const annual = firstRow.slice(firstYear).map((_, index) => firstYear + index);
      const groupSize = Math.max(3, Math.ceil(annual.length / Math.ceil(annual.length / (7 - firstYear))));
      let startY = options.startY;
      for (let offset = 0; offset < annual.length; offset += groupSize) {
        const columns = [...fixed, ...annual.slice(offset, offset + groupSize)];
        const select = (rows: UserOptions["body"]) => rows?.map(row => Array.isArray(row) ? columns.map(index => row[index]) : row);
        drawDocumentTable(pdf, {
          ...options,
          startY,
          head: select(options.head),
          body: select(options.body),
          foot: select(options.foot),
          columnStyles: Object.fromEntries(columns.flatMap((original, index) =>
            options.columnStyles?.[original] ? [[index, options.columnStyles[original]]] : [])),
        }, rtl);
        const rendered = pdf as jsPDF & { lastAutoTable: { finalY: number } };
        startY = rendered.lastAutoTable.finalY + 4;
      }
      return;
    }
  }
  const columnCount = Array.isArray(firstRow) ? firstRow.length
    : Array.isArray(options.body?.[0]) ? options.body[0].length : 0;
  const reverseRows = (rows: UserOptions["body"]) => rows?.map(row => Array.isArray(row) ? [...row].reverse() : row);
  const displayOptions = rtl ? {
    ...options,
    head: reverseRows(options.head),
    body: reverseRows(options.body),
    foot: reverseRows(options.foot),
    columnStyles: Object.fromEntries(Object.entries(options.columnStyles ?? {}).map(([column, style]) =>
      [columnCount - 1 - Number(column), style])),
  } : options;
  autoTable(pdf, {
    theme: "striped",
    showHead: "everyPage",
    showFoot: "lastPage",
    margin: { top: 20, bottom: 20, left: pdfMargin, right: pdfMargin },
    ...displayOptions,
    styles: { fontSize: 9, cellPadding: 2.1, textColor: "#" + documentPalette.ink, ...options.styles, ...(rtl ? { halign: "right" } : {}) },
    headStyles: { cellPadding: 2.4, ...options.headStyles, fillColor: "#" + documentPalette.primary, textColor: 255 },
    alternateRowStyles: { fillColor: "#" + documentPalette.tint, ...options.alternateRowStyles },
    footStyles: { fillColor: "#" + documentPalette.tint, textColor: "#" + documentPalette.ink, ...options.footStyles },
    didParseCell: data => {
      options.didParseCell?.(data);
      data.cell.text = data.cell.text.map(keepDocumentMeasuresTogether);
      const text = data.cell.text.join(" ");
      if (needsPdfUnicode(text) && pdf.getFontList()[pdfUnicodeFamily]) {
        data.cell.styles.font = pdfUnicodeFamily;
        data.cell.styles.fontStyle = "normal";
        if (startsRightToLeft(text)) data.cell.styles.halign = "right";
      }
      if (data.section === "body" && /^[\s(-]*\d[\d\s.,%)]*$/.test(text)) data.cell.styles.halign = "right";
      const label = String(data.row.cells[rtl ? columnCount - 1 : 0]?.text[0]);
      if (data.section === "body" && /^(?:total\b|résultat net\b|charges retenues\b|إجمالي|النتيجة الصافية|الأعباء المعتمدة)/iu.test(label)) {
        data.cell.styles.fillColor = "#" + documentPalette.tint;
        if (data.cell.styles.font !== pdfUnicodeFamily) data.cell.styles.fontStyle = "bold";
      }
    },
    willDrawCell: data => {
      const allowed = options.willDrawCell?.(data);
      if (allowed === false) return false;
      if (data.cell.styles.font === pdfUnicodeFamily) {
        pdfCellDirections.set(pdf, startsRightToLeft(String(data.cell.raw)));
      }
    },
    didDrawCell: data => {
      pdfCellDirections.delete(pdf);
      return options.didDrawCell?.(data);
    },
  });
}
