import autoTable, { type UserOptions } from "jspdf-autotable";
import type { jsPDF } from "jspdf";
import { documentPalette } from "./documentData";
import { keepDocumentMeasuresTogether, needsPdfUnicode, pdfCellDirections, pdfUnicodeFamily, startsRightToLeft } from "./documentUnicode";

export const pdfMargin = 18;

export function drawDocumentTable(pdf: jsPDF, options: UserOptions) {
  const firstRow = options.head?.[0];
  if (Array.isArray(firstRow) && firstRow.length >= 9) {
    const firstYear = firstRow.findIndex(cell => typeof cell === "string" && /^Ann?(?:ée)? \d+$/iu.test(cell));
    if (firstYear > 0 && firstRow.slice(firstYear).every(cell => typeof cell === "string" && /^Ann?(?:ée)? \d+$/iu.test(cell))) {
      const fixed = firstRow.slice(0, firstYear).map((_, index) => index);
      const annual = firstRow.slice(firstYear).map((_, index) => firstYear + index);
      const groupSize = Math.max(3, 8 - firstYear);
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
        });
        const rendered = pdf as jsPDF & { lastAutoTable: { finalY: number } };
        startY = rendered.lastAutoTable.finalY + 4;
      }
      return;
    }
  }
  autoTable(pdf, {
    theme: "striped",
    showHead: "everyPage",
    showFoot: "lastPage",
    margin: { top: 20, bottom: 20, left: pdfMargin, right: pdfMargin },
    ...options,
    styles: { fontSize: 9, cellPadding: 2.1, textColor: "#" + documentPalette.ink, ...options.styles },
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
      if (data.section === "body" && /^(?:total\b|résultat net\b|charges retenues\b)/iu.test(String(data.row.cells[0]?.text[0]))) {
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
