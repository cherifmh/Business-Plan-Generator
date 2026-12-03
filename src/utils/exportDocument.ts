import jsPDF from "jspdf";
import { drawDocumentTable, pdfMargin } from "./documentPdf";
import { setupUnicodePdf, startsRightToLeft } from "./documentUnicode";
import { documentAmortizationTables, documentChargeTables, documentEquipmentTable, documentOperatingTables, documentPalette, formatAmount, formatCurrency, promoterDocumentFields, type DocumentChargeTable } from "./documentData";
import { DocumentParagraph as Paragraph, DocumentTable as Table, wordRuns, wordCellMargins, wordTotalShading } from "./documentWord";
import { Document, Packer, TextRun, HeadingLevel, Footer, PageNumber, TableRow, TableCell, WidthType, BorderStyle, AlignmentType, ShadingType, ImageRun, PageBreak } from "docx";
import { saveAs } from "file-saver";
import { BusinessPlanData, ExportFormat, AmortizationRow, LoanRepaymentRow } from "@/types/businessPlan";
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
import {
  AMORTIZATION_DECREE,
  effectiveAmortizationDuration,
  formatRate,
  getAmortizationCategory,
} from "@/data/amortizationCategories";
import { creditDocumentFields, workingCapitalDocumentFields, workingCapitalDisplay } from "./projectReview";
import { createProjectBackup, MODEL_REFERENCE } from "@/data/projectModel";
import { extractJsonFromPdf, embedJsonInPdf, downloadBytes, SavedProjectFile } from "./pdfAttachments";

interface jsPDFWithAutoTable extends jsPDF {
  lastAutoTable: {
    finalY: number;
  };
}

const reconciliationText = (row: ReturnType<typeof manualCostReconciliation>[number]) =>
  `An ${row.year} · ${row.label} · Base ${formatAmount(row.baseline)} · Ajustement ${formatAmount(row.difference)} · Retenu ${formatAmount(row.retained)} TND`;

const formatLegalStructure = (value: string | undefined): string => {
  if (!value) return "Non spécifié";
  const structures: Record<string, string> = {
    PP: "Personne Physique",
    SUARL: "SUARL",
    SARL: "SARL",
    SA: "SA",
    "Auto entrepreneur": "Auto entrepreneur",
  };
  return structures[value] || value;
};

const projectDocumentFields = (data: BusinessPlanData): [string, string | undefined][] => [
  ["Titre du projet", data.projectTitle],
  ["Localisation", data.projectLocation],
  ["Nature du projet", data.projectNature === "extension" ? "Extension" : data.projectNature === "creation" ? "Création" : data.projectNature],
  ["Superficie du local", data.projectAreaSize == null ? undefined : data.projectAreaSize + " m²"],
  ["Structure juridique", formatLegalStructure(data.legalStructure)],
];

const formatText = (text: string | undefined): string => {
  if (!text) return "";
  return text.replace(/[ \t]*:[ \t]+/g, " : ");
};

