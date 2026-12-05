import { hasValidSimplifiedConclusion } from "@/lib/ai/sectionDraft";
import { simplifiedTranslator } from "@/i18n/simplifiedMessages";
import { documentTranslator, type DocumentTranslator } from "@/i18n/documentMessages";
import { projectLanguage } from "@/i18n/language";
import jsPDF from "jspdf";
import { drawDocumentTable, pdfMargin } from "./documentPdf";
import { setupUnicodePdf, startsRightToLeft } from "./documentUnicode";
import { documentAmortizationTables, documentAnnualTables, documentChargeTables, documentEquipmentTable, documentFiscalTables, documentOperatingTables, documentPalette, formatAmount as formatDocumentAmount, formatCurrency as formatDocumentCurrency, promoterDocumentFields, splitDocumentYearTable, type DocumentChargeTable } from "./documentData";
import { DocumentParagraph as Paragraph, DocumentTable as Table, wordRuns, wordCellMargins, wordTotalShading, wordBidiNumbers } from "./documentWord";
import { Document, Packer, TextRun, HeadingLevel, Footer, PageNumber, TableRow, TableCell, TableLayoutType, BorderStyle, WidthType, AlignmentType, ShadingType, ImageRun, PageBreak, type ITableOptions } from "docx";
import { saveAs } from "file-saver";
import { BusinessPlanData, ExportFormat } from "@/types/businessPlan";
import {
  calculateInvestment,
  calculateFinancialPlan,
  calculateOperatingResults,
  breakEvenText,
  historicalFlowNote,
  loanInputsComplete,
  manualCostReconciliation,
  equipmentInputsComplete,
  existingEquipmentAnnualAmortization,
} from "./financialCalculations";
import { effectiveAmortizationDuration } from "@/data/amortizationCategories";
import { creditDocumentFields, workingCapitalDocumentFields, workingCapitalDisplay } from "./projectReview";
import { createProjectBackup, isSimplified } from "@/data/projectModel";
import { simplifiedDocument } from "./simplifiedDocument";
import { extractJsonFromPdf, embedJsonInPdf, downloadBytes, SavedProjectFile } from "./pdfAttachments";

interface jsPDFWithAutoTable extends jsPDF {
  lastAutoTable: {
    finalY: number;
  };
}

function documentPresentation(data: BusinessPlanData) {
  const language = projectLanguage(data.documentLanguage);
  const t = documentTranslator(language);
  const formatAmount = (value: number | undefined) => formatDocumentAmount(value, language);
  const formatCurrency = (value: number | undefined) => formatDocumentCurrency(value, language);
  const adjustmentLabels = {
    "Achats de matières": t("materialsShort"),
    "Charges de personnel": t("personnel"),
    "Amortissements": t("amortization"),
    "Services extérieurs": t("external"),
    "Autres services extérieurs": t("otherExternal"),
    "Charges financières": t("financial"),
  };
  const summaryBreakEven = (summary: Parameters<typeof breakEvenText>[0]) => {
    const value = breakEvenText(summary, formatAmount);
    if (value === "Chiffre d’affaires à renseigner") return t("missingTurnover");
    if (value === "Seuil inatteignable selon les hypothèses") return t("unreachableBreakEven");
    return value;
  };
  const flowNote = !historicalFlowNote(data) ? "" : t(data.financialRulesVersion === "2" ? "historicalFlowV2" : "historicalFlowV1");
  const reconciliationText = (row: ReturnType<typeof manualCostReconciliation>[number]) => [
    t("yearPrefix") + row.year,
    adjustmentLabels[row.label],
    t("reconciliationBase") + " " + formatAmount(row.baseline),
    t("reconciliationAdjustment") + " " + formatAmount(row.difference),
    t("reconciliationRetained") + " " + formatCurrency(row.retained),
  ].join(" · ");
  const paybackText = (payback: ReturnType<typeof calculateOperatingResults>["summary"]["payback"]) =>
    payback ? t("paybackTime", { years: payback.years, months: payback.months }) : t("notRecovered");
  const reference = t("modelReference") + "  ·  " + new Date().toLocaleDateString("fr-FR");
  return {
    language, t, rtl: language === "ar", formatAmount, formatCurrency,
    reference, reconciliationText, summaryBreakEven, flowNote, paybackText,
  };
}

const formatLegalStructure = (value: string | undefined, t: DocumentTranslator): string => {
  if (!value) return t("unspecified");
  const structures: Record<string, string> = {
    PP: t("naturalPerson"),
    SUARL: "SUARL",
    SARL: "SARL",
    SA: "SA",
    "Auto entrepreneur": t("soleTrader"),
  };
  return structures[value] || value;
};

const projectDocumentFields = (data: BusinessPlanData, t: DocumentTranslator): [string, string | undefined][] => [
  [t("projectTitle"), data.projectTitle],
  [t("location"), data.projectLocation],
  [t("projectNature"), data.projectNature === "extension" ? t("extension") : data.projectNature === "creation" ? t("creation") : data.projectNature],
  [t("floorArea"), data.projectAreaSize == null ? undefined : data.projectAreaSize + t("squareMeters")],
  [t("legalForm"), formatLegalStructure(data.legalStructure, t)],
];

const chartDefinitions = [
  { key: "breakEven", group: "threshold", titleKey: "breakEven" },
  { key: "breakEvenEvolution", group: "threshold", titleKey: "breakEvenTrend" },
  { key: "profitability", group: "cash", titleKey: "turnoverNet" },
  { key: "cashFlow", group: "cash", titleKey: "cashFlowChart" },
] as const;

function chartFigures(data: BusinessPlanData, t: DocumentTranslator) {
  return chartDefinitions.flatMap(definition => {
    const image = data.chartImages?.[definition.key];
    if (!image) return [];
    const bytes = Uint8Array.from(atob(image.split(",")[1]), character => character.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    return [{ ...definition, title: t(definition.titleKey), image, bytes, width: view.getUint32(16), height: view.getUint32(20) }];
  });
}

function fitChart(figure: { width: number; height: number }, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / figure.width, maxHeight / figure.height);
  return { width: figure.width * scale, height: figure.height * scale };
}

async function pdfChartImage(source: string, t: DocumentTranslator) {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("chartError"));
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.9);
}

const coverDetails = (data: BusinessPlanData, t: DocumentTranslator) => [
  [t("presentedBy"), data.promoterName],
  [t("legalForm"), data.legalStructure ? formatLegalStructure(data.legalStructure, t) : undefined],
  [t("location"), data.projectLocation],
].filter((entry): entry is [string, string] => Boolean(entry[1]?.trim()));

const formatText = (text: string | undefined): string => {
  if (!text) return "";
  return text.replace(/[ \t]*:[ \t]+/g, " : ");
};

const documentFileName = (data: BusinessPlanData, t: DocumentTranslator) =>
  (data.projectTitle?.trim() || t("modelFallback")).replace(/\s+/gu, "_");

