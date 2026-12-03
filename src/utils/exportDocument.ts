import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle, AlignmentType, ShadingType, ImageRun, PageBreak } from "docx";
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
  equipmentLineTotalTTC,
  existingEquipmentAnnualAmortization,
  rawMaterialLineCost,
  personnelLineCost,
  expensesGrowthFactor,
  isPersonnelCostLineIgnored,
  isRawMaterialsLineIgnored,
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

// Formats amounts with a professional business-plan style: grouped thousands and 3 millimes.
const formatAmount = (value: number | undefined): string => {
  if (value === undefined) return "0.000";
  if (!Number.isFinite(value)) return "Non calculable";
  const rounded = value;
  const sign = rounded < 0 ? "-" : "";
  const [integerPart, decimalPart] = Math.abs(rounded).toFixed(3).split(".");
  return `${sign}${integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}.${decimalPart}`;
};

const formatCurrency = (value: number | undefined): string => {
  return value !== undefined && !Number.isFinite(value) ? "Non calculable" : formatAmount(value) + " TND";
};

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

const formatText = (text: string | undefined): string => {
  if (!text) return "";
  return text.replace(/\s*:\s*/g, " : ");
};

export const exportToPDF = async (data: BusinessPlanData, payload?: SavedProjectFile): Promise<void> => {
  const pdf = new jsPDF({ compress: true });
  const pageWidth = pdf.internal.pageSize.width;
  const margin = 25; // 2.5 cm = ~25mm
  let yPosition = 25;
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
    if (yPosition > 250) {
      pdf.addPage();
      yPosition = 25;
    }
    pdf.setFontSize(14); // 14pt (Heading 2 equivalent)
    pdf.setTextColor(255, 255, 255);
    pdf.setFillColor(0, 51, 102);
    pdf.rect(margin, yPosition, pageWidth - 2 * margin, 10, "F");
    pdf.setFont("helvetica", "bold");
    pdf.text(formatText(text.toUpperCase()), margin + 5, yPosition + 7);
    yPosition += 18;
    pdf.setTextColor(0, 0, 0);
  };

  const addFooter = () => {
    const pageCount = pdf.getNumberOfPages();
    pdf.setFontSize(8);
    pdf.setTextColor(150, 150, 150);
    for (let i = 1; i <= pageCount; i++) {
      pdf.setPage(i);
      pdf.text(`Plan d'Affaires - ${data.projectTitle || "BP"} - Page ${i} sur ${pageCount}`, pageWidth / 2, 290, { align: "center" });
    }
  };

  const addField = (label: string, value: string | number | undefined) => {
    if (yPosition > 270) { pdf.addPage(); yPosition = 20; }
    const content = value?.toString() || "Non renseigné";
    pdf.setFontSize(11); // 11pt Body
    pdf.setFont("helvetica", "bold");
    const cleanLabel = formatText(label);
    pdf.text(cleanLabel + " :", margin, yPosition);

    pdf.setFont("helvetica", "normal");
    const labelWidth = pdf.getTextWidth(cleanLabel + " : ");
    // Ensure justification or at least wrapping fits nicely
    const lines = pdf.splitTextToSize(formatText(content), pageWidth - 2 * margin - labelWidth);

    lines.forEach((line: string, index: number) => {
      if (yPosition > 270) {
        pdf.addPage();
        yPosition = 25;
        // Reprint label on new page? No, just continue content.
        if (index === 0) pdf.text(cleanLabel + " :", margin, yPosition); // Only if we broke exactly at line 0?
        // Actually simplified: just continue text
      }

      // If it's the first line, offset by label width
      if (index === 0) {
        pdf.text(line, margin + labelWidth, yPosition);
      } else {
        pdf.text(line, margin, yPosition);
      }

      // Line height 1.15 approx. For 11pt (~3.88mm), 1.15 is ~4.5mm. Let's use 5mm.
      yPosition += 5;
    });
    yPosition += 3; // Extra spacing after field
  };

  const addLongText = (label: string, value: string | undefined) => {
    if (yPosition > 230) {
      pdf.addPage();
      yPosition = 20;
    }
    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(0, 51, 102);
    pdf.text(label.toUpperCase() + " :", margin, yPosition);
    yPosition += 6;
    pdf.setTextColor(0, 0, 0);
    pdf.setFont("helvetica", "normal");
    const content = value || "Non renseigné";
    const lines = pdf.splitTextToSize(content, pageWidth - 2 * margin);
    lines.forEach((line: string) => {
      if (yPosition > 280) {
        pdf.addPage();
        yPosition = 20;
      }
      pdf.text(line, margin, yPosition);
      yPosition += 5;
    });
    yPosition += 8;
  };

  // --- PAGE DE GARDE ---
  pdf.setFillColor(0, 51, 102);
  pdf.rect(0, 0, pageWidth, 60, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(32);
  pdf.setFont("helvetica", "bold");
  pdf.text("BUSINESS PLAN", pageWidth / 2, 35, { align: "center" });

  yPosition = 100;
  pdf.setTextColor(0, 51, 102);
  pdf.setFontSize(26);
  const titleLines = pdf.splitTextToSize(data.projectTitle || "SANS TITRE", pageWidth - 40);
  pdf.text(titleLines, pageWidth / 2, yPosition, { align: "center" });
  yPosition += (titleLines.length * 12) + 20;

  pdf.setDrawColor(0, 51, 102);
  pdf.setLineWidth(1);
  pdf.line(margin * 2, yPosition, pageWidth - margin * 2, yPosition);
  yPosition += 25;

  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(18);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text(MODEL_REFERENCE, pageWidth / 2, yPosition - 12, { align: "center" });
  pdf.setFontSize(18);
  pdf.text(`PROJET PRÉSENTÉ PAR :`, pageWidth / 2, yPosition, { align: "center" });
  yPosition += 12;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(22);
  pdf.text(data.promoterName || "Non spécifié", pageWidth / 2, yPosition, { align: "center" });

  yPosition += 30;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(14);
  pdf.setTextColor(80, 80, 80);
  pdf.text(`FORME JURIDIQUE : ${formatLegalStructure(data.legalStructure).toUpperCase()}`, pageWidth / 2, yPosition, { align: "center" });
  yPosition += 10;
  pdf.text(`LOCALISATION : ${data.projectLocation || "Non spécifié"}`, pageWidth / 2, yPosition, { align: "center" });

  pdf.setFontSize(10);
  pdf.setTextColor(150, 150, 150);
  pdf.text(`Élaboré le ${new Date().toLocaleDateString("fr-FR")}`, pageWidth / 2, 280, { align: "center" });

  // --- SECTION 1: PROMOTEUR ---
  pdf.addPage();
  yPosition = 20;
  addHeader("1. INFORMATIONS SUR LE PROMOTEUR");
  addField("Nom et Prénom", data.promoterName);
  addField("Date et Lieu de Naissance", `${data.promoterBirthDate} à ${data.promoterBirthPlace}`);
  addField("Numéro CIN", data.promoterCin);
  addField("Délivrée le", data.promoterCinDate);
  addField("Adresse", data.promoterAddress);
  addField("Téléphone", data.promoterPhone);
  addField("Email", data.promoterEmail);
  addField("Niveau d'instruction", data.promoterEducationLevel);
  addField("Diplôme principal", data.promoterDiploma);
  addField("Situation Familiale", data.promoterMaritalStatus);
  addField("Service Militaire", data.promoterMilitaryService);
  addField("Logement", data.promoterHousingStatus);

  // --- SECTION 2 & 3: QUALIFICATIONS ---
  addHeader("2. QUALIFICATIONS ET EXPÉRIENCES");
  if (data.scientificDiplomas.length || data.professionalDiplomas.length) {
    pdf.setFont("helvetica", "bold");
    pdf.text("Diplômes Scientifiques / Professionnels :", margin, yPosition);
    yPosition += 5;
    autoTable(pdf, {
      startY: yPosition,
      head: [['Diplôme', 'Établissement', 'Année']],
      body: [...data.scientificDiplomas, ...data.professionalDiplomas].map(d => [d.diplomaName, d.institution, d.yearObtained]),
      theme: 'striped',
      headStyles: { fillColor: [0, 51, 102] },
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (data.experienceItems && data.experienceItems.length > 0) {
    pdf.setFont("helvetica", "bold");
    pdf.text("Expériences Professionnelles Détallées :", margin, yPosition);
    yPosition += 5;
    autoTable(pdf, {
      startY: yPosition,
      head: [['Poste', 'Organisme', 'Durée', 'Période']],
      body: data.experienceItems.map(e => [e.position, e.institution, e.duration, `${e.startDate || ""} - ${e.endDate || ""}`]),
      theme: 'striped',
      headStyles: { fillColor: [0, 51, 102] },
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  if (data.trainings.length || data.otherTrainings.length) addField("Formations", [...data.trainings, ...data.otherTrainings].join(", "));

  // --- SECTION 3: PROJET ---
  addHeader("3. PRÉSENTATION DU PROJET");
  addField("Titre du Projet", data.projectTitle);
  addField("Localisation", data.projectLocation);
  addField("Nature du Projet", data.projectNature);
  addField("Superficie Local", data.projectAreaSize + " m²");
  addField("Structure Juridique", formatLegalStructure(data.legalStructure));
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

  if (data.equipments && data.equipments.length > 0) {
    pdf.setFont("helvetica", "bold");
    pdf.text("6.1 Détail des Investissements (Équipements) (en TND) :", margin, yPosition);
    yPosition += 5;
    autoTable(pdf, {
      startY: yPosition,
      head: [['Désignation', 'Prix HT', 'Qté', 'TVA', 'Total TTC']],
      body: data.equipments.map(e => [
        e.name,
        formatAmount(e.priceUnitHT),
        e.quantity,
        e.tvaRate + "%",
        formatAmount(equipmentLineTotalTTC(e))
      ]),
      theme: 'striped',
      headStyles: { fillColor: [0, 51, 102] },
      columnStyles: { 1: { halign: 'right' }, 4: { halign: 'right' } }
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  // 6.1bis Équipements Existants (Extension uniquement)
  if (data.projectNature === 'extension' && data.existingEquipments && data.existingEquipments.length > 0) {
    const currentYear = data.referenceYear ?? new Date().getFullYear();
    if (yPosition > 220) { pdf.addPage(); yPosition = 20; }
    pdf.setFont("helvetica", "bold");
    pdf.text("6.1bis Équipements Existants (en TND) :", margin, yPosition);
    yPosition += 5;
    autoTable(pdf, {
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
  autoTable(pdf, {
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
    headStyles: { fillColor: [0, 51, 102] },
    columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  for (const [label, value] of workingCapitalDocumentFields(data)) addLongText(label, value);

  // --- SECTION 7: MARCHÉ ---
  pdf.addPage();
  yPosition = 20;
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
  pdf.setTextColor(0, 51, 102);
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
  autoTable(pdf, {
    startY: yPosition,
    head: [["Axe Marketing", "Contenu"]],
    body: p7Rows,
    theme: "striped",
    headStyles: { fillColor: [0, 51, 102], fontSize: 9 },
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
  autoTable(pdf, {
    startY: yPosition,
    head: [['Année', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
    body: [
      ['Chiffre d\'Affaires', ...operatingYears.map(y => formatAmount(y.turnover))]
    ],
    theme: 'striped',
    headStyles: { fillColor: [0, 51, 102] },
    columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => {
      acc[i + 1] = { halign: 'right' };
      return acc;
    }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // Raw Materials
  if (data.rawMaterials && data.rawMaterials.length > 0) {
    pdf.setFont("helvetica", "bold");
    pdf.text("8.2 Achats de Matières Premières & Consommations (en TND) :", margin, yPosition);
    yPosition += 5;
    // En mode pourcentage, le moteur ne derive PAS le cout des lignes : un
    // tableau par matiere afficherait des montants absents des comptes.
    // On publie donc le total du moteur, sans tableau par poste.
    const parLigne = !isRawMaterialsLineIgnored(data);
    if (!parLigne) {
      pdf.setFont("helvetica", "normal");
      pdf.text(
        `Coût calculé en pourcentage du chiffre d'affaires (${formatAmount(data.rawMaterialsCostPercentage)} %) — détail par matière non applicable :`,
        margin,
        yPosition
      );
      yPosition += 5;
    }
    autoTable(pdf, {
      startY: yPosition,
      head: [[parLigne ? 'Désignation' : 'Poste', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
      body: parLigne
        ? data.rawMaterials.map(m => [
            m.name,
            ...operatingYears.map((y, i) => formatAmount(rawMaterialLineCost(m, expensesGrowthFactor(data, i)))),
          ])
        : [['Coût des matières premières', ...operatingYears.map(y => formatAmount(y.materialsCost))]],
      theme: 'striped',
      headStyles: { fillColor: [0, 51, 102] },
      columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 1] = { halign: 'right' }; return acc; }, {})
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  // Personnel
  if (data.personnel && data.personnel.length > 0) {
    pdf.setFont("helvetica", "bold");
    pdf.text("8.3 Charges de Personnel & Cotisations (en TND) :", margin, yPosition);
    yPosition += 5;
    // Meme principe qu'en 8.2 : si le moteur n'utilise pas les lignes
    // (mode pourcentage, ou auto-entrepreneur sans salarié les 7 premières
    // années), le détail par poste serait faux. On publie le total du moteur.
    const toutesLignes = operatingYears.every((_, i) => !isPersonnelCostLineIgnored(data, i + 1));
    if (!toutesLignes) {
      pdf.setFont("helvetica", "normal");
      pdf.text(
        data.personnelCostMode === 'percentage'
          ? `Charge de personnel calculée en pourcentage du chiffre d'affaires (${formatAmount(data.personnelCostPercentage)} %) — détail par poste non applicable :`
          : `Contrainte « auto-entrepreneur » : aucune charge de personnel salariée sur les 7 premières années — détail par poste non applicable :`,
        margin,
        yPosition
      );
      yPosition += 5;
    }
    autoTable(pdf, {
      startY: yPosition,
      head: [['Poste', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
      body: data.personnel.map(p => {
        const rows = [p.position];
        operatingYears.forEach((_, i) => {
          if (!toutesLignes) {
            rows.push("non applicable");
            return;
          }
          const cost = personnelLineCost(p, i + 1, expensesGrowthFactor(data, i), data);
          // `-` = poste non encore pourvu cette année-là (recrutement ultérieur).
          rows.push(cost === null ? "-" : formatAmount(cost));
        });
        return rows;
      }),
      foot: !toutesLignes
        ? [['Total — masse salariale retenue', ...operatingYears.map(y => formatAmount(y.personnelCost))]]
        : undefined,
      theme: 'striped',
      headStyles: { fillColor: [0, 51, 102] },
      footStyles: { fillColor: [0, 51, 102], textColor: 255, fontStyle: 'bold' },
      columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 1] = { halign: 'right' }; return acc; }, {})
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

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

  autoTable(pdf, {
    startY: yPosition,
    head: [['Charge', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
    body: extChargeRows,
    theme: 'striped',
    headStyles: { fillColor: [0, 51, 102] },
    styles: { fontSize: 8 },
    columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 1] = { halign: 'right' }; return acc; }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // 8.5 Fiscalité & Taxes
  pdf.setFont("helvetica", "bold");
  pdf.text("8.5 Fiscalité & Taxes (en TND) :", margin, yPosition);
  yPosition += 5;
  autoTable(pdf, {
    startY: yPosition,
    head: [['Désignation', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
    body: [
      ['TCL (Taxe Collectivités)', ...operatingYears.map(y => formatAmount(y.tcl))],
      ['Impôt sur Sociétés', ...operatingYears.map(y => formatAmount(y.corporateTax))],
      ['TOTAL FISCALITÉ', ...operatingYears.map(y => formatAmount(y.totalTaxes))]
    ],
    theme: 'striped',
    headStyles: { fillColor: [0, 51, 102] },
    columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 1] = { halign: 'right' }; return acc; }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // 8.6 Amortissements
  if (results.detailedAmortization && results.detailedAmortization.length > 0) {
    pdf.setFont("helvetica", "bold");
    keepWithNextRow();
    pdf.text("8.6 Tableau d'Amortissements Détaillé (en TND) :", margin, yPosition);
    yPosition += 5;
    autoTable(pdf, {
      startY: yPosition,
      head: [['Investissement', 'Catégorie', 'Taux', 'Valeur', ...operatingYears.map((y, i) => `An ${i + 1}`)]],
      body: results.detailedAmortization.map(item => {
        const category = getAmortizationCategory(item.categoryId);
        return [
          item.name,
          category ? category.id : "Personnalisé",
          formatRate(item.rate),
          formatAmount(item.ht),
          ...item.yearlyValues.map((v: number) => formatAmount(v))
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [0, 51, 102] },
      styles: { fontSize: 7 },
      columnStyles: operatingYears.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => { acc[i + 4] = { halign: 'right' }; return acc; }, { 2: { halign: 'right' }, 3: { halign: 'right' } })
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 4;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(`Taux maximums linéaires — ${AMORTIZATION_DECREE}.`, margin, yPosition);
    yPosition += 6;
  }

  // 8.7 Charges Financières
  if (results.loanRepayment && results.loanRepayment.length > 0) {
    pdf.setFont("helvetica", "bold");
    pdf.text("8.7 Tableau des Charges Financières (Crédit) (en TND) :", margin, yPosition);
    yPosition += 5;
    autoTable(pdf, {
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
      headStyles: { fillColor: [0, 51, 102] },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } }
    });
    yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;
  }

  // Multi-year table (Tableau d'Exploitation Prévisionnel Global)
  pdf.addPage();
  yPosition = 20;
  pdf.setFont("helvetica", "bold");
  pdf.text("8.8 Tableau d'Exploitation Prévisionnel (en TND) :", margin, yPosition);
  yPosition += 5;
  const flowNote = historicalFlowNote(data);
  if (flowNote) addLongText("Lecture de l’année 0", flowNote);
  const reconciliation = manualCostReconciliation(data, results);
  if (reconciliation.length) addLongText("Rapprochement des ajustements manuels", reconciliation.map(reconciliationText).join("\n"));
  autoTable(pdf, {
    startY: yPosition,
    head: [['Désignation', ...results.years.map((y, i) => data.includeYearZero ? (i === 0 ? 'Année 0' : `Année ${i}`) : `Année ${i + 1}`)]],
    body: [
      ['Chiffre d\'Affaires', ...results.years.map(y => formatAmount(y.turnover))],
      ['Achats Matières Premières', ...results.years.map(y => `(${formatAmount(y.materialsCost)})`)],
      ['Charges Personnel (TTC)', ...results.years.map(y => `(${formatAmount(y.personnelCost)})`)],
      ['Services Extérieurs', ...results.years.map(y => `(${formatAmount(y.servicesExterieursTotal)})`)],
      ['Autres Services Extérieurs', ...results.years.map(y => `(${formatAmount(y.autresServicesExterieursTotal)})`)],
      ['Amortissements', ...results.years.map(y => `(${formatAmount(y.amortization)})`)],
      ['Charges Financières', ...results.years.map(y => `(${formatAmount(y.financialCharges)})`)],
      ['TOTAL DES CHARGES', ...results.years.map(y => `(${formatAmount(y.totalExpenses)})`)],
      ['RÉSULTAT AVANT IMPÔT', ...results.years.map(y => formatAmount(y.preTaxIncome))],
      ['Impôts et Fiscalité', ...results.years.map(y => `(${formatAmount(y.totalTaxes)})`)],
      ['RÉSULTAT NET (Bénéfice)', ...results.years.map(y => formatAmount(y.netResult))],
      [' Variation du BFR', ...results.years.map(y => formatAmount(y.variationBFR))],
      [' Investissement Initial (Flux)', ...results.years.map(y => formatAmount(y.initialInvestment))],
      [' Cash Flow Net', ...results.years.map(y => formatAmount(y.netCashFlow))],
      [' Taux d\'actualisation', ...results.years.map(() => (data.discountRate ?? 12) + "%")],
      [' Cash Flow Actualisé', ...results.years.map(y => formatAmount(y.discountedCashFlow))],
      [' Cumul Cash Flow Actualisé', ...results.years.map(y => formatAmount(y.cumulativeDiscountedCashFlow))],
      ['Capacité d\'Autofinancement (CAF)', ...results.years.map(y => formatAmount(y.cashFlow))]
    ],
    theme: 'striped',
    headStyles: { fillColor: [0, 51, 102] },
    styles: { fontSize: 8 },
    columnStyles: results.years.reduce((acc: Record<number, { halign: 'right' | 'left' | 'center' }>, _, i) => {
      acc[i + 1] = { halign: 'right' };
      return acc;
    }, {})
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // Cruise Year Specific Table
  pdf.setFont("helvetica", "bold");
  pdf.text(`8.9 Tableau d'Exploitation de l'Année de Croisière (${results.summary.cruiseYear}) (en TND) :`, margin, yPosition);
  yPosition += 5;
  autoTable(pdf, {
    startY: yPosition,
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
    headStyles: { fillColor: [0, 51, 102] },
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
  pdf.addPage();
  yPosition = 20;
  addHeader("8.10 ANALYSE DE PERFORMANCE ET RENTABILITÉ GLOBALE");

  pdf.setFont("helvetica", "bold");
  pdf.text("Analyse des Coûts (Année Croisière) :", margin, yPosition);
  yPosition += 5;
  autoTable(pdf, {
    startY: yPosition,
    body: [
      ['Frais Fixes', formatAmount(results.summary.fixedCostsCruise)],
      ['Frais Variables', formatAmount(results.summary.variableCostsCruise)],
      ['Marge sur Coût Variable', formatAmount(results.summary.contributionMarginCruise)],
      ['Point Mort (Chiffre d\'Affaires Critique)', breakEvenText(results.summary, formatAmount)]
    ],
    theme: 'striped',
    headStyles: { fillColor: [0, 51, 102] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  pdf.setFont("helvetica", "bold");
  pdf.text("Indicateurs de Rentabilité Globale :", margin, yPosition);
  yPosition += 5;
  autoTable(pdf, {
    startY: yPosition,
    body: [
      ['VAN (Valeur Actuelle Nette)', loanInputsComplete(data) ? formatAmount(results.summary.van) : "Échéancier à vérifier"],
      ['TRI (Taux de Rentabilité Interne)', !loanInputsComplete(data) ? "Échéancier à vérifier" : Number.isFinite(results.summary.roi) ? results.summary.roi.toFixed(2) + " %" : "TRI non calculable"],
      ['Délai de Récupération du Capital', results.summary.payback ? `${results.summary.payback.years} Ans et ${results.summary.payback.months} Mois` : "Non récupéré"]
    ],
    theme: 'striped',
    headStyles: { fillColor: [0, 51, 102] },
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
  pdf.addPage();
  yPosition = 20;
  addHeader("9. ANALYSE FFOM (SWOT)");
  autoTable(pdf, {
    startY: yPosition,
    head: [['FORCES (Interne)', 'FAIBLESSES (Interne)']],
    body: [[data.strengths || "-", data.weaknesses || "-"]],
    theme: 'grid',
    headStyles: { fillColor: [34, 139, 34] },
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 5;
  autoTable(pdf, {
    startY: yPosition,
    head: [['OPPORTUNITÉS (Externe)', 'MENACES (Externe)']],
    body: [[data.opportunities || "-", data.threats || "-"]],
    theme: 'grid',
  });
  yPosition = (pdf as jsPDFWithAutoTable).lastAutoTable.finalY + 10;

  // --- SECTION 10: CONCLUSION ---
  addHeader("10. CONCLUSION ET RECOMMANDATIONS");
  addLongText("Conclusion Générale", data.conclusion);
  addLongText("Avis du Rédacteur", data.editorAdvice);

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

  const createHeading = (text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel]) => {
    let size = 24; // Default Heading 3 (12pt)
    if (level === HeadingLevel.HEADING_1) size = 32; // Heading 1 (16pt)
    else if (level === HeadingLevel.HEADING_2) size = 28; // Heading 2 (14pt)

    return new Paragraph({
      children: [new TextRun({ text: formatText(text), bold: true, color: "003366", size: size, font: "Calibri" })],
      heading: level,
      spacing: { before: 400, after: 250 },
    });
  };

  const createLabelValue = (label: string, value: string | number | undefined) => new Paragraph({
    children: [
      new TextRun({ text: formatText(label) + " : ", bold: true, size: 22, font: "Calibri" }), // 11pt
      new TextRun({ text: formatText(value?.toString() || "Non renseigné"), size: 22, font: "Calibri" }), // 11pt
    ],
    spacing: { after: 150 },
  });

  const createTableHeaderCell = (text: string, color: string = "0066CC") => new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text: formatText(text), bold: true, color: "FFFFFF", font: "Calibri", size: 22 })], alignment: AlignmentType.CENTER })],
    shading: { fill: color, type: ShadingType.CLEAR, color: "auto" },
  });

  const createTableCell = (text: string, align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT) => new TableCell({
    children: [new Paragraph({ text: formatText(text), alignment: align, style: "Normal" })],
  });

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: "Calibri",
            size: 22, // 11pt
          },
          paragraph: {
            spacing: { line: 276 }, // 1.15 lines * 240
            alignment: AlignmentType.JUSTIFIED,
          },
        },
        heading1: {
          run: { font: "Calibri", size: 32, bold: true, color: "003366" },
          paragraph: { spacing: { before: 240, after: 120 } },
        },
        heading2: {
          run: { font: "Calibri", size: 28, bold: true, color: "0066CC" },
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
          margin: {
            top: 1417, // 2.5cm
            right: 1417,
            bottom: 1417,
            left: 1417,
          },
        },
      },
      children: [
        // --- PAGE DE GARDE ---
        new Paragraph({ children: [new TextRun({ text: MODEL_REFERENCE, bold: true, size: 32, color: "003366" })], alignment: AlignmentType.CENTER, spacing: { before: 1000, after: 1000 } }),
        new Paragraph({ children: [new TextRun({ text: "BUSINESS PLAN", bold: true, size: 72, color: "0066CC" })], alignment: AlignmentType.CENTER, spacing: { after: 800 } }),

        new Paragraph({ children: [new TextRun({ text: (data.projectTitle || "SANS TITRE").toUpperCase(), bold: true, size: 48 })], alignment: AlignmentType.CENTER, spacing: { before: 400, after: 800 } }),

        new Paragraph({ children: [new TextRun({ text: "PRÉSENTÉ PAR :", size: 24 })], alignment: AlignmentType.CENTER, spacing: { after: 100 } }),
        new Paragraph({ children: [new TextRun({ text: data.promoterName.toUpperCase(), bold: true, size: 32 })], alignment: AlignmentType.CENTER, spacing: { after: 1500 } }),

        new Paragraph({ children: [new TextRun({ text: `Élaboré le ${new Date().toLocaleDateString("fr-FR")}`, size: 20, color: "888888" })], alignment: AlignmentType.CENTER }),

        new Paragraph({ children: [new PageBreak()] }),

        createHeading("1. INFORMATIONS GÉNÉRALES", HeadingLevel.HEADING_1),
        createLabelValue("Nom Prénom", data.promoterName),
        createLabelValue("CIN", data.promoterCin),
        createLabelValue("Adresse", data.promoterAddress),
        createLabelValue("Téléphone", data.promoterPhone),
        createLabelValue("Instruction", data.promoterEducationLevel),

        new Paragraph({ children: [new PageBreak()] }),
        createHeading("2. QUALIFICATIONS ET EXPÉRIENCES", HeadingLevel.HEADING_1),
        ...(data.scientificDiplomas.length || data.professionalDiplomas.length ? [
          new Paragraph({ children: [new TextRun({ text: "Diplômes Scientifiques / Professionnels :", bold: true })], spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [createTableHeaderCell("Diplôme"), createTableHeaderCell("Établissement"), createTableHeaderCell("Année")] }),
              ...[...data.scientificDiplomas, ...data.professionalDiplomas].map(d => new TableRow({
                children: [createTableCell(d.diplomaName), createTableCell(d.institution), createTableCell(d.yearObtained)]
              }))
            ]
          })
        ] : []),
        ...(data.experienceItems && data.experienceItems.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "Expériences Professionnelles :", bold: true })], spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [createTableHeaderCell("Poste"), createTableHeaderCell("Organisme"), createTableHeaderCell("Durée")] }),
              ...data.experienceItems.map(e => new TableRow({
                children: [createTableCell(e.position), createTableCell(e.institution), createTableCell(e.duration)]
              }))
            ]
          })
        ] : []),

        ...(data.trainings.length || data.otherTrainings.length
          ? [createLabelValue("Formations", [...data.trainings, ...data.otherTrainings].join(", "))] : []),
        new Paragraph({ children: [new PageBreak()] }),
        createHeading("3. PRÉSENTATION DU PROJET", HeadingLevel.HEADING_1),
        createLabelValue("Titre", data.projectTitle),
        createLabelValue("Emplacement", data.projectLocation),
        createLabelValue("Nature du Projet", data.projectNature === 'extension' ? 'Extension' : 'Création'),
        new Paragraph({ children: [new TextRun({ text: data.projectDescription || "Pas de description" })], spacing: { before: 200, after: 200 } }),
        createLabelValue("Avantages du projet", data.projectAdvantages),
        createLabelValue("Autorisations administratives", data.projectAuthorizations),
        createHeading("4. CRÉDIT SOLLICITÉ", HeadingLevel.HEADING_1),
        ...creditDocumentFields(data).map(([label, value]) => createLabelValue(label, value)),

        new Paragraph({ children: [new PageBreak()] }),
        createHeading("5. CENTRALE DES RISQUES ET GARANTIES", HeadingLevel.HEADING_1),
        createLabelValue("Crédit BTS en cours", data.hasBtsCredit ? "OUI" : data.riskBtsAnswered ? "NON" : "À confirmer"),
        ...(data.hasBtsCredit ? [new Paragraph({ text: data.btsCreditDetails })] : []),
        createLabelValue("Crédit Système Bancaire", data.hasBankCredit ? "OUI" : data.riskBankAnswered ? "NON" : "À confirmer"),
        ...(data.hasBankCredit ? [new Paragraph({ text: data.bankCreditDetails })] : []),
        createLabelValue("Garanties réelles", data.hasGuarantees ? "OUI" : data.guaranteesAnswered ? "NON" : "À confirmer"),
        ...(data.hasGuarantees ? [new Paragraph({ text: data.guaranteesDetails })] : []),

        new Paragraph({ children: [new PageBreak()] }),
        createHeading("6. PLAN D'INVESTISSEMENT (en TND)", HeadingLevel.HEADING_1),
        new Paragraph({ children: [new TextRun({ text: "6.1 Nouveaux Équipements :", bold: true })], spacing: { before: 100, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableHeaderCell("Désignation"), createTableHeaderCell("Prix HT"), createTableHeaderCell("TTC")] }),
            ...(data.equipments || []).map(e => new TableRow({
              children: [createTableCell(e.name), createTableCell(formatAmount(e.priceUnitHT), AlignmentType.RIGHT), createTableCell(formatAmount(equipmentLineTotalTTC(e)), AlignmentType.RIGHT)]
            }))
          ]
        }),

        ...(data.projectNature === 'extension' && data.existingEquipments && data.existingEquipments.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "6.1bis Équipements Existants (Projet Extension) :", bold: true, color: "006450" })], spacing: { before: 300, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [
                createTableHeaderCell("Désignation", "006450"),
                createTableHeaderCell("Prix d'achat", "006450"),
                createTableHeaderCell("Année d'acq.", "006450"),
                createTableHeaderCell("Durée (ans)", "006450"),
                createTableHeaderCell("Années rest.", "006450"),
                createTableHeaderCell("Amort./an", "006450"),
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

        new Paragraph({ children: [new TextRun({ text: "6.2 Schéma de Financement (Plan Global) :", bold: true })], spacing: { before: 300, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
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
        new Paragraph({ children: [new PageBreak()] }),
        createHeading("7. ÉTUDE DE MARCHÉ ET STRATÉGIE COMMERCIALE", HeadingLevel.HEADING_1),

        new Paragraph({ children: [new TextRun({ text: "Description des produits/services :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.productsDescription || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new TextRun({ text: "Procédé de fabrication / Mode opératoire :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.manufacturingProcess || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new TextRun({ text: "Clientèle cible :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.targetAudience || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new TextRun({ text: "Marché et Concurrence :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.marketStudy || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new TextRun({ text: "Justification du choix de l'emplacement :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.locationDescription || "Non renseigné", spacing: { after: 200 } }),

        // ── 7P Marketing Mix table ──
        new Paragraph({
          children: [new TextRun({ text: "STRATÉGIE MARKETING — LES 7P DU MARKETING MIX :", bold: true, color: "003366", size: 24 })],
          spacing: { before: 300, after: 150 }
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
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
        new Paragraph({ text: data.salesBreakdown || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new TextRun({ text: "Ventilation des achats et règlements :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.purchasingBreakdown || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new TextRun({ text: "Principaux fournisseurs identifiés :", bold: true })], spacing: { before: 200 } }),
        new Paragraph({ text: data.suppliers || "Non renseigné", spacing: { after: 150 } }),

        new Paragraph({ children: [new PageBreak()] }),
        createHeading("8. ÉTUDE DE RENTABILITÉ DÉTAILLÉE", HeadingLevel.HEADING_1),

        // 8.1 Chiffre d'Affaires
        new Paragraph({ children: [new TextRun({ text: "8.1 Chiffre d'Affaires Prévisionnel (en TND) :", bold: true })], spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableHeaderCell("Année"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
            new TableRow({ children: [createTableCell("Chiffre d'Affaires"), ...operatingYears.map(y => createTableCell(formatAmount(y.turnover), AlignmentType.RIGHT))] })
          ]
        }),

        ...(data.rawMaterials && data.rawMaterials.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "8.2 Achats de Matières Premières & Consommations (en TND) :", bold: true })], spacing: { before: 200, after: 100 } }),
          // En mode pourcentage, le moteur ignore le détail par matière : on
          // publie son total plutôt qu'un tableau qui ne correspondrait à rien.
          ...(isRawMaterialsLineIgnored(data) ? [
            new Paragraph({ children: [new TextRun({ text: `Coût calculé en pourcentage du chiffre d'affaires (${formatAmount(data.rawMaterialsCostPercentage)} %) — détail par matière non applicable.` })] }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({ children: [createTableHeaderCell("Poste"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
                new TableRow({ children: [createTableCell("Coût des matières premières"), ...operatingYears.map(y => createTableCell(formatAmount(y.materialsCost), AlignmentType.RIGHT))] })
              ]
            })
          ] : [
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({ children: [createTableHeaderCell("Désignation"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
                ...data.rawMaterials.map(m => new TableRow({
                  children: [
                    createTableCell(m.name),
                    ...operatingYears.map((y, i) => createTableCell(formatAmount(rawMaterialLineCost(m, expensesGrowthFactor(data, i))), AlignmentType.RIGHT))
                  ]
                }))
              ]
            })
          ])
        ] : []),

        ...(data.personnel && data.personnel.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "8.3 Charges de Personnel & Cotisations (en TND) :", bold: true })], spacing: { before: 200, after: 100 } }),
          ...(() => {
            const toutesLignes = operatingYears.every((_, i) => !isPersonnelCostLineIgnored(data, i + 1));
            const explication = data.personnelCostMode === 'percentage'
              ? `Charge de personnel calculée en pourcentage du chiffre d'affaires (${formatAmount(data.personnelCostPercentage)} %) — détail par poste non applicable.`
              : `Contrainte « auto-entrepreneur » : aucune charge de personnel salariée sur les 7 premières années — détail par poste non applicable.`;
            return [
              ...(toutesLignes ? [] : [new Paragraph({ children: [new TextRun({ text: explication })] })]),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({ children: [createTableHeaderCell("Poste"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
                  ...data.personnel.map(p => new TableRow({
                    children: [
                      createTableCell(p.position),
                      ...operatingYears.map((y, i) => {
                        if (!toutesLignes) return createTableCell("non applicable", AlignmentType.CENTER);
                        const cost = personnelLineCost(p, i + 1, expensesGrowthFactor(data, i), data);
                        // `-` = poste non encore pourvu cette année-là.
                        return cost === null
                          ? createTableCell("-", AlignmentType.CENTER)
                          : createTableCell(formatAmount(cost), AlignmentType.RIGHT);
                      })
                    ]
                  })),
                  ...(toutesLignes ? [] : [
                    new TableRow({
                      children: [
                        createTableCell("Total — masse salariale retenue"),
                        ...operatingYears.map(y => createTableCell(formatAmount(y.personnelCost), AlignmentType.RIGHT))
                      ]
                    })
                  ])
                ]
              })
            ];
          })()
        ] : []),

        // 8.4 Charges Extérieures
        new Paragraph({ children: [new TextRun({ text: `8.4 Charges extérieures (projections sur ${operatingYears.length} ans, en TND)`, bold: true })], spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableHeaderCell("Charge"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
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
        new Paragraph({ children: [new TextRun({ text: "8.5 Fiscalité & Taxes (en TND) :", bold: true })], spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableHeaderCell("Désignation"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
            new TableRow({ children: [createTableCell("TCL"), ...operatingYears.map(y => createTableCell(formatAmount(y.tcl), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Impôt sur Sociétés"), ...operatingYears.map(y => createTableCell(formatAmount(y.corporateTax), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("TOTAL FISCALITÉ"), ...operatingYears.map(y => createTableCell(formatAmount(y.totalTaxes), AlignmentType.RIGHT))] }),
          ]
        }),

        // 8.6 Amortissements
        ...(results.detailedAmortization && results.detailedAmortization.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "8.6 Tableau d'Amortissements Détaillé (en TND) :", bold: true })], spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [createTableHeaderCell("Investissement"), createTableHeaderCell("Catégorie"), createTableHeaderCell("Taux"), createTableHeaderCell("Valeur"), ...operatingYears.map((y, i) => createTableHeaderCell(`An ${i + 1}`, "003366"))] }),
              ...results.detailedAmortization.map(item => {
                const category = getAmortizationCategory(item.categoryId);
                return new TableRow({
                  children: [
                    createTableCell(item.name),
                    createTableCell(category ? category.id : "Personnalisé"),
                    createTableCell(formatRate(item.rate), AlignmentType.RIGHT),
                    createTableCell(formatAmount(item.ht), AlignmentType.RIGHT),
                    ...item.yearlyValues.map((v: number) => createTableCell(formatAmount(v), AlignmentType.RIGHT))
                  ]
                });
              })
            ]
          }),
          new Paragraph({ children: [new TextRun({ text: `Taux maximums linéaires — ${AMORTIZATION_DECREE}.`, italics: true, size: 16 })], spacing: { before: 60, after: 120 } })
        ] : []),

        // 8.7 Charges Financières
        ...(results.loanRepayment && results.loanRepayment.length > 0 ? [
          new Paragraph({ children: [new TextRun({ text: "8.7 Tableau des Charges Financières (Crédit) (en TND) :", bold: true })], spacing: { before: 200, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [createTableHeaderCell("Année"), createTableHeaderCell("Principal"), createTableHeaderCell("Intérêts"), createTableHeaderCell("Paiements de l’année"), createTableHeaderCell("Restant Dû")] }),
              ...results.loanRepayment.map(l => new TableRow({
                children: [createTableCell(`An ${l.year}`), createTableCell(formatAmount(l.principal), AlignmentType.RIGHT), createTableCell(formatAmount(l.interest), AlignmentType.RIGHT), createTableCell(formatAmount(l.total), AlignmentType.RIGHT), createTableCell(formatAmount(l.remainingBalance), AlignmentType.RIGHT)]
              }))
            ]
          })
        ] : []),


        new Paragraph({ children: [new TextRun({ text: `8.8 Tableau d'Exploitation Prévisionnel (en TND) :`, bold: true })], spacing: { before: 200, after: 100 } }),
        ...(historicalFlowNote(data) ? [new Paragraph({ text: historicalFlowNote(data) })] : []),
        ...manualCostReconciliation(data, results).map(row => new Paragraph({ text: reconciliationText(row) })),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableHeaderCell("Désignation"), ...results.years.map((y, i) => createTableHeaderCell(data.includeYearZero ? (i === 0 ? "Année 0" : `Année ${i}`) : `Année ${i + 1}`, "003366"))] }),
            new TableRow({ children: [createTableCell("Chiffre Affaires"), ...results.years.map(y => createTableCell(formatAmount(y.turnover), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Achats Matières"), ...results.years.map(y => createTableCell(`(${formatAmount(y.materialsCost)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Charges Personnel"), ...results.years.map(y => createTableCell(`(${formatAmount(y.personnelCost)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Services Extérieurs"), ...results.years.map(y => createTableCell(`(${formatAmount(y.externalChargesTotal)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Amortissements"), ...results.years.map(y => createTableCell(`(${formatAmount(y.amortization)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Charges Financières"), ...results.years.map(y => createTableCell(`(${formatAmount(y.financialCharges)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("TOTAL DES CHARGES", AlignmentType.LEFT), ...results.years.map(y => createTableCell(`(${formatAmount(y.totalExpenses)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("RÉSULTAT AVANT IMPÔT"), ...results.years.map(y => createTableCell(formatAmount(y.preTaxIncome), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Fiscalité"), ...results.years.map(y => createTableCell(`(${formatAmount(y.totalTaxes)})`, AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("RÉSULTAT NET"), ...results.years.map(y => createTableCell(formatAmount(y.netResult), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Variation du BFR"), ...results.years.map(y => createTableCell(formatAmount(y.variationBFR), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Investissement Initial (Flux)"), ...results.years.map(y => createTableCell(formatAmount(y.initialInvestment), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Cash Flow Net"), ...results.years.map(y => createTableCell(formatAmount(y.netCashFlow), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Taux d'actualisation"), ...results.years.map(() => createTableCell((data.discountRate ?? 12) + "%", AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Cash Flow Actualisé"), ...results.years.map(y => createTableCell(formatAmount(y.discountedCashFlow), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("Cumul Cash Flow Actualisé"), ...results.years.map(y => createTableCell(formatAmount(y.cumulativeDiscountedCashFlow), AlignmentType.RIGHT))] }),
            new TableRow({ children: [createTableCell("CAF"), ...results.years.map(y => createTableCell(formatAmount(y.cashFlow), AlignmentType.RIGHT))] }),
          ]
        }),

        new Paragraph({ children: [new TextRun({ text: `8.9 Tableau d'Exploitation de l'Année de Croisière (${results.summary.cruiseYear}) (en TND) :`, bold: true })], spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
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

        new Paragraph({ children: [new PageBreak()] }),
        new Paragraph({ text: "8.10 ANALYSE DE PERFORMANCE ET RENTABILITÉ GLOBALE", heading: HeadingLevel.HEADING_2, spacing: { before: 400, after: 200 } }),
        new Paragraph({ children: [new TextRun({ text: "Analyse des Coûts (Année Croisière) :", bold: true })], spacing: { before: 200, after: 100 } }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableCell("Frais Fixes"), createTableCell(formatAmount(results.summary.fixedCostsCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Frais Variables"), createTableCell(formatAmount(results.summary.variableCostsCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Marge sur Coût Variable"), createTableCell(formatAmount(results.summary.contributionMarginCruise), AlignmentType.RIGHT)] }),
            new TableRow({ children: [createTableCell("Point Mort (Chiffre d'Affaires Critique)"), createTableCell(breakEvenText(results.summary, formatAmount), AlignmentType.RIGHT)] }),
          ]
        }),

        new Paragraph({ children: [new TextRun({ text: "Indicateurs de Rentabilité Globale :", bold: true })], spacing: { before: 200, after: 100 } }),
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

        new Paragraph({ children: [new PageBreak()] }),
        createHeading("9. ANALYSE FFOM (SWOT)", HeadingLevel.HEADING_1),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ children: [createTableHeaderCell("FORCES", "228B22"), createTableHeaderCell("FAIBLESSES", "B22222")] }),
            new TableRow({ children: [createTableCell(data.strengths || "-"), createTableCell(data.weaknesses || "-")] }),
            new TableRow({ children: [createTableHeaderCell("OPPORTUNITÉS", "228B22"), createTableHeaderCell("MENACES", "B22222")] }),
            new TableRow({ children: [createTableCell(data.opportunities || "-"), createTableCell(data.threats || "-")] }),
          ]
        }),

        new Paragraph({ children: [new PageBreak()] }),
        createHeading("10. CONCLUSION ET RECOMMANDATIONS", HeadingLevel.HEADING_1),
        new Paragraph({ text: data.conclusion || "Non renseigné", spacing: { after: 200 } }),
        new Paragraph({ children: [new TextRun({ text: "Avis du Rédacteur : ", bold: true }), new TextRun({ text: data.editorAdvice || "Non renseigné" })] }),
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
  if (format === "pdf") return exportToPDF(data, createProjectBackup(data, auditReport));
  if (format === "pdf-share") return exportToPDF(data);
  if (format === "json") return exportToJson(data, auditReport);
  return exportToDocx(data);
};
