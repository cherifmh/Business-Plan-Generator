import { calculateFiscalYear, fiscalSocial, progressiveIRPP, resolveFiscalYear } from "@/utils/tunisianFiscal";
import type { FiscalRegime } from "@/types/businessPlan";
import { FISCAL_LIMITS, FISCAL_VERSION } from "@/data/tunisianFiscalRules";
import { BusinessPlanData, EquipmentItem, EquipmentPriceMode, ExistingEquipmentItem, PersonnelItem, RawMaterialItem, ExternalCharges, YearlyResults, OperatingResults } from "@/types/businessPlan";
import {
    annualAmortizationAmount,
    effectiveAmortizationDuration,
    effectiveAmortizationRate,
    getAmortizationCategory,
} from "@/data/amortizationCategories";

const normalizeLegalStructure = (value?: string) => {
    const normalized = (value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[-_]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (normalized === "pp" || normalized.includes("personne physique")) return "PP";
    if (normalized === "auto entrepreneur" || normalized === "autoentrepreneur") return "AUTO_ENTREPRENEUR";
    if (normalized === "suarl") return "SUARL";
    if (normalized === "sarl") return "SARL";
    if (normalized === "sa") return "SA";
    return (value || "").toUpperCase();
};

/* ═══════════════════════════════════════════════════════════════════════════
   SOURCE UNIQUE DES MONTANTS DE LIGNE

   Les documents exportes (PDF, DOCX) doivent afficher exactement les memes
   chiffres que le moteur. Ces fonctions sont donc appelees par le moteur ET
   par les exportateurs : aucune formule ne doit etre reecrite ailleurs, sinon
   le detail d'un tableau finirait par contredire le total affiche plus loin
   dans le document remis a la banque.
   ═══════════════════════════════════════════════════════════════════════════ */

const finiteAmount = (value: number): number | null => Number.isFinite(value) ? value : null;

/** Conserve la précision du devis et laisse l'arrondi au millime à l'affichage. */
export function equipmentLineAmounts(item: EquipmentItem) {
    const inputMode = item.priceInputMode ?? "HTVA";
    const referenceIsTTC = item.priceUnitTTC !== undefined;
    const reference = (referenceIsTTC ? item.priceUnitTTC : item.priceUnitHT) ?? null;
    const price = reference != null && Number.isFinite(reference) && reference >= 0 ? reference : null;
    const rate = item.tvaRate != null && Number.isFinite(item.tvaRate) && item.tvaRate >= 0
        ? item.tvaRate / 100 : null;
    const quantity = item.quantity != null && Number.isFinite(item.quantity) && item.quantity > 0
        ? item.quantity : null;

    const unitHT = referenceIsTTC ? (price == null || rate == null ? null : finiteAmount(price / (1 + rate))) : price;
    const unitTTC = referenceIsTTC ? price : (price == null || rate == null ? null : finiteAmount(price * (1 + rate)));
    const totalHT = quantity == null || unitHT == null ? null : finiteAmount(unitHT * quantity);
    // Pour une saisie historique HTVA, conserve l'ordre des opérations du moteur.
    const totalTTC = referenceIsTTC
        ? (quantity == null || unitTTC == null ? null : finiteAmount(unitTTC * quantity))
        : (totalHT == null || rate == null ? null : finiteAmount(totalHT + totalHT * rate));
    const totalTVA = totalHT == null || totalTTC == null ? null : totalTTC - totalHT;
    const inputPrice = (inputMode === "TTC") === referenceIsTTC
        ? reference
        : inputMode === "TTC" ? unitTTC : unitHT;
    const problem = reference == null ? "prix-absent"
        : price == null ? "prix-invalide"
        : item.tvaRate == null ? "tva-absente"
        : rate == null ? "tva-invalide"
        : quantity == null ? "quantite-invalide"
        : totalTVA == null || unitHT == null || unitTTC == null ? "montant-invalide"
        : null;
    const canChangeMode = reference == null || (unitHT != null && unitTTC != null);
    return { inputMode, inputPrice, unitHT, unitTTC, totalHT, totalTVA, totalTTC, problem, canChangeMode };
}

export const equipmentInputsComplete = (items: EquipmentItem[]) =>
    items.every(item => equipmentLineAmounts(item).problem === null);

/** Reprend le prix HTVA dérivé dans les sauvegardes destinées aux anciens lecteurs. */
export function syncEquipmentLegacyPrice(item: EquipmentItem): EquipmentItem {
    if (item.priceUnitTTC === undefined) return item;
    return { ...item, priceUnitHT: equipmentLineAmounts(item).unitHT };
}

export function changeEquipmentPriceMode(item: EquipmentItem, mode: EquipmentPriceMode): EquipmentItem {
    const amounts = equipmentLineAmounts(item);
    if (mode === amounts.inputMode || !amounts.canChangeMode) return item;
    // Le devis d'origine reste la référence tant que le prix ou le taux ne change pas.
    return { ...item, priceInputMode: mode };
}

export function setEquipmentUnitPrice(item: EquipmentItem, price: number | null): EquipmentItem {
    if (item.priceInputMode === "TTC") return syncEquipmentLegacyPrice({ ...item, priceUnitTTC: price });
    return { ...item, priceUnitHT: price, priceUnitTTC: undefined };
}

export function setEquipmentTVARate(item: EquipmentItem, tvaRate: number | null): EquipmentItem {
    if (item.tvaRate === tvaRate) return item;
    const { inputPrice } = equipmentLineAmounts(item);
    return setEquipmentUnitPrice({ ...item, tvaRate }, inputPrice);
}

export const equipmentLineTotalTTC = (item: EquipmentItem): number => equipmentLineAmounts(item).totalTTC ?? 0;

/** Dotation annuelle d'equipement existant (amortissement lineaire). */
export const existingEquipmentAnnualAmortization = (item: ExistingEquipmentItem): number =>
    annualAmortizationAmount(item.purchasePrice, item);

/**
 * Dotation d'une ligne pour une annee de projection donnee.
 * Le cumul est plafonne a la valeur d'origine : indispensable depuis que les
 * categories du decret peuvent produire des durees decimales (15 % -> 6,6667
 * ans), sans quoi une 7e annee serait amortie a tort.
 */
const amortizationForYear = (
    base: number,
    item: { duration?: number; amortizationRate?: number },
    yearOffset: number
): number => {
    const annual = annualAmortizationAmount(base, item);
    const duration = effectiveAmortizationDuration(item) || item.duration || 0;
    // Tolérance de 0,001 an : évite qu'un taux comme 33,33 % (3,0003 an)
    // n'ajoute une 4e année résiduelle de 0,01 %.
    if (annual <= 0 || yearOffset < 0 || duration <= 0 || yearOffset >= duration - 0.001) return 0;
    const remainingBeforeYear = Math.max(0, base - annual * yearOffset);
    return Math.min(annual, remainingBeforeYear);
};

/** Cout annuel d'une matiere premiere, croissance des charges comprise. */
export const rawMaterialLineCost = (item: RawMaterialItem, growthFactor: number): number =>
    item.costUnit * item.quantityAnnual * growthFactor;

/** Facteur de croissance des charges applique a l'annee d'index `yearOffset`. */
export const expensesGrowthFactor = (data: BusinessPlanData, yearOffset: number): number =>
    Math.pow(1 + (data.expensesGrowthRate || 0) / 100, yearOffset);

/**
 * Masse salariale brute d'une ligne de personnel pour une annee donnee.
 * Renvoie `null` si la ligne n'est pas encore active (recrutement ulterieur).
 */
export const personnelLineGrossSalary = (p: PersonnelItem, year: number): number | null => {
    if ((p.startYear || 1) > year) return null;
    // Donnees annuelles specifiques a cette annee, sinon valeurs de base.
    const yearData = p.yearlyData?.find((yd) => yd.year === year);
    const count = yearData?.count ?? p.count;
    const salaryBrut = yearData?.salaryBrut ?? p.salaryBrut;
    return salaryBrut * count * p.monthsWorked;
};

/**
 * Charge totale d'une ligne de personnel (salaire brut + CNSS + TFP + FOPROLOS),
 * croissance comprise. Renvoie `null` si la ligne n'est pas active cette annee.
 */
export const personnelLineCost = (
    p: PersonnelItem,
    year: number,
    growthFactor: number,
    data: BusinessPlanData
): number | null => {
    const gross = personnelLineGrossSalary(p, year);
    if (gross === null) return null;
    const chargesRate = (data.socialChargesRate || 0) + data.tfpRate + data.foprolosRate;
    return gross * growthFactor * (1 + chargesRate / 100);
};

/**
 * Vrai lorsque le moteur ne derives PAS la masse salariale des lignes de
 * personnel (mode pourcentage, ou contrainte de l'auto-entrepreneur).
 * Dans ce cas, un tableau par poste afficherait des montants qui ne
 * correspondent a rien dans les comptes : l'exportateur doit s'abstenir.
 */
export const isPersonnelCostLineIgnored = (data: BusinessPlanData, year: number, fiscal?: YearlyResults["fiscal"]): boolean => {
    if (data.personnelCostMode === 'percentage' && data.personnelCostPercentage != null) return true;
    if (fiscal) return fiscal.regime === "auto";
    if (normalizeLegalStructure(data.legalStructure) === 'AUTO_ENTREPRENEUR' && year <= 7) return true;
    return false;
};

/** Idem pour les matieres premieres calculees en pourcentage du CA. */
export const isRawMaterialsLineIgnored = (data: BusinessPlanData): boolean =>
    data.rawMaterialsCostMode === 'percentage' && data.rawMaterialsCostPercentage != null;

export const calculateInvestment = (equipments: EquipmentItem[]) => {
    let totalHT = 0;
    let totalTVA = 0;
    let totalTTC = 0;

    equipments.forEach(item => {
        const amounts = equipmentLineAmounts(item);
        totalHT += amounts.totalHT ?? 0;
        totalTVA += amounts.totalTVA ?? 0;
        totalTTC += amounts.totalTTC ?? 0;
    });

    return { totalHT, totalTVA, totalTTC };
};

export const calculateAmortization = (
    equipments: EquipmentItem[],
    yearOffset: number = 0,
    existingEquipments?: ExistingEquipmentItem[],
    currentSystemYear = getCurrentSystemYear()
) => {
    let totalAmortization = 0;

    // Nouveaux équipements (investissement)
    equipments.forEach(item => {
        const ht = equipmentLineAmounts(item).totalHT ?? 0;
        totalAmortization += amortizationForYear(ht, item, yearOffset);
    });

    // Équipements existants (extension) — amortis sur les années restantes
    (existingEquipments || []).forEach(item => {
        const yearsElapsed = Math.max(0, currentSystemYear - item.acquisitionYear);
        const annual = annualAmortizationAmount(item.purchasePrice, item);
        const duration = effectiveAmortizationDuration(item) || item.duration;
        const remainingYears = Math.max(0, duration - yearsElapsed);
        if (annual <= 0 || yearOffset >= remainingYears - 0.001) return;
        // Valeur résiduelle au début de l'année de projection, après les
        // années déjà écoulées depuis l'acquisition.
        const remainingBase = Math.max(0, item.purchasePrice - annual * yearsElapsed);
        const remainingAtYear = Math.max(0, remainingBase - annual * yearOffset);
        totalAmortization += Math.min(annual, remainingAtYear);
    });

    return totalAmortization;
};

export const calculatePersonnelCost = (personnel: PersonnelItem[], socialChargesRate: number, tfpRate: number = 2, foprolosRate: number = 1, targetYear: number = 1) => {
    let totalGrossSalary = 0;

    personnel.forEach(p => {
        const gross = personnelLineGrossSalary(p, targetYear);
        if (gross !== null) totalGrossSalary += gross;
    });

    const cnss = totalGrossSalary * (socialChargesRate / 100);
    const tfp = totalGrossSalary * (tfpRate / 100);
    const foprolos = totalGrossSalary * (foprolosRate / 100);

    const totalCost = totalGrossSalary + cnss + tfp + foprolos;

    return { totalGrossSalary, cnss, tfp, foprolos, totalCost };
};

export const calculateExternalCharges = (charges: ExternalCharges) => {
    const values = Object.values(charges) as number[];
    return values.reduce((a, b) => a + b, 0);
};

// SMIG values by year
export const SMIG_BY_YEAR: Record<number, number> = {
    2026: 554.793,
    2027: 582.400,
    2028: 611.520,
};

// Default SMIG for years beyond 2028
const DEFAULT_SMIG_POST_2028 = 611.520;

/**
 * Get the default SMIG value based on system year
 * - 2026: 554.793
 * - 2027: 582.400
 * - 2028+: 611.520
 */
export const getDefaultSMIGForYear = (year: number): number => {
    if (year <= 2026) return SMIG_BY_YEAR[2026];
    if (year === 2027) return SMIG_BY_YEAR[2027];
    return SMIG_BY_YEAR[2028] ?? DEFAULT_SMIG_POST_2028;
};

/**
 * Get the current system year
 */
export const getCurrentSystemYear = (): number => {
    return new Date().getFullYear();
};

/**
 * Calculate SMIG for a specific projection year based on system year
 * @param systemYear - The current system year (when the business plan is created)
 * @param projectionYearOffset - The offset from system year (0 = first year, 1 = second year, etc.)
 * @param userSmig - The SMIG value entered by user (optional override)
 * @returns The SMIG value to use for that projection year
 */
export const calculateSMIGForProjectionYear = (
    systemYear: number,
    projectionYearOffset: number,
    userSmig?: number
): number => {
    // If user has manually set a SMIG, use it for all years
    if (userSmig !== undefined && userSmig > 0) {
        return userSmig;
    }

    // Calculate the projection year
    const projectionYear = systemYear + projectionYearOffset;

    // Return SMIG based on projection year
    return getDefaultSMIGForYear(projectionYear);
};

export const calculateCNSS_TNS = (
    classe: number = 1,
    smig: number = 554.793,
    nbMois: number = 3
) => {
    const coefficients: Record<number, number> = {
        1: 1,
        2: 1.5,
        3: 2,
        4: 2.5,
        5: 3,
        6: 4,
        7: 6,
        8: 10,
        9: 14,
        10: 18
    };

    const safeClasse = Math.min(10, Math.max(1, Math.trunc(classe || 1)));
    const safeSmig = Number.isFinite(smig) && smig > 0 ? smig : 554.793;
    const safeNbMois = Number.isFinite(nbMois) && nbMois > 0 ? nbMois : 3;
    const coefficient = coefficients[safeClasse] || 1;
    const cotisation = safeSmig * coefficient * 0.1471 * safeNbMois;

    return Number(cotisation.toFixed(3));
};

export const calculateFinancialPlan = (data: BusinessPlanData) => {
    const { totalTTC } = calculateInvestment(data.equipments || []);
    const fad = data.studyModel === "bts_simplified" ? data.simplified?.fad ?? 0 : 0;
    const uses = totalTTC + (data.startupCosts || 0) + (data.amenagements || 0) + (data.workingCapital || 0) + fad;

    const personal = data.personalContribution || 0;
    const grant = data.grantAmount || 0;
    const dotation = data.dotation || 0;
    const loan = data.bankLoan || 0;
    const other = data.otherFunding || 0;

    const resources = personal + grant + dotation + loan + other;
    const gap = resources - uses;

    return { uses, resources, gap };
};

export const calculateLoanRepayment = (amount: number, durationMonths: number, annualRate: number, projectionYears: number = 3) => {
    if (amount <= 0 || durationMonths <= 0) return [];

    const monthlyRate = (annualRate / 100) / 12;
    // Annuity formula
    const monthlyPayment = monthlyRate > 0
        ? (amount * monthlyRate * Math.pow(1 + monthlyRate, durationMonths)) / (Math.pow(1 + monthlyRate, durationMonths) - 1)
        : amount / durationMonths;

    let remainingBalance = amount;
    const schedule = [];

    for (let year = 1; year <= projectionYears; year++) {
        let yearlyPrincipal = 0;
        let yearlyInterest = 0;

        for (let month = 1; month <= 12; month++) {
            if (remainingBalance > 0) {
                const interestPayment = remainingBalance * monthlyRate;
                const principalPayment = Math.min(remainingBalance, monthlyPayment - interestPayment);

                yearlyInterest += interestPayment;
                yearlyPrincipal += principalPayment;
                remainingBalance -= principalPayment;
            }
        }

        schedule.push({
            year,
            principal: yearlyPrincipal,
            interest: yearlyInterest,
            total: yearlyPrincipal + yearlyInterest,
            remainingBalance: Math.max(0, remainingBalance)
        });
    }

    return schedule;
};

export const calculateDetailedAmortization = (
    equipments: EquipmentItem[],
    projectionYears: number = 7,
    existingEquipments?: ExistingEquipmentItem[],
    currentSystemYear = getCurrentSystemYear()
) => {

    // Nouvelles lignes (équipements achetés dans le cadre de ce projet)
    const newRows = (equipments || []).map((item, sourceIndex) => {
        const ht = equipmentLineAmounts(item).totalHT ?? 0;
        const annual = annualAmortizationAmount(ht, item);
        const duration = effectiveAmortizationDuration(item) || item.duration;
        const category = getAmortizationCategory(item.categoryId);
        const yearlyValues = [];
        for (let y = 0; y < projectionYears; y++) {
            // Plafonnement au cumul et arrêt à la durée : couvre les durées
            // décimales du décret (15 % -> 6,6667 ans, dernière année partielle).
            yearlyValues.push(
                annual > 0 && y < duration - 0.001
                    ? Math.min(annual, Math.max(0, ht - annual * y))
                    : 0
            );
        }
        return {
            name: item.name,
            ht,
            duration,
            rate: effectiveAmortizationRate(item),
            categoryId: category?.id,
            categoryLabel: category?.label,
            yearlyValues,
            sourceIndex,
        };
    });

    // Lignes des équipements existants (extension) — amortissement sur années restantes
    const existingRows = (existingEquipments || []).map((item, sourceIndex) => {
        const yearsElapsed = Math.max(0, currentSystemYear - item.acquisitionYear);
        const annual = annualAmortizationAmount(item.purchasePrice, item);
        const duration = effectiveAmortizationDuration(item) || item.duration;
        const remainingYears = Math.max(0, duration - yearsElapsed);
        const remainingBase = Math.max(0, item.purchasePrice - annual * yearsElapsed);
        const category = getAmortizationCategory(item.categoryId);
        const yearlyValues = [];
        for (let y = 0; y < projectionYears; y++) {
            // L'équipement est amortissable tant qu'il reste de la valeur et
            // que la durée restante n'est pas épuisée.
            yearlyValues.push(
                annual > 0 && y < remainingYears - 0.001
                    ? Math.min(annual, Math.max(0, remainingBase - annual * y))
                    : 0
            );
        }
        return {
            name: `${item.name} (existant)`,
            ht: item.purchasePrice,
            duration,
            rate: effectiveAmortizationRate(item),
            categoryId: category?.id,
            categoryLabel: category?.label,
            yearlyValues,
            isExisting: true,
            remainingYears,
            sourceIndex,
        };
    });

    return [...newRows, ...existingRows];
};

export function operatingCostStructure(data: BusinessPlanData, year: YearlyResults) {
    const personnelIsVariable = data.personnelCostMode === "percentage" && data.personnelCostPercentage != null;
    const variable = year.materialsCost + (personnelIsVariable ? Math.max(0, year.personnelCost - (year.fiscal?.social.amount ?? 0)) : 0);
    const fixed = year.totalExpenses - variable + year.totalTaxes - year.corporateTax - (year.fiscal?.css ?? 0);
    const contribution = year.turnover - variable;
    const breakEven = year.turnover > 0 && contribution > 0 ? fixed * year.turnover / contribution : null;
    return { variable, fixed, contribution, breakEven };
}

export function loanInputsComplete(data: BusinessPlanData) {
    const credit = data.bankLoan || data.loanAmount;
    return data.bankLoan === data.loanAmount && credit >= 0
        && !data.importedNumberReview?.some(issue => !issue.reviewed && ["loanAmount", "bankLoan", "loanDuration", "loanInterestRate"].includes(issue.field))
        && (credit === 0 || (Number.isInteger(data.loanDuration) && data.loanDuration > 0 && Number.isFinite(data.loanInterestRate) && data.loanInterestRate >= 0));
}

export function breakEvenText(summary: OperatingResults["summary"], format: (value: number) => string) {
    if (summary.cruiseYearData.turnover <= 0) return "Chiffre d’affaires à renseigner";
    return summary.breakEvenPoint != null && Number.isFinite(summary.breakEvenPoint)
        ? format(summary.breakEvenPoint)
        : "Seuil inatteignable selon les hypothèses";
}

export function historicalFlowNote(data: BusinessPlanData) {
    if (!data.includeYearZero) return "";
    return data.financialRulesVersion === "2"
        ? "Année 0 : la CAF historique est présentée à titre informatif. Le flux net de démarrage comprend l’investissement et le fonds de roulement sans cette CAF."
        : "Année 0 : selon la convention historique, le flux net comprend la CAF de cet exercice, l’investissement et le fonds de roulement.";
}

const manualCostLabels = {
    materialsCost: "Achats de matières",
    personnelCost: "Charges de personnel",
    amortization: "Amortissements",
    servicesExterieursTotal: "Services extérieurs",
    autresServicesExterieursTotal: "Autres services extérieurs",
    financialCharges: "Charges financières",
} as const;

export function manualCostReconciliation(data: BusinessPlanData, results: OperatingResults) {
    const fields = Object.keys(manualCostLabels) as (keyof typeof manualCostLabels)[];
    const edits = Object.entries(data.manualProjections ?? {}).flatMap(([key, row]) => {
        const index = Number(key);
        return row && index >= 0 && index < data.projectionYears ? fields.flatMap(field =>
            row[field] == null ? [] : [{ index, field }]) : [];
    });
    if (!edits.length) return [];
    const manualProjections = Object.fromEntries(Object.entries(data.manualProjections ?? {}).map(([index, row]) =>
        [index, row?.turnover == null ? {} : { turnover: row.turnover }]));
    const base = calculateOperatingResults({ ...data, manualProjections });
    const offset = data.includeYearZero ? 1 : 0;
    return edits.flatMap(({ index, field }) => {
        const baseline = base.years[index + offset]?.[field];
        const retained = results.years[index + offset]?.[field];
        return baseline == null || retained == null ? [] : [{ year: index + 1, label: manualCostLabels[field], baseline, difference: retained - baseline, retained }];
    });
}

export const calculateOperatingResults = (data: BusinessPlanData): OperatingResults => {
    const yearsToProject = Math.round(Math.min(10, Math.max(1, data.projectionYears || 7)));

    const loanRepayment = calculateLoanRepayment(
        (data.bankLoan || data.loanAmount || 0),
        data.financialRulesVersion === "2" ? data.loanDuration : data.loanDuration || 84,
        data.loanInterestRate ?? 0,
        yearsToProject
    );

    let years: YearlyResults[] = [];
    for (let i = 0; i < yearsToProject; i++) {
        years.push(calculateYearlyResults(data, i, loanRepayment[i]?.interest || 0, years[i - 1]?.fiscal?.regime));
    }
    const optionalPayments = new Map<number, number>();
    for (const year of years) {
        for (const payment of year.fiscal?.payments ?? []) {
            const paymentYear = Number(payment.date.slice(0, 4));
            optionalPayments.set(paymentYear, (optionalPayments.get(paymentYear) ?? 0) + payment.amount);
        }
    }
    let optionalTaxBalance = 0;
    for (const year of years) {
        if (!year.fiscal) continue;
        const accrued = year.fiscal.regime === "optionnel" ? year.fiscal.tax : 0;
        const paid = optionalPayments.get(year.fiscal.year) ?? 0;
        optionalTaxBalance += accrued - paid;
        year.optionalTaxPaid = paid;
        year.optionalTaxBalance = optionalTaxBalance;
        year.taxCashAdjustment = accrued - paid;
    }

    // --- APPLY YEAR 0 & CASH FLOW LOGIC ---
    const workingCapital = data.workingCapital || 0;
    // Initial Investment (Excluding WC) = Total Investment (TTC) + Startup Costs + Amenagements
    const { totalTTC } = calculateInvestment(data.equipments || []);
    const investmentExclWC = totalTTC + (data.startupCosts || 0) + (data.amenagements || 0) +
        (data.studyModel === "bts_simplified" ? data.simplified?.fad ?? 0 : 0);

    const discountRate = (data.discountRate ?? 12) / 100;

    if (data.includeYearZero) {
        // Create Year 0
        const yearZero: YearlyResults = {
            turnover: 0, materialsCost: 0, personnelCost: 0, totalGrossSalary: 0,
            cnss: 0, tfp: 0, foprolos: 0, tcl: 0, servicesExterieursTotal: 0,
            autresServicesExterieursTotal: 0, externalChargesTotal: 0, amortization: 0,
            financialCharges: 0, totalExpenses: 0, preTaxIncome: 0, corporateTax: 0,
            totalTaxes: 0, netResult: 0, cashFlow: 0,

            variationBFR: -workingCapital,
            initialInvestment: -investmentExclWC,
            netCashFlow: -workingCapital - investmentExclWC,
            discountCoefficient: 1, // Year 0 is now
            discountedCashFlow: -workingCapital - investmentExclWC,
            cumulativeDiscountedCashFlow: -workingCapital - investmentExclWC
        };

        // Apply manual overrides for Year 0 (stored under key -1 in manualProjections)
        const year0Overrides = data.manualProjections?.[-1];
        if (year0Overrides) {
            if (year0Overrides.turnover !== undefined) yearZero.turnover = year0Overrides.turnover;
            if (year0Overrides.materialsCost !== undefined) yearZero.materialsCost = year0Overrides.materialsCost;
            if (year0Overrides.personnelCost !== undefined) yearZero.personnelCost = year0Overrides.personnelCost;
            if (year0Overrides.servicesExterieursTotal !== undefined) yearZero.servicesExterieursTotal = year0Overrides.servicesExterieursTotal;
            if (year0Overrides.autresServicesExterieursTotal !== undefined) yearZero.autresServicesExterieursTotal = year0Overrides.autresServicesExterieursTotal;
            if (year0Overrides.financialCharges !== undefined) yearZero.financialCharges = year0Overrides.financialCharges;
            if (year0Overrides.amortization !== undefined) yearZero.amortization = year0Overrides.amortization;

            // Recalculate derived values
            yearZero.totalExpenses = yearZero.materialsCost + yearZero.personnelCost +
                yearZero.servicesExterieursTotal + yearZero.autresServicesExterieursTotal +
                yearZero.financialCharges + yearZero.amortization;
            yearZero.preTaxIncome = yearZero.turnover - yearZero.totalExpenses;
            yearZero.netResult = yearZero.preTaxIncome;
            yearZero.cashFlow = yearZero.netResult + yearZero.amortization;
            yearZero.netCashFlow = (data.financialRulesVersion === "2" ? 0 : yearZero.cashFlow) + yearZero.variationBFR + yearZero.initialInvestment;
            yearZero.discountedCashFlow = yearZero.netCashFlow; // discountCoefficient = 1 for Year 0
            yearZero.cumulativeDiscountedCashFlow = yearZero.discountedCashFlow;
        }

        // Prepend Year 0
        years = [yearZero, ...years];

        // Recalculate subsequent years (Year 1 is now index 1)
        // For years 1..N, variationBFR & initialInvestment are 0 (in this simple model)
        // We just need to update discount coefficients and cumul
        let cumulative = yearZero.discountedCashFlow;

        for (let i = 1; i < years.length; i++) {
            const y = years[i];
            y.variationBFR = 0;
            y.initialInvestment = 0;
            y.netCashFlow = y.cashFlow + (y.taxCashAdjustment ?? 0);

            // Discounting: Year 1 is 1 year away, Year 2 is 2 years away...
            // Wait, if Year 0 is "now", Year 1 is "1 year from now".
            // Coefficient for Year N = 1 / (1+t)^N
            y.discountCoefficient = 1 / Math.pow(1 + discountRate, i);
            y.discountedCashFlow = y.netCashFlow * y.discountCoefficient;

            cumulative += y.discountedCashFlow;
            y.cumulativeDiscountedCashFlow = cumulative;
        }

    } else {
        // No Year 0
        // Year 1 takes the hit
        let cumulative = 0;

        for (let i = 0; i < years.length; i++) {
            const y = years[i];

            if (i === 0) {
                y.variationBFR = -workingCapital;
                y.initialInvestment = -investmentExclWC;
            } else {
                y.variationBFR = 0;
                y.initialInvestment = 0;
            }

            const operatingFlow = y.cashFlow + (y.taxCashAdjustment ?? 0);
            y.netCashFlow = operatingFlow + y.variationBFR + y.initialInvestment;

            // Discounting: Year 1 is 1 year away so power is i+1 (since i starts at 0 for Year 1)
            // Discount coefficient: no discount for Year 0 and first operating year
            const exponent = i + 1;
            y.discountCoefficient = 1 / Math.pow(1 + discountRate, exponent);
            y.discountedCashFlow = data.financialRulesVersion === "2"
                ? operatingFlow * y.discountCoefficient + y.initialInvestment + y.variationBFR
                : y.netCashFlow * y.discountCoefficient;

            cumulative += y.discountedCashFlow;
            y.cumulativeDiscountedCashFlow = cumulative;
        }
    }

    // Summary Indicators (Recalculate based on new flows)
    // 1. VAN (NPV) = Cumulative at end
    const van = years[years.length - 1].cumulativeDiscountedCashFlow; // Already includes negative investment

    // 2. Payback Period
    // We look for when Cumulative becomes positive (if we include investment in cumul)
    // In our new cumul, we started with negative investment. So payback is when cumul > 0.
    let paybackYears = 0;
    let paybackMonths = 0;
    let recovered = false;

    let cumulNonDisc = 0;
    let paybackResult = null;
    const totalInvForPayback = investmentExclWC + workingCapital; // Total initial cash out (investment)

    // Year 0 operating cash flow — can be negative (pre-investment losses) or positive.
    // Must be factored into both IRR and payback because it represents real cash consumed/generated.
    const year0OperatingCF = data.financialRulesVersion !== "2" && data.includeYearZero ? (years[0]?.cashFlow || 0) : 0;

    // Effective total to recover = investment outlay MINUS Year 0 operating CF
    // (If Y0 CF is negative = losses, this adds to what must be recovered)
    const totalToRecover = totalInvForPayback - year0OperatingCF;

    // We iterate strictly over operating years (Projected Years)
    // If Year 0 exists, it's just the investment year (already factored into totalToRecover).
    const operatingYears = data.includeYearZero ? years.slice(1) : years;

    recovered = false;
    for (let i = 0; i < operatingYears.length; i++) {
        const flow = operatingYears[i].cashFlow + (operatingYears[i].taxCashAdjustment ?? 0);
        if (cumulNonDisc + flow >= totalToRecover) {
            const needed = totalToRecover - cumulNonDisc;
            const fraction = flow > 0 ? needed / flow : 0;
            paybackYears = i;
            paybackMonths = Math.ceil(fraction * 12);
            if (paybackMonths >= 12) { paybackYears++; paybackMonths = 0; }
            recovered = true;
            break;
        }
        cumulNonDisc += flow;
    }

    if (recovered) {
        paybackResult = { years: paybackYears, months: paybackMonths };
    }


    // 3. ROI (TRI / IRR)
    const profitableYear = operatingYears.findIndex(year => year.netResult > 0) + 1;
    const requestedYear = data.cruiseYearMode === "auto" && profitableYear > 0 ? profitableYear : data.cruiseYear || 3;
    const cruiseYear = Math.min(Math.max(Math.round(requestedYear), 1), operatingYears.length);
    const cruiseYearData = operatingYears[cruiseYear - 1];

    // IRR Calculation (standardized):
    // Series: [t=0 net position, t=1 CF, t=2 CF, ...]
    // t=0 = -totalInvestment + Y0_operating_CF
    //   → If Y0 has losses, the initial outflow is larger (IRR decreases accordingly)
    //   → If Y0 has revenue, the initial outflow is smaller (IRR increases)
    // This ensures IRR is always consistent with the VAN.
    const operatingFlowsForIRR = operatingYears.map(y => y.cashFlow + (y.taxCashAdjustment ?? 0));
    const irrFlows = [-totalInvForPayback + year0OperatingCF, ...operatingFlowsForIRR];
    const roi = calculateIRR(irrFlows);

    // 4. Break-even
    // If personnel cost is expressed as % of turnover, treat it as variable cost.
    const { variable: variableCostsCruise, fixed: fixedCostsCruise, contribution: contributionMarginCruise, breakEven: breakEvenPoint } =
        operatingCostStructure(data, cruiseYearData);
    const variableRatioCruise = cruiseYearData.turnover > 0 ? (variableCostsCruise / cruiseYearData.turnover) : 0;

    const cumulativeCFSeries = years.map((y, i) => ({
        year: data.includeYearZero ? i : i + 1,
        cumulative: y.cumulativeDiscountedCashFlow
    }));

    return {
        years,

        detailedAmortization: calculateDetailedAmortization(data.equipments || [], yearsToProject, data.existingEquipments, data.referenceYear),
        loanRepayment,
        summary: {
            van,
            payback: paybackResult,
            roi,
            breakEvenPoint,
            totalInvestment: totalInvForPayback,
            fixedCostsCruise,
            variableCostsCruise,
            contributionMarginCruise,
            cruiseYear,
            cruiseYearData
        },
        cumulativeCFSeries,
        cvpData: generateCVPData(cruiseYearData, variableRatioCruise, variableCostsCruise),
        breakEvenEvolution: years
            .map((y, index) => ({ y, index }))
            .map(({ y, index }) => {
                const bep = operatingCostStructure(data, y).breakEven;
                return { year: data.includeYearZero ? index : index + 1, turnover: y.turnover, breakEvenPoint: bep };
            })
    };
};

export function compareFiscalRegimes(data: BusinessPlanData) {
    const fiscal = data.fiscal;
    const legal = normalizeLegalStructure(data.legalStructure);
    if (!fiscal || legal !== "PP" || !fiscal.category || data.projectNature !== "creation" || data.historicalProject) return [];
    const candidates: FiscalRegime[] = fiscal.category === "bnc"
        ? ["bnc_reel", "bnc_assiette"] : ["reel", "forfaitaire", "optionnel"];
    return candidates.flatMap(regime => {
        const results = calculateOperatingResults({ ...data, fiscal: { ...fiscal, regime, optionalElection: regime === "optionnel" } });
        const first = results.years[data.includeYearZero ? 1 : 0];
        if (first.fiscal?.regime !== regime || first.fiscal.issues.includes("unknownTurnover")
            || (regime === "bnc_assiette" && first.fiscal.fiscalProfit === undefined)) return [];
        return [{ regime, first, fiscal: first.fiscal }];
    });
}

export const checkEconomicRatios = (results: OperatingResults, dismissed: string[] = []) => {
    const warnings: { id: string, message: string, type: 'warning' | 'error' }[] = [];
    const cruiseData = results.summary.cruiseYearData;
    const turnover = cruiseData.turnover;

    if (turnover > 0) {
        // 1. Net Margin Check
        const netMargin = (cruiseData.netResult / turnover) * 100;
        if (netMargin < 5 && !dismissed.includes('low_margin')) {
            warnings.push({
                id: 'low_margin',
                message: `La marge nette en année de croisière est très faible (${netMargin.toFixed(1)}%). Vérifiez vos coûts.`,
                type: 'warning'
            });
        }
        if (netMargin > 40 && !dismissed.includes('high_margin')) {
            warnings.push({
                id: 'high_margin',
                message: `La marge nette semble exceptionnellement élevée (${netMargin.toFixed(1)}%). Est-ce réaliste ?`,
                type: 'warning'
            });
        }

        // 2. Personnel Cost Check
        const personnelRatio = (cruiseData.personnelCost / turnover) * 100;
        if (personnelRatio > 60 && !dismissed.includes('high_personnel')) {
            warnings.push({
                id: 'high_personnel',
                message: `Les charges de personnel représentent ${personnelRatio.toFixed(1)}% du CA. C'est très élevé.`,
                type: 'warning'
            });
        }
    }

    // 3. Conformité au barème du Décret n° 2008-492 (taux maximum)
    if (!dismissed.includes('excess_amortization_rate')) {
        const excess = (results.detailedAmortization || []).filter((row) => {
            if (!row.categoryId || !row.rate) return false;
            const category = getAmortizationCategory(row.categoryId);
            return !!category && row.rate > category.rate + 0.005;
        });
        if (excess.length > 0) {
            warnings.push({
                id: 'excess_amortization_rate',
                message: `Taux d'amortissement supérieur au maximum du Décret n° 2008-492 pour : ${excess.map((row) => row.name).join(', ')}. La durée est plus courte que la durée minimale légale.`,
                type: 'warning'
            });
        }
    }

    return warnings;
};

const generateCVPData = (yearData: YearlyResults, variableRatioOverride?: number, variableCostsOverride?: number) => {
    const turnover = yearData.turnover;
    if (!(turnover > 0)) return [];
    const variableCosts = variableCostsOverride !== undefined ? variableCostsOverride : yearData.materialsCost;
    const fixed = yearData.totalExpenses - variableCosts + yearData.totalTaxes - yearData.corporateTax - (yearData.fiscal?.css ?? 0);
    const variableRatio = variableRatioOverride !== undefined
        ? variableRatioOverride
        : (turnover > 0 ? yearData.materialsCost / turnover : 0);

    const steps = 6;
    const data = [];
    for (let i = 0; i <= steps; i++) {
        const x = (turnover * 1.2 * i) / steps;
        data.push({
            percentage: turnover > 0 ? Math.round((x / turnover) * 100) : 0,
            revenue: x,
            fixedCosts: fixed,
            totalCosts: fixed + (x * variableRatio)
        });
    }
    return data;
};

const calculateYearlyResults = (data: BusinessPlanData, yearOffset: number, loanInterest: number, previousRegime?: FiscalRegime): YearlyResults => {
    const legalStructure = normalizeLegalStructure(data.legalStructure);
    const currentYear = yearOffset + 1;
    const growthFactorVentes = Math.pow(1 + (data.turnoverGrowthRate || 0) / 100, yearOffset);
    const growthFactorCharges = expensesGrowthFactor(data, yearOffset);

    // Initial Calculations
    let turnover = (data.products || []).reduce((sum, item) => sum + (item.priceUnit * item.quantityAnnual), 0) * growthFactorVentes;

    if (data.financialRulesVersion === "2") turnover = data.manualProjections?.[yearOffset]?.turnover ?? turnover;
    const chargeTurnoverBasis = turnover;

    // Materials: Detailed or Percentage
    // Bug fix : `&& data.rawMaterialsCostPercentage` est falsy quand la valeur est 0,
    // ce qui provoquait un fallback silencieux vers le mode détaillé même en mode pourcentage.
    let materialsCost = 0;
    if (data.rawMaterialsCostMode === 'percentage' && data.rawMaterialsCostPercentage != null) {
        materialsCost = turnover * ((data.rawMaterialsCostPercentage ?? 0) / 100);
    } else {
        materialsCost = (data.rawMaterials || []).reduce((sum, item) => sum + rawMaterialLineCost(item, growthFactorCharges), 0);
    }

    const systemYear = data.referenceYear ?? getCurrentSystemYear();
    const fiscal = data.fiscal?.version === FISCAL_VERSION ? data.fiscal : undefined;
    const manualTurnover = data.manualProjections?.[yearOffset]?.turnover;
    const knownTurnover = Number.isFinite(manualTurnover) ? manualTurnover
        : data.products?.length && Number.isFinite(turnover) ? turnover : undefined;
    const fiscalState = fiscal && resolveFiscalYear(fiscal, legalStructure, systemYear + yearOffset, systemYear, knownTurnover, previousRegime);
    const social = fiscal && fiscalState && fiscalSocial(fiscal, fiscalState, data.cnssTnsClass, data.cnssTnsSmig);
    const tnsAnnual = social?.amount ?? (
        calculateCNSS_TNS(data.cnssTnsClass, calculateSMIGForProjectionYear(systemYear, yearOffset, data.cnssTnsSmig), data.cnssTnsNbMois)
        * (12 / (data.cnssTnsNbMois || 3))
    );

    // Personnel: Detailed or Percentage
    let yearlyPersonnelCost = 0;
    let yearlyGrossSalary = 0;
    let yearlyCNSS = 0;
    let yearlyTFP = 0;
    let yearlyFOPROLOS = 0;

    if (data.personnelCostMode === 'percentage' && data.personnelCostPercentage != null) {
        yearlyPersonnelCost = turnover * ((data.personnelCostPercentage ?? 0) / 100);
        // Approx breakdown for display if needed, though simpler just to show total
        yearlyGrossSalary = yearlyPersonnelCost / (1 + (data.socialChargesRate + data.tfpRate + data.foprolosRate) / 100);
        yearlyCNSS = yearlyGrossSalary * (data.socialChargesRate / 100);
        yearlyTFP = yearlyGrossSalary * (data.tfpRate / 100);
        yearlyFOPROLOS = yearlyGrossSalary * (data.foprolosRate / 100);
    } else {
        const { cnss, tfp, foprolos, totalCost: personnelCost, totalGrossSalary } = calculatePersonnelCost(
            data.personnel || [],
            data.socialChargesRate || 0,
            data.tfpRate,
            data.foprolosRate,
            currentYear
        );
        yearlyPersonnelCost = personnelCost * growthFactorCharges;
        yearlyGrossSalary = totalGrossSalary * growthFactorCharges;
        yearlyCNSS = cnss * growthFactorCharges;
        yearlyTFP = tfp * growthFactorCharges;
        yearlyFOPROLOS = foprolos * growthFactorCharges;
    }

    // Contrainte metier: Auto-entrepreneur ne peut pas avoir de personnel salarie
    // sur les 7 premieres annees (hors proprietaire/TNS).
    if (fiscalState ? fiscalState.regime === "auto" : legalStructure === "AUTO_ENTREPRENEUR" && currentYear <= 7) {
        yearlyPersonnelCost = 0;
        yearlyGrossSalary = 0;
        yearlyCNSS = 0;
        yearlyTFP = 0;
        yearlyFOPROLOS = 0;
    }

    // Ajout CNSS TNS uniquement pour PP et Auto-entrepreneur
    if (fiscal ? social?.amount : legalStructure === "PP" || legalStructure === "AUTO_ENTREPRENEUR") {
        yearlyCNSS += tnsAnnual;
        yearlyPersonnelCost += tnsAnnual;
    }

    let servicesExterieursTotal = (
        (data.externalCharges?.rent || 0) +
        (data.externalCharges?.utilities || 0) +
        (data.externalCharges?.maintenance || 0) +
        (data.externalCharges?.insurance || 0) +
        (data.externalCharges?.fuel || 0)
    ) * growthFactorCharges;

    let autresServicesExterieursTotal = (
        (data.externalCharges?.telecom || 0) +
        (data.externalCharges?.advertising || 0) +
        (data.externalCharges?.bankFees || 0) +
        (data.externalCharges?.other || 0)
    ) * growthFactorCharges;

    let amortization = calculateAmortization(data.equipments || [], yearOffset, data.existingEquipments, data.referenceYear);
    let financialCharges = loanInterest;

    // --- APPLY MANUAL OVERRIDES (Pre-Tax) ---
    // The user can override calculated values. We check for these overrides here.
    if (data.manualProjections && data.manualProjections[yearOffset]) {
        const overrides = data.manualProjections[yearOffset];
        if (overrides.turnover !== undefined) turnover = overrides.turnover;
        if (overrides.materialsCost !== undefined) materialsCost = overrides.materialsCost;
        if (overrides.personnelCost !== undefined) yearlyPersonnelCost = overrides.personnelCost;
        if (overrides.servicesExterieursTotal !== undefined) servicesExterieursTotal = overrides.servicesExterieursTotal;
        if (overrides.autresServicesExterieursTotal !== undefined) autresServicesExterieursTotal = overrides.autresServicesExterieursTotal;
        if (overrides.amortization !== undefined) amortization = overrides.amortization;
        if (overrides.financialCharges !== undefined) financialCharges = overrides.financialCharges;
    }

    const tclIncluded = fiscalState && ["auto", "forfaitaire", "optionnel"].some(regime => regime === fiscalState.regime);
    const tcl = tclIncluded ? 0 : turnover * (data.tclRate / 100);
    const extras = data.studyModel === "bts_simplified" && yearOffset === 0 ? data.simplified?.annual : undefined;
    const otherIncome = extras?.otherIncome ?? 0;
    const additionalSupplies = (extras?.maintenanceSupplies ?? 0) + (extras?.officeSupplies ?? 0) + (extras?.smallTools ?? 0);
    const itemizedTaxes = tcl + (data.stampsAndRegistration || 0) + (extras?.businessTax ?? 0) + (extras?.vehicleTax ?? 0);
    const externalChargesTotal = servicesExterieursTotal + autresServicesExterieursTotal;

    const totalExpenses = materialsCost + yearlyPersonnelCost + externalChargesTotal + amortization + financialCharges + additionalSupplies;
    const preTaxIncome = turnover + otherIncome - totalExpenses;

    const fiscalResult = fiscal && fiscalState && social
        ? calculateFiscalYear(fiscal, fiscalState, knownTurnover, preTaxIncome, social, data.taxRate)
        : undefined;
    const corporateTax = fiscalResult?.tax ?? calculateLegacyTax(data, legalStructure, currentYear, turnover, preTaxIncome);
    const totalTaxes = corporateTax + (fiscalResult?.css ?? 0) + itemizedTaxes + (data.fixedTaxes || 0);
    const netResult = preTaxIncome - totalTaxes;

    const cashFlow = netResult + amortization;
    const discountedCashFlow = cashFlow / Math.pow(1 + (data.discountRate ?? 12) / 100, yearOffset + 1);

    return {
        turnover,
        ...(fiscalResult ? { fiscal: fiscalResult } : {}),
        chargeTurnoverBasis,
        ...(extras?.otherIncome !== undefined ? { otherIncome } : {}),
        materialsCost,
        personnelCost: yearlyPersonnelCost,
        totalGrossSalary: yearlyGrossSalary,
        cnss: yearlyCNSS,
        tfp: yearlyTFP,
        foprolos: yearlyFOPROLOS,
        tcl,
        servicesExterieursTotal,
        autresServicesExterieursTotal,
        externalChargesTotal,
        amortization,
        financialCharges,
        totalExpenses,
        preTaxIncome,
        corporateTax,
        totalTaxes,
        netResult,
        cashFlow,
        discountedCashFlow,
        variationBFR: 0,
        initialInvestment: 0,
        netCashFlow: cashFlow,
        discountCoefficient: 1,
        cumulativeDiscountedCashFlow: discountedCashFlow
    };
};

function calculateLegacyTax(data: BusinessPlanData, legalStructure: string, currentYear: number, turnover: number, preTaxIncome: number) {
    if (legalStructure === "AUTO_ENTREPRENEUR") {
        if (currentYear === 1) return 0;
        if (currentYear <= 7) return 200;
        return Math.max(progressiveIRPP(preTaxIncome), 300);
    }
    if (data.taxRegime === "forfaitaire") return FISCAL_LIMITS.flatBase
        + Math.max(0, turnover - FISCAL_LIMITS.flatFirstBand) * FISCAL_LIMITS.flatRate;
    if (legalStructure === "PP") return Math.max(progressiveIRPP(preTaxIncome), 300);
    const grossTax = preTaxIncome > 0 ? preTaxIncome * (data.taxRate / 100) : 0;
    return Math.max(grossTax, ["SUARL", "SARL", "SA"].includes(legalStructure) ? 500 : 0);
}

function calculateIRR(cashFlows: number[], guess: number = 0.1): number {
    const maxIterations = 1000;
    const precision = 0.00001;

    const npvAtRate = (rate: number) => {
        let npv = 0;
        for (let t = 0; t < cashFlows.length; t++) {
            npv += cashFlows[t] / Math.pow(1 + rate, t);
        }
        return npv;
    };

    // IRR is only meaningful if cash-flows change sign at least once.
    const hasPositive = cashFlows.some(v => v > 0);
    const hasNegative = cashFlows.some(v => v < 0);
    if (!hasPositive || !hasNegative) return NaN;

    // 1) Fast Newton-Raphson attempt
    let rate = guess;
    for (let i = 0; i < maxIterations; i++) {
        let npv = 0;
        let dNpv = 0;

        for (let t = 0; t < cashFlows.length; t++) {
            const val = cashFlows[t];
            npv += val / Math.pow(1 + rate, t);
            dNpv += val * (-t * Math.pow(1 + rate, -t - 1));
        }

        if (Math.abs(npv) < precision) return rate * 100;

        if (dNpv === 0) break;

        const newRate = rate - npv / dNpv;
        if (isNaN(newRate) || !isFinite(newRate) || newRate <= -0.999999) break;
        rate = newRate;
    }

    // 2) Robust fallback: bracket + bisection
    let left = -0.95;
    let right = 10; // 1000%
    let fLeft = npvAtRate(left);
    let fRight = npvAtRate(right);

    // Expand upper bound until sign change or hard limit
    let expansions = 0;
    while (fLeft * fRight > 0 && expansions < 20) {
        right *= 2;
        fRight = npvAtRate(right);
        expansions++;
    }

    if (fLeft * fRight > 0) return NaN;

    for (let i = 0; i < maxIterations; i++) {
        const mid = (left + right) / 2;
        const fMid = npvAtRate(mid);

        if (Math.abs(fMid) < precision) {
            return mid * 100;
        }

        if (fLeft * fMid < 0) {
            right = mid;
            fRight = fMid;
        } else {
            left = mid;
            fLeft = fMid;
        }
    }

    return ((left + right) / 2) * 100;
}