export const exportToPDF = async (data: BusinessPlanData, payload?: SavedProjectFile): Promise<void> => {
  const { t, language, rtl, formatAmount, reference, reconciliationText, summaryBreakEven, flowNote, paybackText } = documentPresentation(data);
  const short = isSimplified(data) ? simplifiedDocument(data) : undefined;
  const pdf = new jsPDF({ format: "a4", compress: true, putOnlyUsedFonts: true });
  await setupUnicodePdf(pdf, jsPDF, [data, t("title"), short]);
  const pageWidth = pdf.internal.pageSize.width;
  const margin = pdfMargin;
  let yPosition = 20;
  const keepWithNextRow = () => {
    if (yPosition > 248) { pdf.addPage(); yPosition = 20; }
  };

  const textAtMargin = (text: string, y: number, inset = 0) => {
    const direction = rtl || startsRightToLeft(text);
    pdf.text(text, direction ? pageWidth - margin - inset : margin + inset, y,
      { align: direction ? "right" : "left", isInputRtl: direction });
  };
  const drawTable = (options: Parameters<typeof drawDocumentTable>[1]) => drawDocumentTable(pdf, options, rtl);

  const addHeader = (text: string) => {
    if (yPosition > 243) {
      pdf.addPage();
      yPosition = 25;
    }
    pdf.setFontSize(12);
    pdf.setTextColor(255, 255, 255);
    pdf.setFillColor("#" + documentPalette.primary);
    pdf.rect(margin, yPosition, pageWidth - 2 * margin, 10, "F");
    pdf.setFont("helvetica", "bold");
    textAtMargin(formatText(text.toUpperCase()), yPosition + 7, 5);
    yPosition += 15;
    pdf.setTextColor(0, 0, 0);
  };

  const addFooter = () => {
    const pageCount = pdf.getNumberOfPages();
    pdf.setFontSize(8);
    pdf.setTextColor("#" + documentPalette.muted);
    pdf.setFont("helvetica", "normal");
    for (let i = 1; i <= pageCount; i++) {
      pdf.setPage(i);
      pdf.setDrawColor("#" + documentPalette.line);
      pdf.line(margin, 282, pageWidth - margin, 282);
      textAtMargin(short?.title ?? t("title"), 288);
      pdf.text(i + " / " + pageCount, rtl ? margin : pageWidth - margin, 288, { align: rtl ? "left" : "right" });
    }
  };

  const addTextLines = (value: string, height = 4.7, inset = 0, centered = false) => {
    const left = rtl ? margin : margin + inset;
    const right = rtl ? pageWidth - margin - inset : pageWidth - margin;
    for (const paragraph of value.split(/\r?\n/u)) {
      const inputRtl = startsRightToLeft(paragraph);
      const lines: string[] = pdf.splitTextToSize(paragraph, right - left);
      for (const line of lines) {
        if (yPosition + height > 276) { pdf.addPage(); yPosition = 20; }
        const align = centered ? "center" : rtl || inputRtl ? "right" : "left";
        pdf.text(line, centered ? (left + right) / 2 : align === "right" ? right : left, yPosition, {
          align, isInputRtl: inputRtl,
        });
        yPosition += height;
      }
    }
  };

  const addField = (label: string, value: string | number | undefined) => {
    if (yPosition > 259) { pdf.addPage(); yPosition = 20; }
    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");
    const labelWidth = rtl ? 56 : 48;
    const lines: string[] = pdf.splitTextToSize(formatText(label), labelWidth - 3);
    lines.forEach((line, index) => textAtMargin(line, yPosition + index * 4.7));
    const afterLabel = yPosition + lines.length * 4.7;
    const page = pdf.getCurrentPageInfo().pageNumber;
    pdf.setFont("helvetica", "normal");
    addTextLines(value?.toString() || t("notProvided"), 4.7, labelWidth);
    if (page === pdf.getCurrentPageInfo().pageNumber) yPosition = Math.max(yPosition, afterLabel);
    yPosition += short ? 1 : 2;
  };

  const addLongText = (label: string, value: string | undefined) => {
    if (yPosition > 257) { pdf.addPage(); yPosition = 20; }
    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor("#" + documentPalette.primary);
    textAtMargin(label, yPosition);
    yPosition += 5;
    pdf.setTextColor("#" + documentPalette.ink);
    pdf.setFont("helvetica", "normal");
    addTextLines(value || t("notProvided"));
    yPosition += 4;
  };

  const drawFinancialTable = (table: DocumentChargeTable, section = true) => {
    if (section) addHeader(table.title);
    else if (table.title) {
      keepWithNextRow();
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor("#" + documentPalette.primary);
      textAtMargin(table.title, yPosition);
      yPosition += 4.5;
    }
    if (table.note) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor("#" + documentPalette.ink);
      addTextLines(table.note, 4);
      yPosition += 2;
    }
    if (short && yPosition > 244) { pdf.addPage(); yPosition = 20; }
    drawTable({
      startY: yPosition,
      head: [table.head],
      body: table.body,
      foot: table.total ? [table.total] : undefined,
      ...(short && !table.title ? { styles: { cellPadding: 1.4 } } : {}),
      columnStyles: Object.fromEntries((table.numericColumns ?? table.head.slice(1).map((_, index) => index + 1)).map(index => [index, {
        halign: "right",
        ...(rtl && table.head[index] === t("category") ? { minCellWidth: 15 } : {}),
        ...(rtl && table.head[index] === t("rate") ? { minCellWidth: 13 } : {}),
      }])),
      ...(table.highlightedRows ? { didParseCell: cell => {
        if (cell.section === "body" && table.highlightedRows.includes(cell.row.index)) {
          cell.cell.styles.fillColor = "#" + documentPalette.tint;
          cell.cell.styles.fontStyle = "bold";
        }
      } } : {}),
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 8;
  };

  const savePdf = async () => {
    addFooter();
    const filename = t("pdfFilePrefix") + "_" + documentFileName(data, t) + ".pdf";
    const rawBytes = new Uint8Array(pdf.output("arraybuffer"));
    if (!payload) {
      downloadBytes(rawBytes, filename.slice(0, -4) + t("presentationSuffix") + ".pdf", "application/pdf");
      return;
    }
    const finalBytes = await embedJsonInPdf(rawBytes, payload);
    const attached = await extractJsonFromPdf(finalBytes);
    if (!attached || JSON.stringify(JSON.parse(attached)) !== JSON.stringify(payload)) {
      throw new Error(t("pdfBackupError"));
    }
    downloadBytes(finalBytes, filename, "application/pdf");
  };

  if (short) {
    addHeader(short.title);
    addLongText(t("projectTitle"), data.projectTitle);
    for (const section of short.sections) {
      const pageLimit = section.key === "operating" ? 70 : section.key === "investment" || section.key === "swot" ? 192 : 243;
      if (yPosition > pageLimit) { pdf.addPage(); yPosition = 20; }
      addHeader(section.heading);
      for (const [label, value] of section.fields ?? []) addField(label, value);
      for (const table of section.tables ?? []) drawFinancialTable(table, false);
      for (const [label, value] of section.after ?? []) addLongText(label, value);
    }
    return savePdf();
  }

  pdf.setFillColor("#" + documentPalette.primary);
  pdf.rect(margin, 33, pageWidth - 2 * margin, 2, "F");
  yPosition = 69;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(28);
  pdf.setTextColor("#" + documentPalette.primary);
  addTextLines(t("title"), 11, 0, true);
  yPosition += 8;
  pdf.setFontSize(19);
  pdf.setTextColor("#" + documentPalette.ink);
  addTextLines(data.projectTitle?.trim() || t("untitled"), 8, 0, true);
  yPosition += 6;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor("#" + documentPalette.muted);
  addTextLines(reference, 5, 0, true);
  yPosition += 13;
  for (const [label, value] of coverDetails(data, t)) {
    pdf.setFontSize(9);
    addTextLines(label, 5, 0, true);
    pdf.setFontSize(13);
    pdf.setTextColor("#" + documentPalette.ink);
    addTextLines(value, 6, 0, true);
    pdf.setTextColor("#" + documentPalette.muted);
    yPosition += 6;
  }
  pdf.addPage();
  yPosition = 20;

  addHeader(t("promoterSection"));
  for (const [label, value] of promoterDocumentFields(data)) addField(label, value);

  // --- SECTION 2 & 3: QUALIFICATIONS ---
  addHeader(t("qualificationsSection"));
  if (data.scientificDiplomas.length || data.professionalDiplomas.length) {
    pdf.setFont("helvetica", "bold");
    textAtMargin(t("degreesHeading"), yPosition);
    yPosition += 5;
    drawTable({
      startY: yPosition,
      head: [[t("degree"), t("institution"), t("yearColumn")]],
      body: [...data.scientificDiplomas, ...data.professionalDiplomas].map(d => [d.diplomaName, d.institution, d.yearObtained]),
      theme: 'striped',
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (data.experienceItems && data.experienceItems.length > 0) {
    pdf.setFont("helvetica", "bold");
    textAtMargin(t("experienceDetailed"), yPosition);
    yPosition += 5;
    drawTable({
      startY: yPosition,
      head: [[t("position"), t("employer"), t("duration"), t("period")]],
      body: data.experienceItems.map(e => [e.position, e.institution, e.duration, `${e.startDate || ""} - ${e.endDate || ""}`]),
      theme: 'striped',
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (data.trainings.length || data.otherTrainings.length) addField(t("training"), [...data.trainings, ...data.otherTrainings].join(", "));

  // --- SECTION 3: PROJET ---
  addHeader(t("projectSection"));
  for (const [label, value] of projectDocumentFields(data, t)) addField(label, value);
  addLongText(t("activityPdf"), data.projectDescription);
  addLongText(t("projectBenefits"), data.projectAdvantages);
  addLongText(t("authorizations"), data.projectAuthorizations);

  addHeader(t("creditSection"));
  creditDocumentFields(data, language).forEach(([label, value], index) => {
    if (index === 3 || label === t("creditRationale")) addLongText(label, value);
    else addField(label, value);
  });

  // --- SECTION 5: CENTRALE RISQUE ---
  addHeader(t("riskSection"));
  addField(t("existingBtsLoan"), data.hasBtsCredit ? t("yes") : data.riskBtsAnswered ? t("no") : t("toConfirm"));
  if (data.hasBtsCredit) addLongText(t("btsLoanDetails"), data.btsCreditDetails);
  addField(t("existingBankLoan"), data.hasBankCredit ? t("yes") : data.riskBankAnswered ? t("no") : t("toConfirm"));
  if (data.hasBankCredit) addLongText(t("bankLoanDetails"), data.bankCreditDetails);
  addField(t("guaranteesPlanned"), data.hasGuarantees ? t("yes") : data.guaranteesAnswered ? t("no") : t("toConfirm"));
  if (data.hasGuarantees) addLongText(t("guaranteeDetails"), data.guaranteesDetails);

  // --- SECTION 6: INVESTISSEMENT ---
  addHeader(t("investmentSectionPdf"));

  if (data.equipments?.length) {
    drawFinancialTable(documentEquipmentTable(data), false);
  }
  if (!equipmentInputsComplete(data.equipments ?? [])) {
    addLongText(t("investmentMissing"), t("provisional"));
  }

  // 6.1bis Équipements Existants (Extension uniquement)
  if (data.projectNature === 'extension' && data.existingEquipments && data.existingEquipments.length > 0) {
    const currentYear = data.referenceYear ?? new Date().getFullYear();
    if (yPosition > 220) { pdf.addPage(); yPosition = 20; }
    pdf.setFont("helvetica", "bold");
    textAtMargin(t("existingEquipmentPdf"), yPosition);
    yPosition += 5;
    drawTable({
      startY: yPosition,
      head: [[t("description"), t("purchasePrice"), t("purchaseYear"), t("durationYears"), t("remainingYears"), t("annualAmortization")]],
      body: data.existingEquipments.map(e => {
        const yearsElapsed = currentYear - e.acquisitionYear;
        const duration = effectiveAmortizationDuration(e);
        const remaining = Math.max(0, duration - yearsElapsed);
        return [
          e.name,
          formatAmount(e.purchasePrice),
          String(e.acquisitionYear),
          duration.toLocaleString("fr-TN", { maximumFractionDigits: 2 }),
          remaining.toLocaleString("fr-TN", { maximumFractionDigits: 2 }),
          formatAmount(existingEquipmentAnnualAmortization(e))
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [0, 100, 80] },
      columnStyles: { 1: { halign: 'right' }, 5: { halign: 'right' } }
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  const finPlan = calculateFinancialPlan(data);
  const invRes = calculateInvestment(data.equipments || []);

  pdf.setFont("helvetica", "bold");
  keepWithNextRow();
  textAtMargin(t("financingHeadingPdf"), yPosition);
  yPosition += 5;
  drawTable({
    startY: yPosition,
    head: [[t("fundingUses"), t("amount"), t("fundingSources"), t("amount")]],
    body: [
      [t("investmentGross"), formatAmount(invRes.totalTTC), t("personalContribution"), formatAmount(data.personalContribution)],
      [t("startupCost"), formatAmount(data.startupCosts), t("grants"), formatAmount(data.grantAmount)],
      [t("fittingCost"), formatAmount(data.amenagements || 0), t("allocation"), formatAmount(data.dotation)],
      [t("workingCapital"), workingCapitalDisplay(data, formatAmount, language), t("bankLoan"), formatAmount(data.bankLoan)],
      ['', '', t("otherFunding"), formatAmount(data.otherFunding)],
      [t("totalNeeds"), formatAmount(finPlan.uses), t("totalResources"), formatAmount(finPlan.resources)]
    ],
    theme: 'striped',
    columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  for (const [label, value] of workingCapitalDocumentFields(data, language)) addLongText(label, value);

  // --- SECTION 7: MARCHÉ ---
  yPosition += 3;
  addHeader(t("marketSection"));
  addLongText(t("products"), data.productsDescription);
  addLongText(t("process"), data.manufacturingProcess);
  addLongText(t("customers"), data.targetAudience);
  addLongText(t("competition"), data.marketStudy);
  addLongText(t("locationRationale"), data.locationDescription);

  // ── 7P Marketing Mix table — toujours affiché ──
  if (yPosition > 220) { pdf.addPage(); yPosition = 20; }
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor("#" + documentPalette.primary);
  textAtMargin(t("marketingHeading"), yPosition);
  yPosition += 6;
  pdf.setTextColor(0, 0, 0);
  const p7Rows: [string, string][] = [
    [t("product"),          data.marketingP1_product         || t("notProvided")],
    [t("price"),             data.marketingP2_price            || t("notProvided")],
    [t("distribution"),     data.marketingP3_place            || t("notProvided")],
    [t("promotion"),    data.marketingP4_promotion        || t("notProvided")],
    [t("people"),        data.marketingP5_people           || t("notProvided")],
    [t("processMarketing"),        data.marketingP6_process          || t("notProvided")],
    [t("physicalEvidence"),  data.marketingP7_physicalEvidence || t("notProvided")],
  ];
  drawTable({
    startY: yPosition,
    head: [[t("marketingAxis"), t("content")]],
    body: p7Rows,
    theme: "striped",
    headStyles: { fillColor: "#" + documentPalette.primary, fontSize: 9 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 42 }, 1: { cellWidth: "auto" } },
    styles: { fontSize: 8, valign: "top", overflow: "linebreak" },
    margin: { left: margin, right: margin },
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  addLongText(t("salesBreakdown"), data.salesBreakdown);
  addLongText(t("purchasesBreakdown"), data.purchasingBreakdown);
  addLongText(t("suppliers"), data.suppliers);

  // --- SECTION 8: RENTABILITÉ ---
  keepWithNextRow();
  addHeader(t("profitabilitySection"));

  const results = calculateOperatingResults(data);
  // L'année 0 (pré-exploitation / avant crédit) ne doit pas ajouter de
  // colonne aux tableaux de détail. Elle reste dans le tableau
  // d'exploitation prévisionnel (8.8).
  const operatingYears = data.includeYearZero ? results.years.slice(1) : results.years;
  const cruise = results.summary.cruiseYearData;

  const annual = documentAnnualTables(data, operatingYears);
  drawFinancialTable(annual.turnover, false);
  const reconciliation = manualCostReconciliation(data, results);
  for (const table of documentChargeTables(data, operatingYears, reconciliation)) drawFinancialTable(table);
  drawFinancialTable(annual.external, false);
  drawFinancialTable(annual.tax, false);
  for (const table of documentFiscalTables(data, operatingYears)) drawFinancialTable(table, false);

  if (results.detailedAmortization.length) {
    for (const table of documentAmortizationTables(results, operatingYears.length, language)) drawFinancialTable(table, false);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    addTextLines(t("maximumRates") + t("amortizationDecree") + ".", 4);
    yPosition += 3;
  }

  // 8.7 Charges Financières
  if (results.loanRepayment && results.loanRepayment.length > 0) {
    pdf.setFont("helvetica", "bold");
    keepWithNextRow();
    textAtMargin(t("loanCharges"), yPosition);
    yPosition += 5;
    drawTable({
      startY: yPosition,
      head: [[t("yearColumn"), t("principal"), t("interest"), t("annualRepayment"), t("outstanding")]],
      body: results.loanRepayment.map(l => [
        t("yearPrefix") + l.year,
        formatAmount(l.principal),
        formatAmount(l.interest),
        formatAmount(l.total),
        formatAmount(l.remainingBalance)
      ]),
      theme: 'striped',
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (flowNote) addLongText(t("yearZeroHeading"), flowNote);
  if (reconciliation.length) addLongText(t("manualAdjustments"), reconciliation.map(reconciliationText).join("\n"));
  for (const table of documentOperatingTables(data, results)) drawFinancialTable(table, false);

  // Cruise Year Specific Table
  keepWithNextRow();
  pdf.setFont("helvetica", "bold");
  textAtMargin(t("cruiseHeading", { year: results.summary.cruiseYear }), yPosition);
  yPosition += 5;
  drawTable({
    startY: yPosition,
    head: [[t("description"), t("yearPrefix") + results.summary.cruiseYear]],
    body: [
      [t("turnoverUpper"), formatAmount(cruise.turnover)],
      [t("materialsPurchases"), `(${formatAmount(cruise.materialsCost)})`],
      [t("personnelGross"), `(${formatAmount(cruise.personnelCost)})`],
      [t("externalUpper"), `(${formatAmount(cruise.servicesExterieursTotal)})`],
      [t("otherExternalUpper"), `(${formatAmount(cruise.autresServicesExterieursTotal)})`],
      [t("amortization"), `(${formatAmount(cruise.amortization)})`],
      [t("financialUpper"), `(${formatAmount(cruise.financialCharges)})`],
      [t("preTaxUpper"), formatAmount(cruise.preTaxIncome)],
      [t("taxesUpper"), `(${formatAmount(cruise.totalTaxes)})`],
      [t("netUpper"), formatAmount(cruise.netResult)],
      [t("cafUpper"), formatAmount(cruise.cashFlow)]
    ],
    theme: 'striped',
    styles: { fontSize: 10 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // Projection settings (Moved here to be with tables)
  pdf.setFontSize(9);
  pdf.setFont("helvetica", "italic");
  addTextLines(t("projectionNote", { turnover: data.turnoverGrowthRate, expenses: data.expensesGrowthRate }), 5);
  yPosition += 10;

  // Performance Indicators
  keepWithNextRow();
  addHeader(t("performanceHeading"));

  pdf.setFont("helvetica", "bold");
  textAtMargin(t("costAnalysis"), yPosition);
  yPosition += 5;
  drawTable({
    startY: yPosition,
    body: [
      [t("fixedCosts"), formatAmount(results.summary.fixedCostsCruise)],
      [t("variableCosts"), formatAmount(results.summary.variableCostsCruise)],
      [t("contributionMargin"), formatAmount(results.summary.contributionMarginCruise)],
      [t("breakEvenTurnover"), summaryBreakEven(results.summary)]
    ],
    theme: 'striped',
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  pdf.setFont("helvetica", "bold");
  textAtMargin(t("profitabilityIndicators"), yPosition);
  yPosition += 5;
  drawTable({
    startY: yPosition,
    body: [
      [t("npv"), loanInputsComplete(data) ? formatAmount(results.summary.van) : t("loanScheduleReview")],
      [t("irr"), !loanInputsComplete(data) ? t("loanScheduleReview") : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + " %" : t("irrMissing")],
      [t("paybackFull"), paybackText(results.summary.payback)]
    ],
    theme: 'striped',
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  const pdfCharts = chartFigures(data, t);
  if (pdfCharts.length) {
    const heading = t("chartsHeading");
    const width = pageWidth - 2 * margin;
    const first = fitChart(pdfCharts[0], width, 86);
    if (yPosition + first.height + 27 > 276) { pdf.addPage(); yPosition = 20; }
    addHeader(heading);
    for (const figure of pdfCharts) {
      const size = fitChart(figure, width, 86);
      if (yPosition + size.height + 12 > 276) {
        pdf.addPage();
        yPosition = 20;
        addHeader(heading);
      }
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor("#" + documentPalette.ink);
      textAtMargin(figure.title, yPosition);
      // Opaque JPEG avoids the PNG alpha-mask incompatibilities of some PDF viewers.
      pdf.addImage(await pdfChartImage(figure.image, t), "JPEG", rtl ? pageWidth - margin - size.width : margin, yPosition + 4, size.width, size.height);
      yPosition += size.height + 12;
    }
  }

  // --- SECTION 9: SWOT ---
  keepWithNextRow();
  addHeader(t("swotHeading"));
  drawTable({
    startY: yPosition,
    head: [[t("strengthsInternal"), t("weaknessesInternal")]],
    body: [[data.strengths || "-", data.weaknesses || "-"]],
    theme: 'grid',
    pageBreak: "avoid",
    headStyles: { fillColor: [34, 139, 34] },
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 5;
  drawTable({
    startY: yPosition,
    head: [[t("opportunitiesExternal"), t("threatsExternal")]],
    body: [[data.opportunities || "-", data.threats || "-"]],
    theme: 'grid',
    pageBreak: "avoid",
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // --- SECTION 10: CONCLUSION ---
  addHeader(t("conclusionHeading"));
  addLongText(t("conclusionPdf"), data.conclusion);
  addLongText(t("advice"), data.editorAdvice);

  addHeader(t("bankArea"));
  addField(t("branchOpinion"), "________________________________");
  addField(t("signatureStamp"), "________________________________");

  return savePdf();
};

export const exportToDocx = async (data: BusinessPlanData): Promise<void> => {
  const { t, language, rtl, formatAmount, formatCurrency, reference, reconciliationText, summaryBreakEven, flowNote, paybackText } = documentPresentation(data);
  const short = isSimplified(data) ? simplifiedDocument(data) : undefined;
  const invRes = calculateInvestment(data.equipments || []);
  const finPlan = calculateFinancialPlan(data);
  const results = calculateOperatingResults(data);
  // L'année 0 (pré-exploitation / avant crédit) ne doit pas ajouter de
  // colonne aux tableaux de détail. Elle reste dans le tableau
  // d'exploitation prévisionnel (8.8).
  const operatingYears = data.includeYearZero ? results.years.slice(1) : results.years;
  const cruise = results.summary.cruiseYearData;
  const annual = documentAnnualTables(data, operatingYears);
  const charts = chartFigures(data, t);
  const reconciliation = manualCostReconciliation(data, results);

  const createTable = (options: ITableOptions) => new Table({ ...options, visuallyRightToLeft: rtl });
  const bodyAlignment = rtl ? AlignmentType.START : AlignmentType.LEFT;
  const createParagraph = (options: ConstructorParameters<typeof Paragraph>[0]) => new Paragraph({
    ...(rtl ? { bidirectional: true, alignment: bodyAlignment } : {}),
    ...options,
  });

  const createHeading = (text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel], pageBreakBefore = false) => {
    let size = 24; // Default Heading 3 (12pt)
    if (level === HeadingLevel.TITLE) size = 46;
    else if (level === HeadingLevel.HEADING_1) size = 32; // Heading 1 (16pt)
    else if (level === HeadingLevel.HEADING_2) size = 28; // Heading 2 (14pt)

    return createParagraph({
      children: [...wordRuns(formatText(text), { bold: true, color: documentPalette.primary, size: size, font: "Calibri" })],
      heading: level,
      pageBreakBefore,
      keepNext: true,
      keepLines: true,
      spacing: { before: 330, after: 135 },
    });
  };

  const createLabelValue = (label: string, value: string | number | undefined) => createParagraph({
    children: [
      ...wordRuns(formatText(label) + " : ", { bold: true, size: 21, font: "Calibri" }),
      ...wordRuns(formatText(value?.toString() || t("notProvided")), { size: 21 }),
    ],
    spacing: { after: 150 },
  });

  const createTableHeaderCell = (text: string) => new TableCell({
    margins: wordCellMargins,
    children: [createParagraph({ children: [...wordRuns(formatText(text), { bold: true, color: "FFFFFF", font: "Calibri", size: 19 })], alignment: AlignmentType.CENTER, keepNext: true, spacing: { after: 0, line: 240 } })],
    shading: { fill: documentPalette.primary, type: ShadingType.CLEAR, color: "auto" },
  });

  const createTableCell = (text: string, align: (typeof AlignmentType)[keyof typeof AlignmentType] = bodyAlignment, keepNext = false, total = false) => new TableCell({
    margins: wordCellMargins,
    shading: total ? wordTotalShading : undefined,
    children: [createParagraph({
      children: wordRuns(formatText(text), { size: 19, bold: total }),
      alignment: startsRightToLeft(text) ? AlignmentType.START : align === bodyAlignment && rtl ? AlignmentType.RIGHT : align,
      bidirectional: startsRightToLeft(text),
      keepNext,
      spacing: { after: 0, line: 240 },
    })],
  });

  const wordFinancialTable = (data: DocumentChargeTable) => splitDocumentYearTable(data, language).flatMap(table => [
    ...(table.title ? [createHeading(table.title, HeadingLevel.HEADING_2)] : []),
    ...(table.note ? [createParagraph({ text: table.note, keepNext: true })] : []),
    createTable({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ tableHeader: true, children: table.head.map(cell => createTableHeaderCell(cell)) }),
        ...table.body.map((row, index) => new TableRow({
          children: row.map((cell, column) => createTableCell(cell,
            (table.numericColumns ? table.numericColumns.includes(column) : column > 0) ? AlignmentType.RIGHT : bodyAlignment,
            index === table.body.length - 1 && Boolean(table.total),
            table.highlightedRows?.includes(index) ?? [t("total"), t("net"), t("totalCharges")].includes(row[0]))),
        })),
        ...(table.total ? [new TableRow({
          children: table.total.map((cell, column) => createTableCell(cell,
            column ? AlignmentType.RIGHT : bodyAlignment, false, true)),
        })] : []),
      ],
    }),
  ]);

  const wordNarrative = (value: string | undefined) => (value || t("notProvided"))
    .split(/\r?\n[ \t]*\r?\n/u).map(text => {
      const inputRtl = startsRightToLeft(text);
      return createParagraph({ text, bidirectional: inputRtl, alignment: rtl && !inputRtl ? AlignmentType.RIGHT : undefined, spacing: { after: 135 } });
    });

  const shortFields = (fields: Array<[string, string?]>) => {
    if (!fields.length) return [];
    const noBorder = { style: BorderStyle.NONE };
    return [createTable({
      width: { size: 100, type: WidthType.PERCENTAGE },
      columnWidths: [3850, 6016],
      layout: TableLayoutType.FIXED,
      borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder,
        insideHorizontal: noBorder, insideVertical: noBorder },
      rows: fields.map(([label, value]) => new TableRow({
        cantSplit: true,
        children: [label, value || t("notProvided")].map((text, index) => new TableCell({
          width: { size: index === 0 ? 3850 : 6016, type: WidthType.DXA },
          margins: { ...wordCellMargins, top: 48, bottom: 48 },
          children: [createParagraph({
            alignment: bodyAlignment,
            bidirectional: rtl || startsRightToLeft(text),
            spacing: { after: 0, line: 245 },
            children: wordRuns(formatText(rtl && /^[+−-]?\d[\d.,\s]*%$/u.test(text)
              ? wordBidiNumbers(text.replace(/ (?!.* )/u, "\u00a0")) : text), { size: 21, bold: index === 0 }),
          })],
        })),
      })),
    })];
  };

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: { ascii: "Calibri", hAnsi: "Calibri", cs: "Arial" },
            language: { value: language === "ar" ? "ar-TN" : "fr-TN", bidirectional: "ar-TN" },
            size: 21,
            sizeComplexScript: 21,
          },
          paragraph: {
            spacing: { line: 276 }, // 1.15 lines * 240
            alignment: bodyAlignment,
            ...(rtl ? { bidirectional: true } : {}),
          },
        },
        heading1: {
          run: { font: "Calibri", size: 32, bold: true, color: documentPalette.primary },
          paragraph: { spacing: { before: 240, after: 120 } },
        },
        heading2: {
          run: { font: "Calibri", size: 28, bold: true, color: documentPalette.primary },
          paragraph: { spacing: { before: 240, after: 120 } },
        },
        heading3: {
          run: { font: "Calibri", size: 24, bold: true },
          paragraph: { spacing: { before: 240, after: 120 } },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1020, right: 1020, bottom: 1120, left: 1020 },

        },
      },
      footers: { default: new Footer({
        children: [createParagraph({
          alignment: rtl ? AlignmentType.END : AlignmentType.RIGHT,
          bidirectional: rtl,
          children: [...wordRuns((short?.title ?? t("title")) + "   ", { size: 17, color: documentPalette.muted }),
            new TextRun({ children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES], size: 17, color: documentPalette.muted })],
        })],
      }) },
      children: short ? [
        createHeading(short.title, HeadingLevel.TITLE),
        createLabelValue(t("projectTitle"), data.projectTitle),
        ...short.sections.flatMap(section => [
          createHeading(section.heading, HeadingLevel.HEADING_1, ["project", "investment", "operating", "swot"].includes(section.key)),
          ...(section.key === "conclusion" ? (section.fields ?? []).flatMap(([label, value]) =>
            [createHeading(label, HeadingLevel.HEADING_2), ...wordNarrative(value)]) : shortFields(section.fields ?? [])),
          ...(section.tables ?? []).flatMap(wordFinancialTable),
          ...shortFields(section.after ?? []),
        ]),
      ] : [
        createParagraph({
          children: [...wordRuns(t("coverTitle"), { size: 54, bold: true, color: documentPalette.primary })],
          alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 2500, after: 380 },
        }),
        createParagraph({
          children: wordRuns(data.projectTitle?.trim() || t("untitled"), { size: 38, bold: true, color: documentPalette.ink }),
          alignment: AlignmentType.CENTER, bidirectional: startsRightToLeft(data.projectTitle || ""),
          spacing: { after: 230 },
        }),
        createParagraph({
          children: [...wordRuns(reference, { size: 20, color: documentPalette.muted })],
          alignment: AlignmentType.CENTER, spacing: { after: 510 },
        }),
        ...coverDetails(data, t).flatMap(([label, value]) => [
          createParagraph({
            children: [...wordRuns(label, { size: 19, color: documentPalette.muted })],
            alignment: AlignmentType.CENTER, keepNext: true, spacing: { after: 45 },
          }),
          createParagraph({
            children: wordRuns(value, { size: 26, color: documentPalette.ink }),
            alignment: AlignmentType.CENTER, bidirectional: startsRightToLeft(value), spacing: { after: 280 },
          }),
        ]),
        createParagraph({ children: [new PageBreak()] }),

        createHeading(t("promoterSection"), HeadingLevel.HEADING_1),
        ...promoterDocumentFields(data).map(([label, value]) => createLabelValue(label, value)),

        createHeading(t("qualificationsSection"), HeadingLevel.HEADING_1),
        ...(data.scientificDiplomas.length || data.professionalDiplomas.length ? [
          createParagraph({ children: [...wordRuns(t("degreesHeading"), { bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
          createTable({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [createTableHeaderCell(t("degree")), createTableHeaderCell(t("institution")), createTableHeaderCell(t("yearColumn"))] }),
              ...[...data.scientificDiplomas, ...data.professionalDiplomas].map(d => new TableRow({
                children: [createTableCell(d.diplomaName), createTableCell(d.institution), createTableCell(d.yearObtained)]
              }))
            ]
          })
        ] : []),
        ...(data.experienceItems && data.experienceItems.length > 0 ? [
          createParagraph({ children: [...wordRuns(t("experienceHeading"), { bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
          createTable({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [createTableHeaderCell(t("position")), createTableHeaderCell(t("employer")), createTableHeaderCell(t("duration")), createTableHeaderCell(t("period"))] }),
              ...data.experienceItems.map(e => new TableRow({
                children: [createTableCell(e.position), createTableCell(e.institution), createTableCell(e.duration),
                  createTableCell([e.startDate, e.endDate].filter(Boolean).join(" – ") || "—")]
              }))
            ]
          })
        ] : []),

        ...(data.trainings.length || data.otherTrainings.length
          ? [createLabelValue(t("training"), [...data.trainings, ...data.otherTrainings].join(", "))] : []),
        createHeading(t("projectSection"), HeadingLevel.HEADING_1),
        ...projectDocumentFields(data, t).map(([label, value]) => createLabelValue(label, value)),
        createHeading(t("activityWord"), HeadingLevel.HEADING_2),
        ...wordNarrative(data.projectDescription),
        createLabelValue(t("projectBenefits"), data.projectAdvantages),
        createLabelValue(t("authorizations"), data.projectAuthorizations),
        createHeading(t("creditSection"), HeadingLevel.HEADING_1),
        ...creditDocumentFields(data, language).map(([label, value]) => createLabelValue(label, value)),

        createHeading(t("riskSection"), HeadingLevel.HEADING_1),
        createLabelValue(t("existingBtsLoan"), data.hasBtsCredit ? t("yes") : data.riskBtsAnswered ? t("no") : t("toConfirm")),
        ...(data.hasBtsCredit ? [createParagraph({ text: data.btsCreditDetails })] : []),
        createLabelValue(t("bankCredit"), data.hasBankCredit ? t("yes") : data.riskBankAnswered ? t("no") : t("toConfirm")),
        ...(data.hasBankCredit ? [createParagraph({ text: data.bankCreditDetails })] : []),
        createLabelValue(t("guarantees"), data.hasGuarantees ? t("yes") : data.guaranteesAnswered ? t("no") : t("toConfirm")),
        ...(data.hasGuarantees ? [createParagraph({ text: data.guaranteesDetails })] : []),

        createHeading(t("investmentSectionWord"), HeadingLevel.HEADING_1),
        ...(data.equipments?.length ? wordFinancialTable(documentEquipmentTable(data)) : []),

        ...(data.projectNature === 'extension' && data.existingEquipments && data.existingEquipments.length > 0 ? [
          createParagraph({ children: [...wordRuns(t("existingEquipmentWord"), { bold: true, color: documentPalette.primary })], spacing: { before: 300, after: 100 } }),
          createTable({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [
                createTableHeaderCell(t("description")),
                createTableHeaderCell(t("purchasePrice")),
                createTableHeaderCell(t("purchaseYear")),
                createTableHeaderCell(t("durationYears")),
                createTableHeaderCell(t("remainingYears")),
                createTableHeaderCell(t("annualAmortization")),
              ]}),
              ...data.existingEquipments.map(e => {
                const currentYear = data.referenceYear ?? new Date().getFullYear();
                const yearsElapsed = currentYear - e.acquisitionYear;
                const duration = effectiveAmortizationDuration(e);
                const remaining = Math.max(0, duration - yearsElapsed);
                return new TableRow({
                  children: [
                    createTableCell(e.name),
                    createTableCell(formatAmount(e.purchasePrice), AlignmentType.RIGHT),
                    createTableCell(String(e.acquisitionYear)),
                    createTableCell(`${duration.toLocaleString("fr-TN", { maximumFractionDigits: 2 })}` + t("yearsSuffix")),
                    createTableCell(`${remaining.toLocaleString("fr-TN", { maximumFractionDigits: 2 })}` + t("yearsSuffix")),
                    createTableCell(formatAmount(existingEquipmentAnnualAmortization(e)), AlignmentType.RIGHT),
                  ]
                });
              })
            ]
          })
        ] : []),

        createParagraph({ children: [...wordRuns(t("financingHeadingWord"), { bold: true })], keepNext: true, spacing: { before: 300, after: 100 } }),
        createTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true,
              children: [
                createTableHeaderCell(t("fundingUses")),
                createTableHeaderCell(t("amount")),
                createTableHeaderCell(t("fundingSources")),
                createTableHeaderCell(t("amount")),
              ]
            }),
            ...[
              [t("investmentGross"), formatAmount(invRes.totalTTC), t("personalContribution"), formatAmount(data.personalContribution)],
              [t("startupCost"), formatAmount(data.startupCosts), t("grants"), formatAmount(data.grantAmount)],
              [t("fittingCost"), formatAmount(data.amenagements || 0), t("allocation"), formatAmount(data.dotation)],
              [t("workingCapital"), workingCapitalDisplay(data, formatAmount, language), t("bankLoan"), formatAmount(data.bankLoan)],
              ["", "", t("otherFunding"), formatAmount(data.otherFunding)],
              [t("totalNeeds"), formatAmount(finPlan.uses), t("totalResources"), formatAmount(finPlan.resources)],
            ].map(row => new TableRow({
              children: [
                createTableCell(row[0]),
                createTableCell(row[1], AlignmentType.RIGHT),
                createTableCell(row[2]),
                createTableCell(row[3], AlignmentType.RIGHT),
              ]
            }))
          ]
        }),

        ...workingCapitalDocumentFields(data, language).map(([label, value]) => createLabelValue(label, value)),
        createHeading(t("marketSection"), HeadingLevel.HEADING_1),

        createParagraph({ children: [...wordRuns(t("productsCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.productsDescription),

        createParagraph({ children: [...wordRuns(t("processCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.manufacturingProcess),

        createParagraph({ children: [...wordRuns(t("customersCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.targetAudience),

        createParagraph({ children: [...wordRuns(t("competitionCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.marketStudy),

        createParagraph({ children: [...wordRuns(t("locationRationaleCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.locationDescription),

        // ── 7P Marketing Mix table ──
        createParagraph({
          children: [...wordRuns(t("marketingHeading"), { bold: true, color: documentPalette.primary, size: 24 })],
          spacing: { before: 300, after: 150 }
        }),
        createTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true,
              children: [
                createTableHeaderCell(t("marketingAxis")),
                createTableHeaderCell(t("content")),
              ]
            }),
            ...[
              [t("product"),         data.marketingP1_product],
              [t("price"),            data.marketingP2_price],
              [t("distribution"),    data.marketingP3_place],
              [t("promotion"),   data.marketingP4_promotion],
              [t("people"),       data.marketingP5_people],
              [t("processMarketing"),       data.marketingP6_process],
              [t("physicalEvidence"), data.marketingP7_physicalEvidence],
            ].map(([label, val]) => new TableRow({
              children: [
                new TableCell({
                  width: { size: 28, type: WidthType.PERCENTAGE },
                  children: [createParagraph({ children: [...wordRuns(label as string, { bold: true, size: 20, font: "Calibri" })] })],
                  shading: { fill: "EBF2FF", type: ShadingType.CLEAR, color: "auto" },
                }),
                new TableCell({
                  children: [createParagraph({ children: [...wordRuns(val as string || t("notProvided"), { size: 20, font: "Calibri" })] })],
                }),
              ]
            })),
            // Fallback row if no 7P filled
            ...( ![data.marketingP1_product, data.marketingP2_price, data.marketingP3_place,
                   data.marketingP4_promotion, data.marketingP5_people, data.marketingP6_process,
                   data.marketingP7_physicalEvidence].some(v => v && v.trim()) && data.marketingStrategy
              ? [new TableRow({
                  children: [
                    createTableCell(t("commercialStrategy")),
                    createTableCell(data.marketingStrategy),
                  ]
                })]
              : []
            ),
          ]
        }),

        createParagraph({ spacing: { after: 200 } }),

        createParagraph({ children: [...wordRuns(t("salesBreakdownCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.salesBreakdown),

        createParagraph({ children: [...wordRuns(t("purchasesCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.purchasingBreakdown),

        createParagraph({ children: [...wordRuns(t("suppliersCaption"), { bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.suppliers),

        createHeading(t("profitabilitySection"), HeadingLevel.HEADING_1),

        ...wordFinancialTable(annual.turnover),
        ...documentChargeTables(data, operatingYears, reconciliation).flatMap(wordFinancialTable),
        ...wordFinancialTable(annual.external),
        ...wordFinancialTable(annual.tax),
        ...documentFiscalTables(data, operatingYears).flatMap(wordFinancialTable),

        ...documentAmortizationTables(results, operatingYears.length, language).flatMap(wordFinancialTable),
        ...(results.detailedAmortization.length ? [
          createParagraph({ text: t("maximumRates") + t("amortizationDecree") + ".", spacing: { after: 120 } }),
        ] : []),

        // 8.7 Charges Financières
        ...(results.loanRepayment && results.loanRepayment.length > 0 ? [
          createParagraph({ children: [...wordRuns(t("loanCharges"), { bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
          createTable({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [createTableHeaderCell(t("yearColumn")), createTableHeaderCell(t("principal")), createTableHeaderCell(t("interest")), createTableHeaderCell(t("annualRepayment")), createTableHeaderCell(t("outstanding"))] }),
              ...results.loanRepayment.map(l => new TableRow({
                children: [createTableCell(t("yearPrefix") + l.year), createTableCell(formatAmount(l.principal), AlignmentType.RIGHT), createTableCell(formatAmount(l.interest), AlignmentType.RIGHT), createTableCell(formatAmount(l.total), AlignmentType.RIGHT), createTableCell(formatAmount(l.remainingBalance), AlignmentType.RIGHT)]
              }))
            ]
          })
        ] : []),


        ...(flowNote ? [createParagraph({ text: flowNote })] : []),
        ...reconciliation.map(row => createParagraph({ text: reconciliationText(row) })),
        ...documentOperatingTables(data, results).flatMap(wordFinancialTable),

        createParagraph({ children: [...wordRuns(t("cruiseHeading", { year: results.summary.cruiseYear }), { bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        createTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell(t("description")), createTableHeaderCell(t("yearPrefix") + results.summary.cruiseYear)] }),
            new TableRow({ children: [createTableCell(t("turnoverUpper")), createTableCell(formatAmount(cruise.turnover), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("materialsPurchases")), createTableCell(`(${formatAmount(cruise.materialsCost)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("personnelWord")), createTableCell(`(${formatAmount(cruise.personnelCost)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("externalUpper")), createTableCell(`(${formatAmount(cruise.servicesExterieursTotal)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("otherExternalUpper")), createTableCell(`(${formatAmount(cruise.autresServicesExterieursTotal)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("amortization")), createTableCell(`(${formatAmount(cruise.amortization)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("financialUpper")), createTableCell(`(${formatAmount(cruise.financialCharges)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("preTaxUpper")), createTableCell(formatAmount(cruise.preTaxIncome), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("taxesUpper")), createTableCell(`(${formatAmount(cruise.totalTaxes)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("netUpper")), createTableCell(formatAmount(cruise.netResult), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("cafUpper")), createTableCell(formatAmount(cruise.cashFlow), AlignmentType.RIGHT)] }),
          ]
        }),

        createParagraph({ children: [...wordRuns(t("projectionNote", { turnover: data.turnoverGrowthRate, expenses: data.expensesGrowthRate }), { italics: true, size: 18 })], spacing: { before: 100, after: 100 } }),

        createParagraph({ text: t("performanceHeading"), heading: HeadingLevel.HEADING_2, keepNext: true, keepLines: true, spacing: { before: 400, after: 200 } }),
        createParagraph({ children: [...wordRuns(t("costAnalysis"), { bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        createTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableCell(t("fixedCosts")), createTableCell(formatAmount(results.summary.fixedCostsCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("variableCosts")), createTableCell(formatAmount(results.summary.variableCostsCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("contributionMargin")), createTableCell(formatAmount(results.summary.contributionMarginCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("breakEvenTurnover")), createTableCell(summaryBreakEven(results.summary), AlignmentType.RIGHT)] }),
          ]
        }),

        createParagraph({ children: [...wordRuns(t("profitabilityIndicators"), { bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        createTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableCell(t("npv")), createTableCell(loanInputsComplete(data) ? formatCurrency(results.summary.van) : t("loanScheduleReview"), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("irr")), createTableCell(!loanInputsComplete(data) ? t("loanScheduleReview") : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + "%" : t("irrMissing"), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell(t("payback")), createTableCell(paybackText(results.summary.payback), AlignmentType.RIGHT)] }),
          ]
        }),

        ...[charts.filter(figure => figure.group === "threshold"), charts.filter(figure => figure.group === "cash")]
          .flatMap((figures, index) => figures.length ? [
            createParagraph({ children: [new PageBreak()] }),
            createHeading(index === 0 ? t("thresholdCharts") : t("cashCharts"), HeadingLevel.HEADING_2),
            ...figures.flatMap(figure => [
              createParagraph({
                children: [...wordRuns(figure.title, { bold: true })],
                keepNext: true, spacing: { before: 130, after: 55 },
              }),
              createParagraph({
                alignment: AlignmentType.CENTER,
                children: [new ImageRun({
                  type: "png", data: figure.bytes, transformation: fitChart(figure, 560, 330),
                  altText: { title: figure.title, description: figure.title, name: figure.title },
                })],
              }),
            ]),
          ] : []),

        createHeading(t("swotHeading"), HeadingLevel.HEADING_1),
        createTable({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell(t("strengths")), createTableHeaderCell(t("weaknesses"))] }),
            new TableRow({ children: [createTableCell(data.strengths || "-"), createTableCell(data.weaknesses || "-")] }),
            new TableRow({ tableHeader: true, children: [createTableHeaderCell(t("opportunities")), createTableHeaderCell(t("threats"))] }),
            new TableRow({ children: [createTableCell(data.opportunities || "-"), createTableCell(data.threats || "-")] }),
          ]
        }),

        createHeading(t("conclusionHeading"), HeadingLevel.HEADING_1),
        createHeading(t("conclusion"), HeadingLevel.HEADING_2),
        ...wordNarrative(data.conclusion),
        createHeading(t("advice"), HeadingLevel.HEADING_2),
        ...wordNarrative(data.editorAdvice),
        createHeading(t("bankArea"), HeadingLevel.HEADING_1),
        createLabelValue(t("branchOpinion"), "________________________________"),
        createLabelValue(t("signatureStamp"), "________________________________"),
      ]
    }]
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, t("wordFilePrefix") + "_" + documentFileName(data, t) + ".docx");
};

export const exportToJson = (data: BusinessPlanData, auditReport?: string | null): void => {
  const json = JSON.stringify(createProjectBackup(data, auditReport), null, 2);
  saveAs(new Blob([json], { type: "application/json;charset=utf-8" }), `BusinessPlan_${(data.projectTitle || "BP").replace(/\s+/g, "_")}.json`);
};

export const exportBusinessPlan = async (data: BusinessPlanData, format: ExportFormat, auditReport?: string | null): Promise<void> => {
  if (format === "pdf-share" || format === "docx") {
    const language = projectLanguage(data.documentLanguage);
    if (!equipmentInputsComplete(data.equipments ?? [])) throw new Error(documentTranslator(language)("investmentValidation"));
    if (isSimplified(data) && !hasValidSimplifiedConclusion(data.conclusion, language)) {
      throw new Error(simplifiedTranslator(language)("conclusionReview"));
    }
  }
  if (format === "pdf") return exportToPDF(data, createProjectBackup(data, auditReport));
  if (format === "pdf-share") return exportToPDF(data);
  if (format === "json") return exportToJson(data, auditReport);
  return exportToDocx(data);
};
