import { fiscalIssueLabels, fiscalLabels, fiscalRegimeLabels, fiscalText } from "@/i18n/fiscalMessages";
import { fiscalIncomplete } from "./tunisianFiscal";
import { bankingTerm, bankingTranslator } from "@/i18n/bankingMessages";
import { projectLanguage } from "@/i18n/language";
import type { BusinessPlanData, OperatingResults } from "@/types/businessPlan";
import { calculateOperatingResults, calculateFinancialPlan, equipmentInputsComplete, loanInputsComplete, operatingCostStructure } from "./financialCalculations";
import { generateAnalysis } from "./businessAnalysis";

export const DEBT_COVERAGE_THRESHOLD = 1.2;

export function summarizeDebtCoverage(data: BusinessPlanData, results: OperatingResults) {
    const operatingYears = results.years.slice(data.includeYearZero ? 1 : 0);
    const hasLoan = (data.bankLoan || data.loanAmount) > 0;
    const scheduleComplete = loanInputsComplete(data) && (!hasLoan || results.loanRepayment.some(row => row.total >= 0.0005));
    const debtYears = scheduleComplete ? results.loanRepayment.flatMap((row, index) => {
        const year = operatingYears[index];
        if (!year || row.total < 0.0005) return [];
        const available = year.cashFlow + (year.taxCashAdjustment ?? 0) + row.interest;
        const coverage = available / row.total;
        return Number.isFinite(coverage) ? [{ year: index + 1, service: row.total, available, coverage }] : [];
    }) : [];
    const minimum = debtYears.reduce<(typeof debtYears)[number] | undefined>((lowest, period) =>
        !lowest || period.coverage < lowest.coverage ? period : lowest, undefined);
    const lastRepayment = results.loanRepayment[results.loanRepayment.length - 1];
    const coverageIncomplete = hasLoan && (!minimum || (lastRepayment?.remainingBalance ?? 0) >= 0.0005);
    return { hasLoan, scheduleComplete, debtYears, minimum, coverageIncomplete };
}