export const exportToPDF = async (data: BusinessPlanData, payload?: SavedProjectFile): Promise<void> => {
  const pdf = new jsPDF({ format: "a4", compress: true, putOnlyUsedFonts: true });
  await setupUnicodePdf(pdf, jsPDF, data);
  const pageWidth = pdf.internal.pageSize.width;
  const margin = pdfMargin;
  let yPosition = 20;
  const keepWithNextRow = () => {
    if (yPosition > 248) { pdf.addPage(); yPosition = 20; }
  };

  // Helpers
  const addTitle = (text: string) => {
    pdf.setFontSize(16); // 16pt for Main Title
    pdf.setTextColor(0, 102, 204);
    pdf.setFont("helvetica", "bold");
    const formatted = formatText(text);
    const textWidth = pdf.getTextWidth(formatted);
    pdf.text(formatted, (pageWidth - textWidth) / 2, yPosition);
    yPosition += 15;
  };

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
    pdf.text(formatText(text.toUpperCase()), margin + 5, yPosition + 7);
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
      pdf.text("Plan d’affaires", margin, 288);
      pdf.text(i + " / " + pageCount, pageWidth - margin, 288, { align: "right" });
    }
  };

  const addTextLines = (value: string, height = 4.7, left = margin) => {
    for (const paragraph of value.split(/\r?\n/u)) {
      const rtl = startsRightToLeft(paragraph);
      const lines: string[] = pdf.splitTextToSize(paragraph, pageWidth - margin - left);
      for (const line of lines) {
        if (yPosition + height > 276) { pdf.addPage(); yPosition = 20; }
        pdf.text(line, rtl ? pageWidth - margin : left, yPosition, { align: rtl ? "right" : "left", isInputRtl: rtl });
        yPosition += height;
      }
    }
  };

  const addField = (label: string, value: string | number | undefined) => {
    if (yPosition > 259) { pdf.addPage(); yPosition = 20; }
    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");
    pdf.text(formatText(label), margin, yPosition);
    pdf.setFont("helvetica", "normal");
    addTextLines(value?.toString() || "Non renseigné", 4.7, margin + 48);
    yPosition += 2;
  };

  const addLongText = (label: string, value: string | undefined) => {
    if (yPosition > 257) { pdf.addPage(); yPosition = 20; }
    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor("#" + documentPalette.primary);
    pdf.text(label, margin, yPosition);
    yPosition += 5;
    pdf.setTextColor("#" + documentPalette.ink);
    pdf.setFont("helvetica", "normal");
    addTextLines(value || "Non renseigné");
    yPosition += 4;
  };

  const drawFinancialTable = (table: DocumentChargeTable, section = true) => {
    if (section) addHeader(table.title);
    else {
      keepWithNextRow();
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor("#" + documentPalette.primary);
      pdf.text(table.title, margin, yPosition);
      yPosition += 4.5;
    }
    if (table.note) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor("#" + documentPalette.ink);
      addTextLines(table.note, 4);
      yPosition += 2;
    }
    drawDocumentTable(pdf, {
      startY: yPosition,
      head: [table.head],
      body: table.body,
      foot: table.total ? [table.total] : undefined,
      columnStyles: Object.fromEntries(table.head.slice(1).map((_, index) => [index + 1, { halign: "right" }])),
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 8;
  };

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(24);
  pdf.setTextColor("#" + documentPalette.primary);
  pdf.text("Plan d’affaires", margin, yPosition);
  yPosition += 11;
  pdf.setFontSize(17);
  addTextLines(data.projectTitle || "Sans titre", 7);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor("#" + documentPalette.muted);
  addTextLines(MODEL_REFERENCE + "  ·  " + new Date().toLocaleDateString("fr-FR"), 5);
  yPosition += 5;

  addHeader("1. INFORMATIONS SUR LE PROMOTEUR");
  for (const [label, value] of promoterDocumentFields(data)) addField(label, value);

  // --- SECTION 2 & 3: QUALIFICATIONS ---
  addHeader("2. QUALIFICATIONS ET EXPÉRIENCES");
  if (data.scientificDiplomas.length || data.professionalDiplomas.length) {
    pdf.setFont("helvetica", "bold");
    pdf.text("Diplômes Scientifiques / Professionnels :", margin, yPosition);
    yPosition += 5;
    drawDocumentTable(pdf, {
      startY: yPosition,
      head: [['Diplôme', 'Établissement', 'Année']],
      body: [...data.scientificDiplomas, ...data.professionalDiplomas].map(d => [d.diplomaName, d.institution, d.yearObtained]),
      theme: 'striped',
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (data.experienceItems && data.experienceItems.length > 0) {
    pdf.setFont("helvetica", "bold");
    pdf.text("Expériences Professionnelles Détallées :", margin, yPosition);
    yPosition += 5;
    drawDocumentTable(pdf, {
      startY: yPosition,
      head: [['Poste', 'Organisme', 'Durée', 'Période']],
      body: data.experienceItems.map(e => [e.position, e.institution, e.duration, `${e.startDate || ""} - ${e.endDate || ""}`]),
      theme: 'striped',
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (data.trainings.length || data.otherTrainings.length) addField("Formations", [...data.trainings, ...data.otherTrainings].join(", "));

  // --- SECTION 3: PROJET ---
  addHeader("3. PRÉSENTATION DU PROJET");
  for (const [label, value] of projectDocumentFields(data)) addField(label, value);
  addLongText("Description de l'activité", data.projectDescription);
  addLongText("Avantages du projet", data.projectAdvantages);
  addLongText("Autorisations administratives", data.projectAuthorizations);

  addHeader("4. CRÉDIT SOLLICITÉ");
  creditDocumentFields(data).forEach(([label, value], index) => {
    if (index === 3 || label === "Justification du crédit") addLongText(label, value);
    else addField(label, value);
  });

  // --- SECTION 5: CENTRALE RISQUE ---
  addHeader("5. CENTRALE DES RISQUES ET GARANTIES");
  addField("Crédit BTS en cours", data.hasBtsCredit ? "OUI" : data.riskBtsAnswered ? "NON" : "À confirmer");
  if (data.hasBtsCredit) addLongText("Détails BTS", data.btsCreditDetails);
  addField("Crédit Système Bancaire en cours", data.hasBankCredit ? "OUI" : data.riskBankAnswered ? "NON" : "À confirmer");
  if (data.hasBankCredit) addLongText("Détails Bancaires", data.bankCreditDetails);
  addField("Garanties réelles prévues", data.hasGuarantees ? "OUI" : data.guaranteesAnswered ? "NON" : "À confirmer");
  if (data.hasGuarantees) addLongText("Détails des garanties", data.guaranteesDetails);

  // --- SECTION 6: INVESTISSEMENT ---
  addHeader("6. PLAN D'INVESTISSEMENT ET DE FINANCEMENT");

  if (data.equipments?.length) {
    drawFinancialTable(documentEquipmentTable(data), false);
  }
  if (!equipmentInputsComplete(data.equipments ?? [])) {
    addLongText("Investissement à compléter", "Les résultats financiers sont provisoires. Le plan reprend les montants calculables.");
  }

  // 6.1bis Équipements Existants (Extension uniquement)
  if (data.projectNature === 'extension' && data.existingEquipments && data.existingEquipments.length > 0) {
    const currentYear = data.referenceYear ?? new Date().getFullYear();
    if (yPosition > 220) { pdf.addPage(); yPosition = 20; }
    pdf.setFont("helvetica", "bold");
    pdf.text("6.1bis Équipements Existants (en TND) :", margin, yPosition);
    yPosition += 5;
    drawDocumentTable(pdf, {
      startY: yPosition,
      head: [["Désignation", "Prix d'achat", "Année d'acq.", "Durée (ans)", "Années rest.", "Amort./an"]],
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
  pdf.text("6.2 Schéma de Financement (Plan Global) (en TND) :", margin, yPosition);
  yPosition += 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [['BESOINS (Emplois)', 'Montant', 'RESSOURCES (Financement)', 'Montant']],
    body: [
      ['Investissements TTC', formatAmount(invRes.totalTTC), 'Apport Personnel', formatAmount(data.personalContribution)],
      ['Frais d\'établissement', formatAmount(data.startupCosts), 'Subventions', formatAmount(data.grantAmount)],
      ['Aménagements', formatAmount(data.amenagements || 0), 'Dotation', formatAmount(data.dotation)],
      ['Fonds de Roulement', workingCapitalDisplay(data, formatAmount), 'Crédit bancaire', formatAmount(data.bankLoan)],
      ['', '', 'Autres Ressources', formatAmount(data.otherFunding)],
      ['TOTAL DES BESOINS', formatAmount(finPlan.uses), 'TOTAL DES RESSOURCES', formatAmount(finPlan.resources)]
    ],
    theme: 'striped',
    columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  for (const [label, value] of workingCapitalDocumentFields(data)) addLongText(label, value);

  // --- SECTION 7: MARCHÉ ---
  yPosition += 3;
  addHeader("7. ÉTUDE DE MARCHÉ ET STRATÉGIE COMMERCIALE");
  addLongText("Description des produits/services", data.productsDescription);
  addLongText("Procédé de fabrication / Mode opératoire", data.manufacturingProcess);
  addLongText("Clientèle cible", data.targetAudience);
  addLongText("Marché et Concurrence", data.marketStudy);
  addLongText("Justification du choix de l'emplacement", data.locationDescription);

  // ── 7P Marketing Mix table — toujours affiché ──
  if (yPosition > 220) { pdf.addPage(); yPosition = 20; }
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor("#" + documentPalette.primary);
  pdf.text("STRATÉGIE MARKETING — LES 7P DU MARKETING MIX :", margin, yPosition);
  yPosition += 6;
  pdf.setTextColor(0, 0, 0);
  const p7Rows: [string, string][] = [
    ["P1 — Produit",          data.marketingP1_product         || "Non renseigné"],
    ["P2 — Prix",             data.marketingP2_price            || "Non renseigné"],
    ["P3 — Distribution",     data.marketingP3_place            || "Non renseigné"],
    ["P4 — Communication",    data.marketingP4_promotion        || "Non renseigné"],
    ["P5 — Personnel",        data.marketingP5_people           || "Non renseigné"],
    ["P6 — Processus",        data.marketingP6_process          || "Non renseigné"],
    ["P7 — Preuve Physique",  data.marketingP7_physicalEvidence || "Non renseigné"],
  ];
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [["Axe Marketing", "Contenu"]],
    body: p7Rows,
    theme: "striped",
    headStyles: { fillColor: "#" + documentPalette.primary, fontSize: 9 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 42 }, 1: { cellWidth: "auto" } },
    styles: { fontSize: 8, valign: "top", overflow: "linebreak" },
    margin: { left: margin, right: margin },
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  addLongText("Ventilation des ventes et délais paiement", data.salesBreakdown);
  addLongText("Ventilation des achats et règlements", data.purchasingBreakdown);
  addLongText("Principaux fournisseurs identifiés", data.suppliers);

  // --- SECTION 8: RENTABILITÉ ---
  keepWithNextRow();
  addHeader("8. ÉTUDE DE RENTABILITÉ DÉTAILLÉE");

  const results = calculateOperatingResults(data);
  // L'année 0 (pré-exploitation / avant crédit) ne doit pas ajouter de
  // colonne aux tableaux de détail. Elle reste dans le tableau
  // d'exploitation prévisionnel (8.8).
  const operatingYears = data.includeYearZero ? results.years.slice(1) : results.years;
  const cruise = results.summary.cruiseYearData;

  // 8.1 Chiffre d'Affaires (7 Ans)
  pdf.setFont("helvetica", "bold");
  pdf.text("8.1 Chiffre d'Affaires Prévisionnel (en TND) :", margin, yPosition);
  yPosition += 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [['Année', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
    body: [
      ['Chiffre d\'Affaires', ...operatingYears.map(y => formatAmount(y.turnover))]
    ],
    theme: 'striped',
    columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => {
      acc[i + 1] = { halign: 'right' };
      return acc;
    }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  const reconciliation = manualCostReconciliation(data, results);
  for (const table of documentChargeTables(data, operatingYears, reconciliation)) drawFinancialTable(table);

  // 8.4 Charges Extérieures (Projections)
  if (yPosition > 235) { pdf.addPage(); yPosition = 20; }
  pdf.setFont("helvetica", "bold");
  pdf.text(`8.4 Charges extérieures (projections sur ${operatingYears.length} ans, en TND)`, margin, yPosition);
  yPosition += 5;

  const extChargeLabels: Record<string, string> = {
    rent: "Loyer", utilities: "Énergie (Eau, Élec)", maintenance: "Entretien", insurance: "Assurance", fuel: "Carburant",
    telecom: "Télécom", advertising: "Publicité", bankFees: "Frais Bancaires", other: "Divers"
  };

  const extChargeRows = Object.keys(data.externalCharges || {}).map(key => {
    const baseVal = (data.externalCharges as unknown as Record<string, number>)[key] || 0;
    return [
      extChargeLabels[key] || key,
      ...operatingYears.map((y, i) => {
        const growth = Math.pow(1 + (data.expensesGrowthRate || 0) / 100, i);
        return formatAmount(baseVal * growth);
      })
    ];
  });
  // Add total row
  extChargeRows.push(['TOTAL CHARGES EXT.', ...operatingYears.map(y => formatAmount(y.externalChargesTotal))]);

  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [['Charge', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
    body: extChargeRows,
    theme: 'striped',
    styles: { fontSize: 8 },
    columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 1] = { halign: 'right' }; return acc; }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // 8.5 Fiscalité & Taxes
  pdf.setFont("helvetica", "bold");
  keepWithNextRow();
  pdf.text("8.5 Fiscalité & Taxes (en TND) :", margin, yPosition);
  yPosition += 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [['Désignation', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
    body: [
      ['TCL (Taxe Collectivités)', ...operatingYears.map(y => formatAmount(y.tcl))],
      ['Impôt sur Sociétés', ...operatingYears.map(y => formatAmount(y.corporateTax))],
      ['TOTAL FISCALITÉ', ...operatingYears.map(y => formatAmount(y.totalTaxes))]
    ],
    theme: 'striped',
    columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 1] = { halign: 'right' }; return acc; }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  if (results.detailedAmortization.length) {
    for (const table of documentAmortizationTables(results, operatingYears.length)) drawFinancialTable(table, false);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    addTextLines("Taux maximums linéaires — " + AMORTIZATION_DECREE + ".", 4);
    yPosition += 3;
  }

  // 8.7 Charges Financières
  if (results.loanRepayment && results.loanRepayment.length > 0) {
    pdf.setFont("helvetica", "bold");
    keepWithNextRow();
    pdf.text("8.7 Tableau des Charges Financières (Crédit) (en TND) :", margin, yPosition);
    yPosition += 5;
    drawDocumentTable(pdf, {
      startY: yPosition,
      head: [['Année', 'Principal', 'Intérêts', 'Paiements de l’année', 'Restant Dû']],
      body: results.loanRepayment.map(l => [
        `An ${l.year}`,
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

  const flowNote = historicalFlowNote(data);
  if (flowNote) addLongText("Lecture de l’année 0", flowNote);
  if (reconciliation.length) addLongText("Rapprochement des ajustements manuels", reconciliation.map(reconciliationText).join("\n"));
  for (const table of documentOperatingTables(data, results)) drawFinancialTable(table, false);

  // Cruise Year Specific Table
  keepWithNextRow();
  pdf.setFont("helvetica", "bold");
  pdf.text(`8.9 Tableau d'Exploitation de l'Année de Croisière (${results.summary.cruiseYear}) (en TND) :`, margin, yPosition);
  yPosition += 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [["Désignation", "An " + results.summary.cruiseYear]],
    body: [
      ['CHIFFRE D\'AFFAIRES', formatAmount(cruise.turnover)],
      ['Achats Matières Premières', `(${formatAmount(cruise.materialsCost)})`],
      ['Charges de Personnel (TTC)', `(${formatAmount(cruise.personnelCost)})`],
      ['Services Extérieurs', `(${formatAmount(cruise.servicesExterieursTotal)})`],
      ['Autres Services Extérieurs', `(${formatAmount(cruise.autresServicesExterieursTotal)})`],
      ['Amortissements', `(${formatAmount(cruise.amortization)})`],
      ['Charges Financières', `(${formatAmount(cruise.financialCharges)})`],
      ['RÉSULTAT AVANT IMPÔT', formatAmount(cruise.preTaxIncome)],
      ['Fiscalité & Impôts', `(${formatAmount(cruise.totalTaxes)})`],
      ['RÉSULTAT NET (Bénéfice)', formatAmount(cruise.netResult)],
      ['Capacité d\'Autofinancement (CAF)', formatAmount(cruise.cashFlow)]
    ],
    theme: 'striped',
    styles: { fontSize: 10 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // Projection settings (Moved here to be with tables)
  pdf.setFontSize(9);
  pdf.setFont("helvetica", "italic");
  pdf.text(`Note: Les projections sont basées sur un taux de croissance des ventes de ${data.turnoverGrowthRate}% et des charges de ${data.expensesGrowthRate}%.`, margin, yPosition);
  yPosition += 15;

  // Performance Indicators
  keepWithNextRow();
  addHeader("8.10 ANALYSE DE PERFORMANCE ET RENTABILITÉ GLOBALE");

  pdf.setFont("helvetica", "bold");
  pdf.text("Analyse des Coûts (Année Croisière) :", margin, yPosition);
  yPosition += 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    body: [
      ['Frais Fixes', formatAmount(results.summary.fixedCostsCruise)],
      ['Frais Variables', formatAmount(results.summary.variableCostsCruise)],
      ['Marge sur Coût Variable', formatAmount(results.summary.contributionMarginCruise)],
      ['Point Mort (Chiffre d\'Affaires Critique)', breakEvenText(results.summary, formatAmount)]
    ],
    theme: 'striped',
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  pdf.setFont("helvetica", "bold");
  pdf.text("Indicateurs de Rentabilité Globale :", margin, yPosition);
  yPosition += 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    body: [
      ['VAN (Valeur Actuelle Nette)', loanInputsComplete(data) ? formatAmount(results.summary.van) : "Échéancier à vérifier"],
      ['TRI (Taux de Rentabilité Interne)', !loanInputsComplete(data) ? "Échéancier à vérifier" : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + " %" : "TRI non calculable"],
      ['Délai de Récupération du Capital', results.summary.payback ? `${results.summary.payback.years} Ans et ${results.summary.payback.months} Mois` : "Non récupéré"]
    ],
    theme: 'striped',
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // Charts Integration (Part of 8.10)
  if (data.chartImages) {
    if (yPosition > 220) {
      pdf.addPage();
      yPosition = 20;
    } else {
      yPosition += 10;
    }

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.text("Illustrations Graphiques :", margin, yPosition);
    yPosition += 10;

    const chartHeight = 50;
    const chartWidth = 80;

    // Row 1: BreakEven & Evolution
    if (yPosition + chartHeight > 280) { pdf.addPage(); yPosition = 20; }

    if (data.chartImages.breakEven) {
      pdf.addImage(data.chartImages.breakEven, 'PNG', margin, yPosition, chartWidth, chartHeight);
    }
    if (data.chartImages.breakEvenEvolution) {
      pdf.addImage(data.chartImages.breakEvenEvolution, 'PNG', margin + 90, yPosition, chartWidth, chartHeight);
    }
    yPosition += chartHeight + 10;

    // Row 2: Profitability & CashFlow
    if (yPosition + chartHeight > 280) { pdf.addPage(); yPosition = 20; }

    if (data.chartImages.profitability) {
      pdf.addImage(data.chartImages.profitability, 'PNG', margin, yPosition, chartWidth, chartHeight);
    }
    if (data.chartImages.cashFlow) {
      pdf.addImage(data.chartImages.cashFlow, 'PNG', margin + 90, yPosition, chartWidth, chartHeight);
    }
    yPosition += chartHeight + 10;
  }

  // --- SECTION 9: SWOT ---
  keepWithNextRow();
  addHeader("9. ANALYSE FFOM (SWOT)");
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [['FORCES (Interne)', 'FAIBLESSES (Interne)']],
    body: [[data.strengths || "-", data.weaknesses || "-"]],
    theme: 'grid',
    headStyles: { fillColor: [34, 139, 34] },
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 5;
  drawDocumentTable(pdf, {
    startY: yPosition,
    head: [['OPPORTUNITÉS (Externe)', 'MENACES (Externe)']],
    body: [[data.opportunities || "-", data.threats || "-"]],
    theme: 'grid',
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // --- SECTION 10: CONCLUSION ---
  addHeader("10. CONCLUSION ET RECOMMANDATIONS");
  addLongText("Conclusion Générale", data.conclusion);
  addLongText("Avis du conseiller", data.editorAdvice);

  addHeader("CADRE RÉSERVÉ À LA BANQUE");
  addField("Avis du chef d’agence", "________________________________");
  addField("Date, signature et cachet", "________________________________");

  // --- FOOTERS ---
  addFooter();

  // --- SAVE (avec JSON embarqué en pièce jointe si payload fourni) ---
  const filename = `Plan_Affaires_${(data.projectTitle || "BP").replace(/\s+/g, "_")}.pdf`;
  const rawBytes = new Uint8Array(pdf.output("arraybuffer"));
  if (!payload) {
    downloadBytes(rawBytes, filename.replace(".pdf", "_presentation.pdf"), "application/pdf");
    return;
  }
  const finalBytes = await embedJsonInPdf(rawBytes, payload);
  const attached = await extractJsonFromPdf(finalBytes);
  if (!attached || JSON.stringify(JSON.parse(attached)) !== JSON.stringify(payload)) {
    throw new Error("Impossible de vérifier les données du PDF modifiable. Enregistrez le dossier au format JSON.");
  }
  downloadBytes(finalBytes, filename, "application/pdf");
};

export const exportToDocx = async (data: BusinessPlanData): Promise<void> => {
  const invRes = calculateInvestment(data.equipments || []);
  const finPlan = calculateFinancialPlan(data);
  const results = calculateOperatingResults(data);
  // L'année 0 (pré-exploitation / avant crédit) ne doit pas ajouter de
  // colonne aux tableaux de détail. Elle reste dans le tableau
  // d'exploitation prévisionnel (8.8).
  const operatingYears = data.includeYearZero ? results.years.slice(1) : results.years;
  const cruise = results.summary.cruiseYearData;
  const reconciliation = manualCostReconciliation(data, results);

  const createHeading = (text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel]) => {
    let size = 24; // Default Heading 3 (12pt)
    if (level === HeadingLevel.HEADING_1) size = 32; // Heading 1 (16pt)
    else if (level === HeadingLevel.HEADING_2) size = 28; // Heading 2 (14pt)

    return new Paragraph({
      children: [new TextRun({ text: formatText(text), bold: true, color: documentPalette.primary, size: size, font: "Calibri" })],
      heading: level,
      keepNext: true,
      keepLines: true,
      spacing: { before: 330, after: 135 },
    });
  };

  const createLabelValue = (label: string, value: string | number | undefined) => new Paragraph({
    children: [
      new TextRun({ text: formatText(label) + " : ", bold: true, size: 21, font: "Calibri" }),
      ...wordRuns(formatText(value?.toString() || "Non renseigné"), { size: 21 }), // 11pt
    ],
    spacing: { after: 150 },
  });

  const createTableHeaderCell = (text: string) => new TableCell({
    margins: wordCellMargins,
    children: [new Paragraph({ children: [new TextRun({ text: formatText(text), bold: true, color: "FFFFFF", font: "Calibri", size: 19 })], alignment: AlignmentType.CENTER, keepNext: true, spacing: { after: 0, line: 240 } })],
    shading: { fill: documentPalette.primary, type: ShadingType.CLEAR, color: "auto" },
  });

  const createTableCell = (text: string, align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT, keepNext = false, total = false) => new TableCell({
    margins: wordCellMargins,
    shading: total ? wordTotalShading : undefined,
    children: [new Paragraph({
      children: wordRuns(formatText(text), { size: 19, bold: total }),
      alignment: startsRightToLeft(text) ? AlignmentType.START : align,
      bidirectional: startsRightToLeft(text),
      keepNext,
      spacing: { after: 0, line: 240 },
    })],
  });

  const wordFinancialTable = (table: DocumentChargeTable) => [
    createHeading(table.title, HeadingLevel.HEADING_2),
    ...(table.note ? [new Paragraph({ text: table.note, keepNext: true })] : []),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ tableHeader: true, children: table.head.map(cell => createTableHeaderCell(cell)) }),
        ...table.body.map((row, index) => new TableRow({
          children: row.map((cell, column) => createTableCell(cell,
            column ? AlignmentType.RIGHT : AlignmentType.LEFT,
            index === table.body.length - 1 && Boolean(table.total),
            /^(?:total|résultat net)$/iu.test(row[0]) || row[0] === "Total des charges")),
        })),
        ...(table.total ? [new TableRow({
          children: table.total.map((cell, column) => createTableCell(cell,
            column ? AlignmentType.RIGHT : AlignmentType.LEFT, false, true)),
        })] : []),
      ],
    }),
  ];

  const wordNarrative = (value: string | undefined) => (value || "Non renseigné")
    .split(/\r?\n[ \t]*\r?\n/u).map(text => new Paragraph({ text, spacing: { after: 135 } }));

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: "Calibri",
            size: 21,
          },
          paragraph: {
            spacing: { line: 276 }, // 1.15 lines * 240
            alignment: AlignmentType.LEFT,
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
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ children: ["Plan d’affaires   ", PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES],
            size: 17, color: documentPalette.muted })],
        })],
      }) },
      children: [
        new Paragraph({ children: [new TextRun({ text: "PLAN D’AFFAIRES", size: 44, bold: true, color: documentPalette.primary })], keepNext: true, spacing: { after: 150 } }),
        new Paragraph({
          children: wordRuns(data.projectTitle || "Sans titre", { size: 32, bold: true, color: documentPalette.ink }),
          bidirectional: startsRightToLeft(data.projectTitle || ""), keepNext: true, spacing: { after: 125 },
        }),
        new Paragraph({ children: [new TextRun({ text: MODEL_REFERENCE + "  ·  " + new Date().toLocaleDateString("fr-FR"), size: 18, color: documentPalette.muted })], keepNext: true }),
        createHeading("1. INFORMATIONS SUR LE PROMOTEUR", HeadingLevel.HEADING_1),
        ...promoterDocumentFields(data).map(([label, value]) => createLabelValue(label, value)),

        createHeading("2. QUALIFICATIONS ET EXPÉRIENCES", HeadingLevel.HEADING_1),
        ...(data.scientificDiplomas.length || data.professionalDiplomas.length ? [
          new Paragraph({ children: [new TextRun({ text: "Diplômes Scientifiques / Professionnels :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [createTableHeaderCell("Diplôme"), createTableHeaderCell("Établissement"), createTableHeaderCell("Année")] }),
              ...[...data.scientificDiplomas, ...data.professionalDiplomas].map(d => new TableRow({
                children: [createTableCell(d.diplomaName), createTableCell(d.institution), createTableCell(d.yearObtained)]
              }))
            ]
          })
        ] : []),
        ...(data.experienceItems && data.experienceItems.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "Expériences Professionnelles :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [createTableHeaderCell("Poste"), createTableHeaderCell("Organisme"), createTableHeaderCell("Durée"), createTableHeaderCell("Période")] }),
              ...data.experienceItems.map(e => new TableRow({
                children: [createTableCell(e.position), createTableCell(e.institution), createTableCell(e.duration),
                  createTableCell([e.startDate, e.endDate].filter(Boolean).join(" – ") || "—")]
              }))
            ]
          })
        ] : []),

        ...(data.trainings.length || data.otherTrainings.length
          ? [createLabelValue("Formations", [...data.trainings, ...data.otherTrainings].join(", "))] : []),
        createHeading("3. PRÉSENTATION DU PROJET", HeadingLevel.HEADING_1),
        ...projectDocumentFields(data).map(([label, value]) => createLabelValue(label, value)),
        createHeading("Description de l’activité", HeadingLevel.HEADING_2),
        ...wordNarrative(data.projectDescription),
        createLabelValue("Avantages du projet", data.projectAdvantages),
        createLabelValue("Autorisations administratives", data.projectAuthorizations),
        createHeading("4. CRÉDIT SOLLICITÉ", HeadingLevel.HEADING_1),
        ...creditDocumentFields(data).map(([label, value]) => createLabelValue(label, value)),

        createHeading("5. CENTRALE DES RISQUES ET GARANTIES", HeadingLevel.HEADING_1),
        createLabelValue("Crédit BTS en cours", data.hasBtsCredit ? "OUI" : data.riskBtsAnswered ? "NON" : "À confirmer"),
        ...(data.hasBtsCredit ? [new Paragraph({ text: data.btsCreditDetails })] : []),
        createLabelValue("Crédit Système Bancaire", data.hasBankCredit ? "OUI" : data.riskBankAnswered ? "NON" : "À confirmer"),
        ...(data.hasBankCredit ? [new Paragraph({ text: data.bankCreditDetails })] : []),
        createLabelValue("Garanties réelles", data.hasGuarantees ? "OUI" : data.guaranteesAnswered ? "NON" : "À confirmer"),
        ...(data.hasGuarantees ? [new Paragraph({ text: data.guaranteesDetails })] : []),

        createHeading("6. PLAN D’INVESTISSEMENT ET DE FINANCEMENT", HeadingLevel.HEADING_1),
        ...(data.equipments?.length ? wordFinancialTable(documentEquipmentTable(data)) : []),

        ...(data.projectNature === 'extension' && data.existingEquipments && data.existingEquipments.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "6.1bis Équipements Existants (Projet Extension) :", bold: true, color: documentPalette.primary })], spacing: { before: 300, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [
                createTableHeaderCell("Désignation"),
                createTableHeaderCell("Prix d'achat"),
                createTableHeaderCell("Année d'acq."),
                createTableHeaderCell("Durée (ans)"),
                createTableHeaderCell("Années rest."),
                createTableHeaderCell("Amort./an"),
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
                    createTableCell(`${duration.toLocaleString("fr-TN", { maximumFractionDigits: 2 })} ans`),
                    createTableCell(`${remaining.toLocaleString("fr-TN", { maximumFractionDigits: 2 })} ans`),
                    createTableCell(formatAmount(existingEquipmentAnnualAmortization(e)), AlignmentType.RIGHT),
                  ]
                });
              })
            ]
          })
        ] : []),

        new Paragraph({ children: [new TextRun({ text: "6.2 Schéma de Financement (Plan Global) :", bold: true })], keepNext: true, spacing: { before: 300, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true,
              children: [
                createTableHeaderCell("BESOINS (Emplois)"),
                createTableHeaderCell("Montant"),
                createTableHeaderCell("RESSOURCES (Financement)"),
                createTableHeaderCell("Montant"),
              ]
            }),
            ...[
              ["Investissements TTC", formatAmount(invRes.totalTTC), "Apport Personnel", formatAmount(data.personalContribution)],
              ["Frais d'établissement", formatAmount(data.startupCosts), "Subventions", formatAmount(data.grantAmount)],
              ["Aménagements", formatAmount(data.amenagements || 0), "Dotation", formatAmount(data.dotation)],
              ["Fonds de Roulement", workingCapitalDisplay(data, formatAmount), "Crédit bancaire", formatAmount(data.bankLoan)],
              ["", "", "Autres Ressources", formatAmount(data.otherFunding)],
              ["TOTAL DES BESOINS", formatAmount(finPlan.uses), "TOTAL DES RESSOURCES", formatAmount(finPlan.resources)],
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

        ...workingCapitalDocumentFields(data).map(([label, value]) => createLabelValue(label, value)),
        createHeading("7. ÉTUDE DE MARCHÉ ET STRATÉGIE COMMERCIALE", HeadingLevel.HEADING_1),

        new Paragraph({ children: [new TextRun({ text: "Description des produits/services :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.productsDescription),

        new Paragraph({ children: [new TextRun({ text: "Procédé de fabrication / Mode opératoire :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.manufacturingProcess),

        new Paragraph({ children: [new TextRun({ text: "Clientèle cible :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.targetAudience),

        new Paragraph({ children: [new TextRun({ text: "Marché et Concurrence :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.marketStudy),

        new Paragraph({ children: [new TextRun({ text: "Justification du choix de l'emplacement :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.locationDescription),

        // ── 7P Marketing Mix table ──
        new Paragraph({
          children: [new TextRun({ text: "STRATÉGIE MARKETING — LES 7P DU MARKETING MIX :", bold: true, color: documentPalette.primary, size: 24 })],
          spacing: { before: 300, after: 150 }
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true,
              children: [
                createTableHeaderCell("Axe Marketing"),
                createTableHeaderCell("Contenu"),
              ]
            }),
            ...[
              ["P1 — Produit",         data.marketingP1_product],
              ["P2 — Prix",            data.marketingP2_price],
              ["P3 — Distribution",    data.marketingP3_place],
              ["P4 — Communication",   data.marketingP4_promotion],
              ["P5 — Personnel",       data.marketingP5_people],
              ["P6 — Processus",       data.marketingP6_process],
              ["P7 — Preuve Physique", data.marketingP7_physicalEvidence],
            ].map(([label, val]) => new TableRow({
              children: [
                new TableCell({
                  width: { size: 28, type: WidthType.PERCENTAGE },
                  children: [new Paragraph({ children: [new TextRun({ text: label as string, bold: true, size: 20, font: "Calibri" })] })],
                  shading: { fill: "EBF2FF", type: ShadingType.CLEAR, color: "auto" },
                }),
                new TableCell({
                  children: [new Paragraph({ children: [new TextRun({ text: val as string || "Non renseigné", size: 20, font: "Calibri" })] })],
                }),
              ]
            })),
            // Fallback row if no 7P filled
            ...( ![data.marketingP1_product, data.marketingP2_price, data.marketingP3_place,
                   data.marketingP4_promotion, data.marketingP5_people, data.marketingP6_process,
                   data.marketingP7_physicalEvidence].some(v => v && v.trim()) && data.marketingStrategy
              ? [new TableRow({
                  children: [
                    createTableCell("Stratégie Commerciale"),
                    createTableCell(data.marketingStrategy),
                  ]
                })]
              : []
            ),
          ]
        }),

        new Paragraph({ spacing: { after: 200 } }),

        new Paragraph({ children: [new TextRun({ text: "Ventilation des ventes et délais de paiement :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.salesBreakdown),

        new Paragraph({ children: [new TextRun({ text: "Ventilation des achats et règlements :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.purchasingBreakdown),

        new Paragraph({ children: [new TextRun({ text: "Principaux fournisseurs identifiés :", bold: true })], spacing: { before: 200 } }),
        ...wordNarrative(data.suppliers),

        createHeading("8. ÉTUDE DE RENTABILITÉ DÉTAILLÉE", HeadingLevel.HEADING_1),

        // 8.1 Chiffre d'Affaires
        new Paragraph({ children: [new TextRun({ text: "8.1 Chiffre d'Affaires Prévisionnel (en TND) :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell("Année"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`))] }),
            new TableRow({ children: [createTableCell("Chiffre d'Affaires"), ...operatingYears.map(y => createTableCell(formatAmount(y.turnover), AlignmentType.RIGHT))] })
          ]
        }),

        ...documentChargeTables(data, operatingYears, reconciliation).flatMap(wordFinancialTable),

        // 8.4 Charges Extérieures
        new Paragraph({ children: [new TextRun({ text: `8.4 Charges extérieures (projections sur ${operatingYears.length} ans, en TND)`, bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell("Charge"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`))] }),
            ...Object.keys(data.externalCharges || {}).map(key => {
              const extLabels: Record<string, string> = { rent: "Loyer", utilities: "Énergie", maintenance: "Entretien", insurance: "Assurance", fuel: "Carburant", telecom: "Télécom", advertising: "Publicité", bankFees: "Frais Bancaires", other: "Divers" };
              const baseVal = (data.externalCharges as unknown as Record<string, number>)[key] || 0;
              return new TableRow({
                children: [
                  createTableCell(extLabels[key] || key),
                  ...operatingYears.map((y, i) => createTableCell(formatAmount(baseVal * Math.pow(1 + (data.expensesGrowthRate || 0) / 100, i)), AlignmentType.RIGHT))
                ]
              });
            }),
            new TableRow({
              children: [createTableCell("TOTAL CHARGES EXT.", AlignmentType.RIGHT), ...operatingYears.map(y => createTableCell(formatAmount(y.externalChargesTotal), AlignmentType.RIGHT))]
            })
          ]
        }),

        // 8.5 Fiscalité
        new Paragraph({ children: [new TextRun({ text: "8.5 Fiscalité & Taxes (en TND) :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell("Désignation"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`))] }),
            new TableRow({ children: [createTableCell("TCL"), ...operatingYears.map(y => createTableCell(formatAmount(y.tcl), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Impôt sur Sociétés"), ...operatingYears.map(y => createTableCell(formatAmount(y.corporateTax), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("TOTAL FISCALITÉ"), ...operatingYears.map(y => createTableCell(formatAmount(y.totalTaxes), AlignmentType.RIGHT))] }),
          ]
        }),

        // 8.6 Amortissements
        ...documentAmortizationTables(results, operatingYears.length).flatMap(wordFinancialTable),
        ...(results.detailedAmortization.length ? [
          new Paragraph({ text: "Taux maximums linéaires — " + AMORTIZATION_DECREE + ".", spacing: { after: 120 } }),
        ] : []),

        // 8.7 Charges Financières
        ...(results.loanRepayment && results.loanRepayment.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "8.7 Tableau des Charges Financières (Crédit) (en TND) :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ tableHeader: true, children: [createTableHeaderCell("Année"), createTableHeaderCell("Principal"), createTableHeaderCell("Intérêts"), createTableHeaderCell("Paiements de l’année"), createTableHeaderCell("Restant Dû")] }),
              ...results.loanRepayment.map(l => new TableRow({
                children: [createTableCell(`An ${l.year}`), createTableCell(formatAmount(l.principal), AlignmentType.RIGHT), createTableCell(formatAmount(l.interest), AlignmentType.RIGHT), createTableCell(formatAmount(l.total), AlignmentType.RIGHT), createTableCell(formatAmount(l.remainingBalance), AlignmentType.RIGHT)]
              }))
            ]
          })
        ] : []),


        ...(historicalFlowNote(data) ? [new Paragraph({ text: historicalFlowNote(data) })] : []),
        ...reconciliation.map(row => new Paragraph({ text: reconciliationText(row) })),
        ...documentOperatingTables(data, results).flatMap(wordFinancialTable),

        new Paragraph({ children: [new TextRun({ text: `8.9 Tableau d'Exploitation de l'Année de Croisière (${results.summary.cruiseYear}) (en TND) :`, bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell("Désignation"), createTableHeaderCell("An " + results.summary.cruiseYear)] }),
            new TableRow({ children: [createTableCell("CHIFFRE D'AFFAIRES"), createTableCell(formatAmount(cruise.turnover), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Achats Matières Premières"), createTableCell(`(${formatAmount(cruise.materialsCost)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Charges de Personnel"), createTableCell(`(${formatAmount(cruise.personnelCost)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Services Extérieurs"), createTableCell(`(${formatAmount(cruise.servicesExterieursTotal)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Autres Services Extérieurs"), createTableCell(`(${formatAmount(cruise.autresServicesExterieursTotal)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Amortissements"), createTableCell(`(${formatAmount(cruise.amortization)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Charges Financières"), createTableCell(`(${formatAmount(cruise.financialCharges)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("RÉSULTAT AVANT IMPÔT"), createTableCell(formatAmount(cruise.preTaxIncome), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Fiscalité & Impôts"), createTableCell(`(${formatAmount(cruise.totalTaxes)})`, AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("RÉSULTAT NET (Bénéfice)"), createTableCell(formatAmount(cruise.netResult), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Capacité d'Autofinancement (CAF)"), createTableCell(formatAmount(cruise.cashFlow), AlignmentType.RIGHT)] }),
          ]
        }),

        new Paragraph({ children: [new TextRun({ text: `Note: Les projections sont basées sur un taux de croissance des ventes de ${data.turnoverGrowthRate}% et des charges de ${data.expensesGrowthRate}%.`, italics: true, size: 18 })], spacing: { before: 100, after: 100 } }),

        new Paragraph({ text: "8.10 ANALYSE DE PERFORMANCE ET RENTABILITÉ GLOBALE", heading: HeadingLevel.HEADING_2, spacing: { before: 400, after: 200 } }),
        new Paragraph({ children: [new TextRun({ text: "Analyse des Coûts (Année Croisière) :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableCell("Frais Fixes"), createTableCell(formatAmount(results.summary.fixedCostsCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Frais Variables"), createTableCell(formatAmount(results.summary.variableCostsCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Marge sur Coût Variable"), createTableCell(formatAmount(results.summary.contributionMarginCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Point Mort (Chiffre d'Affaires Critique)"), createTableCell(breakEvenText(results.summary, formatAmount), AlignmentType.RIGHT)] }),
          ]
        }),

        new Paragraph({ children: [new TextRun({ text: "Indicateurs de Rentabilité Globale :", bold: true })], keepNext: true, spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableCell("VAN (Valeur Actuelle Nette)"), createTableCell(loanInputsComplete(data) ? formatCurrency(results.summary.van) : "Échéancier à vérifier", AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("TRI (Taux de Rentabilité Interne)"), createTableCell(!loanInputsComplete(data) ? "Échéancier à vérifier" : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + "%" : "TRI non calculable", AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Délai de Récupération"), createTableCell(results.summary.payback ? `${results.summary.payback.years} Ans et ${results.summary.payback.months} Mois` : "Non récupéré", AlignmentType.RIGHT)] }),
          ]
        }),

        // Charts 8.11
        ...(data.chartImages?.breakEven || data.chartImages?.breakEvenEvolution ? [
          new Paragraph({ children: [new PageBreak()] }),
          createHeading("8.11 GRAPHIQUES - SEUIL DE RENTABILITÉ", HeadingLevel.HEADING_2),
        ] : []),

        ...(data.chartImages?.breakEven ? [
          new Paragraph({
            children: [new ImageRun({
              type: "png",
              data: Uint8Array.from(atob(data.chartImages.breakEven.split(',')[1]), c => c.charCodeAt(0)),
              transformation: { width: 500, height: 250 }
            })
            ]
          })
        ] : []),
        ...(data.chartImages?.breakEvenEvolution ? [
          new Paragraph({
            children: [new ImageRun({
              type: "png",
              data: Uint8Array.from(atob(data.chartImages.breakEvenEvolution.split(',')[1]), c => c.charCodeAt(0)),
              transformation: { width: 500, height: 250 }
            })
            ]
          })
        ] : []),

        // Charts 8.12
        ...(data.chartImages?.profitability || data.chartImages?.cashFlow ? [
          new Paragraph({ children: [new PageBreak()] }),
          createHeading("8.12 GRAPHIQUES - RENTABILITÉ ET TRÉSORERIE", HeadingLevel.HEADING_2),
        ] : []),

        ...(data.chartImages?.profitability ? [
          new Paragraph({
            children: [new ImageRun({
              type: "png",
              data: Uint8Array.from(atob(data.chartImages.profitability.split(',')[1]), c => c.charCodeAt(0)),
              transformation: { width: 500, height: 250 }
            })
            ]
          })
        ] : []),
        ...(data.chartImages?.cashFlow ? [
          new Paragraph({
            children: [new ImageRun({
              type: "png",
              data: Uint8Array.from(atob(data.chartImages.cashFlow.split(',')[1]), c => c.charCodeAt(0)),
              transformation: { width: 500, height: 250 }
            })
            ]
          })
        ] : []),

        createHeading("9. ANALYSE FFOM (SWOT)", HeadingLevel.HEADING_1),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: [createTableHeaderCell("FORCES"), createTableHeaderCell("FAIBLESSES")] }),
            new TableRow({ children: [createTableCell(data.strengths || "-"), createTableCell(data.weaknesses || "-")] }),
            new TableRow({ tableHeader: true, children: [createTableHeaderCell("OPPORTUNITÉS"), createTableHeaderCell("MENACES")] }),
            new TableRow({ children: [createTableCell(data.opportunities || "-"), createTableCell(data.threats || "-")] }),
          ]
        }),

        createHeading("10. CONCLUSION ET RECOMMANDATIONS", HeadingLevel.HEADING_1),
        createHeading("Conclusion générale", HeadingLevel.HEADING_2),
        ...wordNarrative(data.conclusion),
        createHeading("Avis du conseiller", HeadingLevel.HEADING_2),
        ...wordNarrative(data.editorAdvice),
        createHeading("CADRE RÉSERVÉ À LA BANQUE", HeadingLevel.HEADING_1),
        createLabelValue("Avis du chef d’agence", "________________________________"),
        createLabelValue("Date, signature et cachet", "________________________________"),
      ]
    }]
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `Dossier_${(data.projectTitle || "BP").replace(/\s+/g, "_")}.docx`);
};

export const exportToJson = (data: BusinessPlanData, auditReport?: string | null): void => {
  const json = JSON.stringify(createProjectBackup(data, auditReport), null, 2);
  saveAs(new Blob([json], { type: "application/json;charset=utf-8" }), `BusinessPlan_${(data.projectTitle || "BP").replace(/\s+/g, "_")}.json`);
};

export const exportBusinessPlan = async (data: BusinessPlanData, format: ExportFormat, auditReport?: string | null): Promise<void> => {
  if ((format === "pdf-share" || format === "docx") && !equipmentInputsComplete(data.equipments ?? [])) {
    throw new Error("Complétez les prix, les taux de TVA et les quantités avant de préparer l’édition à remettre.");
  }
  if (format === "pdf") return exportToPDF(data, createProjectBackup(data, auditReport));
  if (format === "pdf-share") return exportToPDF(data);
  if (format === "json") return exportToJson(data, auditReport);
  return exportToDocx(data);
};