export function generateBankingAnalysis(data: BusinessPlanData, language = projectLanguage(data.documentLanguage)) {
    const t = bankingTranslator(language);
    const term = (value: string) => bankingTerm(value, language);
    if (!equipmentInputsComplete(data.equipments || [])) {
        return [
            t("checkInvestment"),
            t("completeInvestment"),
            "",
            t("pendingDecision"),
        ].join("\n");
    }

    const fmtCurrency = (n?: number) =>
        n !== undefined && Number.isFinite(n)
            ? new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND" }).format(n)
                .replace(/(?:TND|DT)$/u, currency => language === "ar" ? "د.ت" : currency)
            : t("na");
    const fiscalCurrency = (value: number) => {
        const currency = fmtCurrency(value);
        // Le moteur PDF bidirectionnel doit lire les chiffres du montant comme un seul groupe.
        return language === "ar" ? currency.replace(/(?<=\d)[ \u00a0\u202f](?=\d)/gu, "") : currency;
    };

    const pct = (n?: number) => (n !== undefined && Number.isFinite(n) ? `${n.toFixed(1)}%` : t("na"));

    const results = calculateOperatingResults(data);
    const fp = calculateFinancialPlan(data);
    const s = results.summary;
    const firstOperatingIndex = data.includeYearZero ? 1 : 0;
    const operatingYears = results.years.slice(firstOperatingIndex);
    const y1 = operatingYears[0];
    const yN = operatingYears[operatingYears.length - 1];

    const totalInvestment = fp.uses;
    const van = s.van;
    const tri = s.roi;
    const discountRate = data.discountRate ?? 12;

    const planFinEquilibre = Math.abs(fp.gap) < 0.001;

    // Point mort / Seuil de rentabilité doit être analysé PAR ANNÉE (tendance),
    // pas via le seul point mort d'année de croisière.
    const costStructures = operatingYears.map(year => operatingCostStructure(data, year));
    const breakEvenRatios = costStructures.map(({ breakEven }, index) => breakEven == null ? null : breakEven / operatingYears[index].turnover * 100);
    const finiteRatios = breakEvenRatios.filter(value => value != null && Number.isFinite(value));
    const breakEvenRatioY1 = breakEvenRatios[0] ?? Infinity;
    const breakEvenRatioMax = finiteRatios.length === operatingYears.length && finiteRatios.length ? Math.max(...finiteRatios) : Infinity;
    const breakEvenRatioMin = finiteRatios.length ? Math.min(...finiteRatios) : Infinity;
    const breakEvenSummary = [breakEvenRatioY1, breakEvenRatioMax, breakEvenRatioMin].map(value => Number.isFinite(value) ? pct(value) : t("notCalculable")).join(" / ");
    const breakEvenConcern = breakEvenRatios.some(value => value == null)
        ? t("thresholdIncomplete")
        : breakEvenRatioMax <= 75 ? t("sufficientSafetyMargin")
            : t("yearsAboveThreshold", breakEvenRatios.flatMap((value, index) => value > 75 ? [t("yearPrefix") + (index + 1)] : []).join(", "));

    const avgNetMargin = operatingYears.length
        ? (operatingYears.reduce((acc, y) => acc + (y.turnover > 0 ? (y.netResult / y.turnover) * 100 : 0), 0) / operatingYears.length)
        : 0;

    const { hasLoan, scheduleComplete, debtYears, minimum, coverageIncomplete } = summarizeDebtCoverage(data, results);
    const debtCoverage = minimum?.coverage ?? null;
    const cruiseCoverage = debtYears.find(period => period.year === s.cruiseYear);
    const pendingAssessment = !scheduleComplete || coverageIncomplete || !y1?.turnover || totalInvestment <= 0
        || !Number.isFinite(van) || operatingYears.some(year => fiscalIncomplete(year.fiscal))
        || data.importedNumberReview?.some(issue => !issue.reviewed);
    const debtStatus = !scheduleComplete ? t("invalidSchedule")
        : !hasLoan ? t("noLoan")
        : coverageIncomplete ? t("partialSchedule")
        : cruiseCoverage ? t("cruiseYear", s.cruiseYear, cruiseCoverage.coverage.toFixed(3))
        : t("loanRepaidBeforeCruise", s.cruiseYear);

    const apportRatio = totalInvestment > 0 ? ((data.personalContribution || 0) / totalInvestment) * 100 : 0;

    const dataErrors: string[] = [];
    const dataWarnings: string[] = [];
    const fiscalIssues = [...new Set(operatingYears.flatMap(year => year.fiscal?.issues ?? []))];
    dataWarnings.push(...fiscalIssues.map(issue => fiscalText(language, fiscalIssueLabels[issue])));

    const structuredAnalysis = generateAnalysis(data);

    if (!data.projectTitle) dataWarnings.push(t("projectTitleMissing"));
    if (!planFinEquilibre) dataErrors.push(t("fundingGapError", fmtCurrency(fp.gap)));
    if (!operatingYears.length) dataErrors.push(t("noOperatingYear"));

    if (!y1?.turnover || totalInvestment <= 0) dataErrors.push(t("missingHypotheses"));
    if (!scheduleComplete) dataWarnings.push(t("verifyNpvIrr"));
    if (scheduleComplete && tri <= discountRate) dataErrors.push(t("irrBelowDiscount", pct(tri), discountRate));
    if (scheduleComplete && van < 0) dataErrors.push(t("negativeNpv", fmtCurrency(van)));
    if (scheduleComplete && totalInvestment > 0 && van > totalInvestment * 5) dataWarnings.push(t("overvaluedNpv", fmtCurrency(van), fmtCurrency(totalInvestment)));
    if (Number.isFinite(breakEvenRatioY1) && breakEvenRatioY1 > 75) {
        // Ce n'est pas forcément un rejet si l'amélioration est rapide; on signale l'alerte de tension An1.
        dataWarnings.push(t("highThreshold", breakEvenRatioY1.toFixed(1)));
    }

    if (!data.hasGuarantees) dataWarnings.push(t("noGuarantees"));

    const overvaluation = totalInvestment > 0 && van > totalInvestment * 5;
    const tooHighTRI = tri > 200; // heuristique incohérence
    const strategy = overvaluation || tooHighTRI ? "RÉDUIRE_HYPOTHÈSES" : "RENFORCER_HYPOTHÈSES";

    // --- Modèle économique: structure coûts & sensibilité CA (sur toute la période) ---
    const meanCostRatio = (key: "fixed" | "variable") => {
        const ratios = costStructures.flatMap((costs, index) => operatingYears[index].turnover > 0
            ? [costs[key] / operatingYears[index].turnover * 100] : []);
        return ratios.length ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length : NaN;
    };
    const avgFixedRatio = meanCostRatio("fixed");
    const avgVariableRatio = meanCostRatio("variable");

    const modelRigidity =
        !Number.isFinite(avgFixedRatio) ? t("notCalculable") :
        avgFixedRatio >= 40 && avgVariableRatio <= 20 ? "rigide" :
        avgFixedRatio >= 30 ? "plutôt rigide" :
        avgVariableRatio >= 50 ? "variable-dominant" :
        "mixte";

    // --- Attributs stratégiques ---
    // (secteur/modèle/attributs) proviennent désormais UNIQUEMENT des champs structurés (déterministes).

    // --- Qualification du risque (graduée) ---
    const riskSignals: Array<{ label: string; level: "✅ Faible risque" | "⚠️ Risque modéré" | "❌ Risque élevé"; why: string }> = [];
    // Seuil de rentabilité (tendance)
    if (breakEvenRatioMax <= 75) {
        riskSignals.push({ label: t("riskThreshold"), level: "✅ Faible risque", why: t("safeThreshold") });
    } else {
        riskSignals.push({ label: t("riskThreshold"), level: finiteRatios.some(value => value <= 75) ? "⚠️ Risque modéré" : "❌ Risque élevé", why: breakEvenConcern });
    }
    // Marge nette
    if (avgNetMargin >= 20) riskSignals.push({ label: t("riskNetMargin"), level: "✅ Faible risque", why: t("avgMargin", avgNetMargin.toFixed(1)) });
    else if (avgNetMargin >= 10) riskSignals.push({ label: t("riskNetMargin"), level: "⚠️ Risque modéré", why: t("avgMarginCaution", avgNetMargin.toFixed(1)) });
    else riskSignals.push({ label: t("riskNetMargin"), level: "❌ Risque élevé", why: t("avgMarginInsufficient", avgNetMargin.toFixed(1)) });
    // Couverture dette
    if (debtCoverage !== null && debtCoverage >= 1.5) riskSignals.push({ label: t("riskDebt"), level: "✅ Faible risque", why: t("minCoverage", minimum.year, debtCoverage.toFixed(3)) });
    else if (debtCoverage !== null && debtCoverage >= DEBT_COVERAGE_THRESHOLD) riskSignals.push({ label: t("riskDebt"), level: "⚠️ Risque modéré", why: t("minCoverage", minimum.year, debtCoverage.toFixed(3)) });
    else if (minimum) riskSignals.push({ label: t("riskDebt"), level: "❌ Risque élevé", why: t("minCoverageLow", minimum.year, minimum.coverage.toFixed(3)) });
    // Structure des coûts — évaluation contextualisée par secteur
    // Pour les secteurs Services, Digital, Startup, Freelance : un ratio de charges fixes élevé
    // est STRUCTURELLEMENT NORMAL (personnel qualifié + SaaS + loyer). Ce n'est pas un risque élevé.
    // Le ❌ Risque élevé est réservé aux secteurs à fort CAPEX (Industrie, Commerce) où la rigidité
    // représente un vrai risque opérationnel en cas de baisse de volume.
    const isLowCapexSector = structuredAnalysis
        ? ["Services", "Freelance", "Startup"].includes(structuredAnalysis.sector) || structuredAnalysis.attributes.digital
        : false;

    if (modelRigidity === "rigide") {
        if (isLowCapexSector) {
            // Rigidité normale pour ce type d'activité → risque modéré seulement
            riskSignals.push({
                label: t("riskCostStructure"),
                level: "⚠️ Risque modéré",
                why: t("highFixedDigital", avgFixedRatio.toFixed(1))
            });
        } else {
            riskSignals.push({
                label: t("riskCostStructure"),
                level: "❌ Risque élevé",
                why: t("highFixedCapex", avgFixedRatio.toFixed(1), avgVariableRatio.toFixed(1))
            });
        }
    } else if (modelRigidity === "plutôt rigide") {
        riskSignals.push({ label: t("riskCostStructure"), level: "⚠️ Risque modéré", why: t("fixedCostsCaution", avgFixedRatio.toFixed(1)) });
    } else if (Number.isFinite(avgFixedRatio)) {
        riskSignals.push({ label: t("riskCostStructure"), level: "✅ Faible risque", why: t("costsFlexibility", term(modelRigidity), pct(avgFixedRatio), pct(avgVariableRatio)) });
    }

    const instructions: string[] = [];
    if (strategy === "RÉDUIRE_HYPOTHÈSES") {
        instructions.push(t("lowerSales"));
        instructions.push(t("lowerMargin"));
    } else {
        if ((data.personalContribution || 0) > 0 && apportRatio < 30 && totalInvestment > 0) {
            const gapApport = totalInvestment * 0.3 - (data.personalContribution || 0);
            if (gapApport > 0) {
                instructions.push(t("contributionOption", fmtCurrency(gapApport)));
            }
        }
        if (tri <= discountRate) {
            instructions.push(t("increaseSales"));
        }
    }

    const ratioLine = (name: string, valeur: string, seuil: string, verdict: "✅ Bon" | "ℹ️ Neutre" | "⚠️ Limite" | "❌ Insuffisant", interpretation: string, instruction: string) => [
        t("ratioHeading", name),
        t("ratioDetails", valeur, seuil, term(verdict)),
        t("ratioInterpretation", interpretation),
        t("ratioInstruction", instruction)
    ].join("\n");

    const ratios: string[] = [];
    ratios.push(ratioLine(
        t("turnoverTrajectory"),
        `${fmtCurrency(y1?.turnover)} → ${fmtCurrency(yN?.turnover)}`,
        t("coherentTrajectory"),
        (y1?.turnover || 0) > 0 ? "✅ Bon" : "❌ Insuffisant",
        t("turnoverOverPeriod"),
        (y1?.turnover || 0) > 0 ? t("noAction") : t("enterProducts")
    ));
    ratios.push(ratioLine(
        t("npv"),
        scheduleComplete ? fmtCurrency(van) : t("scheduleReview"),
        t("positiveNpv"),
        !scheduleComplete || !Number.isFinite(van) ? "ℹ️ Neutre" : van > 0 && !(totalInvestment > 0 && van > totalInvestment * 5) ? "✅ Bon" : "❌ Insuffisant",
        !scheduleComplete ? t("discountedSchedule") : t("createdValue"),
        scheduleComplete ? t("checkMarginAndSales") : t("completeLoan")
    ));
    ratios.push(ratioLine(
        t("irr"),
        !scheduleComplete ? t("scheduleReview") : Number.isFinite(tri) ? pct(tri) : t("irrUnavailable"),
        t("irrThreshold", discountRate),
        !scheduleComplete || !Number.isFinite(tri) ? "ℹ️ Neutre" : tri > discountRate ? (tri > 200 ? "⚠️ Limite" : "✅ Bon") : "❌ Insuffisant",
        t("compareDiscountRate", discountRate),
        Number.isFinite(tri) && scheduleComplete && tri > 200 ? t("checkAssumptions") : t("checkFlows")
    ));
    ratios.push(ratioLine(
        t("capitalPayback"),
        !scheduleComplete ? t("scheduleReview") : s.payback ? t("paybackDuration", s.payback.years, s.payback.months) : t("noPayback"),
        t("paybackCriterion"),
        !scheduleComplete ? "ℹ️ Neutre" : s.payback ? "✅ Bon" : "❌ Insuffisant",
        t("paybackMeaning"),
        !scheduleComplete ? t("completeLoan") : s.payback ? t("noAction") : t("checkInvestmentFlows")
    ));
    ratios.push(ratioLine(
        t("avgNetMargin"),
        pct(avgNetMargin),
        "> 15%",
        avgNetMargin >= 15 ? "✅ Bon" : "⚠️ Limite",
        t("sustainability"),
        avgNetMargin >= 15 ? t("noAction") : t("cutCosts")
    ));
    ratios.push(ratioLine(
        t("thresholdRatio"),
        breakEvenSummary,
        t("thresholdTarget"),
        (breakEvenRatioMax <= 75)
            ? "✅ Bon"
            : (finiteRatios.some(value => value <= 75) ? "⚠️ Limite" : "❌ Insuffisant"),
        t("salesVulnerability"),
        breakEvenConcern
    ));
    ratios.push(ratioLine(
        t("debtCoverRatio"),
        minimum ? t("debtAtYear", minimum.coverage.toFixed(3), minimum.year) : t("debtNotApplicable"),
        "> 1.2",
        debtCoverage === null ? "ℹ️ Neutre" : (debtCoverage >= DEBT_COVERAGE_THRESHOLD ? "✅ Bon" : "❌ Insuffisant"),
        debtStatus,
        minimum && minimum.coverage < DEBT_COVERAGE_THRESHOLD ? t("secureCoverage") : t("verifyScheduleFlows")
    ));
    ratios.push(ratioLine(
        t("contributionRatio"),
        `${apportRatio.toFixed(1)}%`,
        t("contributionThreshold"),
        (data.personalContribution || 0) <= 0 ? "ℹ️ Neutre" : (apportRatio >= 30 ? "✅ Bon" : "⚠️ Limite"),
        (data.personalContribution || 0) <= 0
            ? t("noContributionDeclared")
            : t("contributionMeaning"),
        (data.personalContribution || 0) <= 0
            ? t("noContributionFix")
            : (apportRatio >= 30 ? t("noAction") : t("contributionImprove"))
    ));
    ratios.push(ratioLine(
        t("fundingPlan"),
        planFinEquilibre ? t("balanced") : t("unbalanced", fmtCurrency(fp.gap)),
        t("balanceRequirement"),
        planFinEquilibre ? "✅ Bon" : "❌ Insuffisant",
        t("fundingMeaning"),
        planFinEquilibre ? t("noAction") : t("balanceFix")
    ));

    const hardReject = dataErrors.length > 0;
    const highRiskCount = riskSignals.filter(sg => sg.level === "❌ Risque élevé").length;
    const moderateRiskCount = riskSignals.filter(sg => sg.level === "⚠️ Risque modéré").length;
    const highRisk = highRiskCount > 0;
    const shouldCondition = highRisk || moderateRiskCount >= 3;
    const decision = pendingAssessment ? "En attente de données" : hardReject ? "REFUSER" : shouldCondition ? "CONDITIONNER" : "ACCEPTER";
    const score =
        hardReject ? 4 :
        highRiskCount >= 2 ? 5.5 :
        highRisk ? 6.5 :
        moderateRiskCount >= 3 ? 7 :
        moderateRiskCount >= 1 ? 7.5 :
        8.5;

    const recommendations: string[] = [];
    // recommandations chiffrées priorisées, cohérentes avec stratégie & risques
    if (!pendingAssessment) recommendations.push(...instructions);
    if (!pendingAssessment && minimum && minimum.coverage < DEBT_COVERAGE_THRESHOLD) {
        const gap = DEBT_COVERAGE_THRESHOLD * minimum.service - minimum.available;
        recommendations.push(t("debtFlowRaise", minimum.year, fmtCurrency(gap)));
    }
    if (!planFinEquilibre) {
        recommendations.push(t("balanceAdjustment", fmtCurrency(fp.gap)));
    }
    if (!pendingAssessment && Number.isFinite(breakEvenRatioY1) && breakEvenRatioY1 > 75) {
        const { fixed, contribution } = costStructures[0];
        const reduction = fixed - 0.75 * contribution;
        recommendations.push(t("fixedDecrease", fmtCurrency(reduction)));
    }

    const scoreText = pendingAssessment ? t("pending") : `${score}/10`;

    return [
        t("checkSection"),
        t("bankDecisionNote"),
        ...operatingYears.map((year, index) => {
            const repayment = results.loanRepayment[index];
            return t("yearOverview", index + 1, fmtCurrency(year.turnover), fmtCurrency(year.netResult), fmtCurrency(repayment?.total ?? 0));
        }),
        ...operatingYears.flatMap(({ fiscal }) => fiscal?.regime ? [[
            fiscal.year, fiscalText(language, fiscalRegimeLabels[fiscal.regime]),
            fiscalText(language, fiscalLabels.tax) + " " + fiscalCurrency(fiscal.tax),
            fiscalText(language, fiscalLabels.css) + " " + fiscalCurrency(fiscal.css),
            fiscalText(language, fiscalLabels.social) + " " + fiscalCurrency(fiscal.social.amount),
        ].join(" · ")] : []),
        t("debtOverview", debtStatus),
        ...debtYears.map(period => t("coverageOverview", period.year, period.coverage.toFixed(3), period.coverage < DEBT_COVERAGE_THRESHOLD ? t("insufficientSuffix") : "")),
        ...(dataErrors.length ? dataErrors.map(e => `- ${e}`) : [t("consistent")]),
        ...(dataWarnings.length ? ["", ...dataWarnings.map(w => `- ${w}`)] : []),
        "",
        t("overviewSection"),
        t("horizon", operatingYears.length),
        t("sectorOverview", structuredAnalysis ? term(structuredAnalysis.sector) : t("missing")),
        t("summaryOverview"),
        t("decisionOverview", term(decision)),
        "",
        t("ratiosSection"),
        ratios.join("\n\n"),
        "",
        t("modelSection"),
        t("sectorHeading"),
        `- ${structuredAnalysis ? term(structuredAnalysis.sector) : t("missing")}`,
        t("modelHeading"),
        `- ${structuredAnalysis ? t("profile", term(structuredAnalysis.profile.activity_type), term(structuredAnalysis.profile.revenue_model), term(structuredAnalysis.profile.sales_channel), structuredAnalysis.profile.customer_type.map(term).join(", ")) : t("profileMissing")}`,
        t("attributesHeading"),
        ...(structuredAnalysis ? [
            t("digital", structuredAnalysis.attributes.digital ? t("yes") : t("no")),
            t("scalability", term(structuredAnalysis.attributes.scalable)),
            t("recurring", structuredAnalysis.attributes.recurring_revenue ? t("yes") : t("no")),
            t("capex", term(structuredAnalysis.attributes.capex)),
            t("complexity", term(structuredAnalysis.attributes.operational_complexity)),
        ] : [t("noProfile")]),
        t("costsHeading"),
        t("avgFixed", pct(avgFixedRatio)),
        t("avgVariable", pct(avgVariableRatio)),
        t("rigidity", term(modelRigidity)),
        t("salesSensitivity", avgFixedRatio >= 35 ? t("highFeminine") : t("moderateFeminine")),
        t("keyCosts", structuredAnalysis ? structuredAnalysis.costs.map(term).join(", ") : t("notCalculable")),
        t("revenueHeading"),
        t("revenueLogic", structuredAnalysis ? term(structuredAnalysis.revenue_logic) : t("notCalculable")),
        t("salesTrajectory", fmtCurrency(y1?.turnover), fmtCurrency(yN?.turnover)),
        t("riskHeading"),
        t("sectorRisks", structuredAnalysis ? structuredAnalysis.risks.map(term).join(", ") : t("notCalculable")),
        t("financialRisk", riskSignals.some(r => r.level === "❌ Risque élevé") ? t("high") : riskSignals.some(r => r.level === "⚠️ Risque modéré") ? t("moderate") : t("low")),
        t("scalabilityHeading"),
        `- ${structuredAnalysis ? term(structuredAnalysis.scalability) : t("notCalculable")}`,
        t("weaknessesHeading"),
        ...(structuredAnalysis?.warnings?.length ? structuredAnalysis.warnings.map(w => `- ${term(w)}`) : []),
        ...riskSignals
            .filter(sg => sg.level !== "✅ Faible risque")
            .map(sg => `- ${term(sg.level)} — ${sg.label} : ${sg.why}`),
        ...(riskSignals.every(sg => sg.level === "✅ Faible risque") ? [t("noBigWeakness")] : []),
        t("recommendationsHeading"),
        ...(recommendations.length ? recommendations.slice(0, 5).map((recommendation, idx) => t("recommendationNumber", idx + 1, recommendation)) : [t("noRecommendation")]),
        "",
        t("thresholdSection"),
        t("thresholdOverview", breakEvenSummary),
        t("interpretation", breakEvenConcern),
        "",
        t("recommendationsSection"),
        ...(recommendations.length ? recommendations.slice(0, 5).map((recommendation, idx) => t("actionNumber", idx + 1, recommendation)) : [t("noActions")]),
        "",
        t("decisionSection"),
        t("riskRating"),
        ...riskSignals.map(sg => `- ${term(sg.level)} — ${sg.label} : ${sg.why}`),
        t("bankability", scoreText),
        t("reasonedDecision", term(decision), pendingAssessment ? "" : hardReject ? t("reasonBlocking") : shouldCondition ? t("reasonConditions") : t("reasonControlled")),
        t("possibleConditions", pendingAssessment ? t("dataAndSchedule") : decision === "CONDITIONNER" ? t("reviewControls") : hardReject ? t("reviewBlocking") : t("noConditions"))
    ].join("\n");
}
