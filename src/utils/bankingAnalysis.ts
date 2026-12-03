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
        const available = year.cashFlow + row.interest;
        const coverage = available / row.total;
        return Number.isFinite(coverage) ? [{ year: index + 1, service: row.total, available, coverage }] : [];
    }) : [];
    const minimum = debtYears.reduce<(typeof debtYears)[number] | undefined>((lowest, period) =>
        !lowest || period.coverage < lowest.coverage ? period : lowest, undefined);
    const lastRepayment = results.loanRepayment[results.loanRepayment.length - 1];
    const coverageIncomplete = hasLoan && (!minimum || (lastRepayment?.remainingBalance ?? 0) >= 0.0005);
    return { hasLoan, scheduleComplete, debtYears, minimum, coverageIncomplete };
}

export function generateBankingAnalysis(data: BusinessPlanData) {
    if (!equipmentInputsComplete(data.equipments || [])) {
        return [
            "## Vérification des investissements",
            "Complétez le prix, la quantité et le taux de TVA des investissements signalés dans le formulaire.",
            "",
            "- Décision : En attente de données",
        ].join("\n");
    }

    const fmtCurrency = (n?: number) =>
        n !== undefined && Number.isFinite(n)
            ? new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND" }).format(n)
            : "N/A";

    const pct = (n?: number) => (n !== undefined && Number.isFinite(n) ? `${n.toFixed(1)}%` : "N/A");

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
    const breakEvenSummary = [breakEvenRatioY1, breakEvenRatioMax, breakEvenRatioMin].map(value => Number.isFinite(value) ? pct(value) : "Non calculable").join(" / ");
    const breakEvenConcern = breakEvenRatios.some(value => value == null)
        ? "Seuil inatteignable selon les hypothèses ou chiffre d’affaires insuffisamment renseigné sur une partie de la période."
        : breakEvenRatioMax <= 75 ? "Marge de sécurité acceptable sur toute la période."
            : `Années au-dessus de 75 % : ${breakEvenRatios.flatMap((value, index) => value > 75 ? ["An " + (index + 1)] : []).join(", ")}.`;

    const netMarginCruise = s.cruiseYearData.turnover > 0 ? (s.cruiseYearData.netResult / s.cruiseYearData.turnover) * 100 : 0;
    const avgNetMargin = operatingYears.length
        ? (operatingYears.reduce((acc, y) => acc + (y.turnover > 0 ? (y.netResult / y.turnover) * 100 : 0), 0) / operatingYears.length)
        : 0;

    const { hasLoan, scheduleComplete, debtYears, minimum, coverageIncomplete } = summarizeDebtCoverage(data, results);
    const debtCoverage = minimum?.coverage ?? null;
    const cruiseCoverage = debtYears.find(period => period.year === s.cruiseYear);
    const pendingAssessment = !scheduleComplete || coverageIncomplete || !y1?.turnover || totalInvestment <= 0
        || !Number.isFinite(van) || data.importedNumberReview?.some(issue => !issue.reviewed);
    const debtStatus = !scheduleComplete ? "Échéancier invalide ou incomplet. Vérifiez le montant, la durée et le taux."
        : !hasLoan ? "Aucun crédit déclaré."
        : coverageIncomplete ? "Échéancier partiellement couvert par l’horizon des projections."
        : cruiseCoverage ? `Croisière An ${s.cruiseYear} : ${cruiseCoverage.coverage.toFixed(3)}.`
        : `Crédit remboursé avant la croisière (An ${s.cruiseYear}).`;

    const apportRatio = totalInvestment > 0 ? ((data.personalContribution || 0) / totalInvestment) * 100 : 0;

    const dataErrors: string[] = [];
    const dataWarnings: string[] = [];

    const structuredAnalysis = generateAnalysis(data);

    if (!data.projectTitle) dataWarnings.push("ATTENTION : Titre du projet non renseigné.");
    if (!planFinEquilibre) dataErrors.push(`ERREUR : Plan de financement déséquilibré (écart = ${fmtCurrency(fp.gap)}) — rejet.`);
    if (!operatingYears.length) dataErrors.push("ERREUR : Aucune année d'exploitation calculable.");

    if (!y1?.turnover || totalInvestment <= 0) dataErrors.push("ERREUR : Hypothèses de vente en année 1 ou besoins du projet à renseigner.");
    if (!scheduleComplete) dataWarnings.push("VAN et TRI à confirmer après correction de l’échéancier.");
    if (scheduleComplete && tri <= discountRate) dataErrors.push(`ERREUR CRITIQUE : TRI (${pct(tri)}) ≤ taux d'actualisation (${discountRate}%).`);
    if (scheduleComplete && van < 0) dataErrors.push(`ERREUR : VAN négative (${fmtCurrency(van)}).`);
    if (scheduleComplete && totalInvestment > 0 && van > totalInvestment * 5) dataWarnings.push(`ATTENTION : VAN (${fmtCurrency(van)}) > 5× le capital investi (${fmtCurrency(totalInvestment)}). Vérifiez les hypothèses de vente et de marge.`);
    if (Number.isFinite(breakEvenRatioY1) && breakEvenRatioY1 > 75) {
        // Ce n'est pas forcément un rejet si l'amélioration est rapide; on signale l'alerte de tension An1.
        dataWarnings.push(`ATTENTION : Seuil de rentabilité élevé en An1 (${breakEvenRatioY1.toFixed(1)}% du CA). À analyser sur la tendance An1→AnN.`);
    }

    if (!data.hasGuarantees) dataWarnings.push("ATTENTION : Garanties non renseignées.");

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
        !Number.isFinite(avgFixedRatio) ? "Non calculable" :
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
        riskSignals.push({ label: "Seuil de rentabilité", level: "✅ Faible risque", why: "Le ratio reste ≤ 75% sur toute la période (marge de sécurité acceptable)." });
    } else {
        riskSignals.push({ label: "Seuil de rentabilité", level: finiteRatios.some(value => value <= 75) ? "⚠️ Risque modéré" : "❌ Risque élevé", why: breakEvenConcern });
    }
    // Marge nette
    if (avgNetMargin >= 20) riskSignals.push({ label: "Marge nette", level: "✅ Faible risque", why: `Marge nette moyenne période = ${avgNetMargin.toFixed(1)}%.` });
    else if (avgNetMargin >= 10) riskSignals.push({ label: "Marge nette", level: "⚠️ Risque modéré", why: `Marge nette moyenne période = ${avgNetMargin.toFixed(1)}% (sensibilité aux coûts/prix).` });
    else riskSignals.push({ label: "Marge nette", level: "❌ Risque élevé", why: `Marge nette moyenne période = ${avgNetMargin.toFixed(1)}% (insuffisante).` });
    // Couverture dette
    if (debtCoverage !== null && debtCoverage >= 1.5) riskSignals.push({ label: "Dette", level: "✅ Faible risque", why: `Couverture minimale An ${minimum.year} : ${debtCoverage.toFixed(3)}.` });
    else if (debtCoverage !== null && debtCoverage >= DEBT_COVERAGE_THRESHOLD) riskSignals.push({ label: "Dette", level: "⚠️ Risque modéré", why: `Couverture minimale An ${minimum.year} : ${debtCoverage.toFixed(3)}.` });
    else if (minimum) riskSignals.push({ label: "Dette", level: "❌ Risque élevé", why: `Couverture minimale An ${minimum.year} : ${minimum.coverage.toFixed(3)} (< 1.2).` });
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
                label: "Structure des coûts",
                level: "⚠️ Risque modéré",
                why: `Charges fixes élevées (~${avgFixedRatio.toFixed(1)}% du CA) typiques d'une activité de service/digitale. Risque de levier opérationnel en cas de baisse d'activité — à surveiller.`
            });
        } else {
            riskSignals.push({
                label: "Structure des coûts",
                level: "❌ Risque élevé",
                why: `Charges fixes élevées (~${avgFixedRatio.toFixed(1)}% du CA) et coûts variables faibles (~${avgVariableRatio.toFixed(1)}%) dans un secteur à fort CAPEX : sensibilité élevée au volume.`
            });
        }
    } else if (modelRigidity === "plutôt rigide") {
        riskSignals.push({ label: "Structure des coûts", level: "⚠️ Risque modéré", why: `Charges fixes significatives (~${avgFixedRatio.toFixed(1)}% du CA). Maîtrise des coûts fixes recommandée.` });
    } else if (Number.isFinite(avgFixedRatio)) {
        riskSignals.push({ label: "Structure des coûts", level: "✅ Faible risque", why: `Structure ${modelRigidity} (fixes ~${pct(avgFixedRatio)}, variables ~${pct(avgVariableRatio)}) — bonne flexibilité opérationnelle.` });
    }

    const instructions: string[] = [];
    if (strategy === "RÉDUIRE_HYPOTHÈSES") {
        instructions.push("Testez un scénario avec un chiffre d’affaires inférieur de 8,0% sur toute la période → Mesurez l’effet sur la VAN et le TRI.");
        instructions.push("Testez une marge brute inférieure de 5,0 points sur toute la période → Évaluez la sensibilité de la rentabilité.");
    } else {
        if ((data.personalContribution || 0) > 0 && apportRatio < 30 && totalInvestment > 0) {
            const gapApport = totalInvestment * 0.3 - (data.personalContribution || 0);
            if (gapApport > 0) {
                instructions.push(`Option de confort : augmentez la ligne Apport Personnel de ${fmtCurrency(gapApport)} → Impact : Ratio Apport/Investissement ≥ 30%. Cette action n'est pas une condition de refus.`);
            }
        }
        if (tri <= discountRate) {
            instructions.push("Augmentez uniformément le Chiffre d'Affaires de 5,0% sur toutes les années (An1 → AnN) → Impact : hausse TRI et VAN.");
        }
    }

    const ratioLine = (name: string, valeur: string, seuil: string, verdict: "✅ Bon" | "ℹ️ Neutre" | "⚠️ Limite" | "❌ Insuffisant", interpretation: string, instruction: string) => [
        `### Ratio : ${name}`,
        `**Valeur :** ${valeur} | **Seuil indicatif :** ${seuil} | **Verdict :** ${verdict}`,
        `**Interprétation :** ${interpretation}`,
        `**Instruction :** ${instruction}`
    ].join("\n");

    const ratios: string[] = [];
    ratios.push(ratioLine(
        "CA (An1 → AnN)",
        `${fmtCurrency(y1?.turnover)} → ${fmtCurrency(yN?.turnover)}`,
        "Trajectoire cohérente et justifiée",
        (y1?.turnover || 0) > 0 ? "✅ Bon" : "❌ Insuffisant",
        "Évolution du chiffre d’affaires sur la période de projection.",
        (y1?.turnover || 0) > 0 ? "Aucune." : "Renseignez vos produits (prix/quantités) pour calculer le CA."
    ));
    ratios.push(ratioLine(
        "VAN",
        scheduleComplete ? fmtCurrency(van) : "Échéancier à vérifier",
        "VAN > 0 (et cohérente vs capital investi)",
        !scheduleComplete || !Number.isFinite(van) ? "ℹ️ Neutre" : van > 0 && !(totalInvestment > 0 && van > totalInvestment * 5) ? "✅ Bon" : "❌ Insuffisant",
        !scheduleComplete ? "Les flux actualisés dépendent de l’échéancier." : "Valeur créée par les flux actualisés du projet.",
        scheduleComplete ? "Vérifiez les hypothèses de ventes et de marge." : "Complétez les conditions du crédit."
    ));
    ratios.push(ratioLine(
        "TRI",
        !scheduleComplete ? "Échéancier à vérifier" : Number.isFinite(tri) ? pct(tri) : "TRI non calculable",
        `TRI > ${discountRate}%`,
        !scheduleComplete || !Number.isFinite(tri) ? "ℹ️ Neutre" : tri > discountRate ? (tri > 200 ? "⚠️ Limite" : "✅ Bon") : "❌ Insuffisant",
        `Comparaison au taux d’actualisation (${discountRate}%) lorsque le TRI est calculable.`,
        Number.isFinite(tri) && scheduleComplete && tri > 200 ? "Vérifiez la cohérence des hypothèses de CA et de marge." : "Vérifiez les flux du projet."
    ));
    ratios.push(ratioLine(
        "Délai de Récupération du Capital",
        !scheduleComplete ? "Échéancier à vérifier" : s.payback ? `${s.payback.years} an(s) ${s.payback.months} mois` : "Non récupéré sur la période",
        "Payback récupéré sur l'horizon",
        !scheduleComplete ? "ℹ️ Neutre" : s.payback ? "✅ Bon" : "❌ Insuffisant",
        "Temps nécessaire pour rembourser l’investissement via les flux.",
        !scheduleComplete ? "Complétez les conditions du crédit." : s.payback ? "Aucune." : "Vérifiez les flux et les investissements."
    ));
    ratios.push(ratioLine(
        "Marge nette (moyenne période)",
        pct(avgNetMargin),
        "> 15%",
        avgNetMargin >= 15 ? "✅ Bon" : "⚠️ Limite",
        "Indicateur de soutenabilité (capacité à absorber aléas).",
        avgNetMargin >= 15 ? "Aucune." : "Réduisez les charges variables/fixes ou améliorez le pricing."
    ));
    ratios.push(ratioLine(
        "Seuil de rentabilité (ratio CA) — An1 / max / min période",
        breakEvenSummary,
        "< 75% (An1) et tendance maîtrisée",
        (breakEvenRatioMax <= 75)
            ? "✅ Bon"
            : (finiteRatios.some(value => value <= 75) ? "⚠️ Limite" : "❌ Insuffisant"),
        "Analyse de marge de sécurité et vulnérabilité au CA sur la période.",
        breakEvenConcern
    ));
    ratios.push(ratioLine(
        "Ratio couverture dette (CAF + intérêts / service) — Minimum sur la période",
        minimum ? `${minimum.coverage.toFixed(3)} en An ${minimum.year}` : "Non applicable ou non calculable",
        "> 1.2",
        debtCoverage === null ? "ℹ️ Neutre" : (debtCoverage >= DEBT_COVERAGE_THRESHOLD ? "✅ Bon" : "❌ Insuffisant"),
        debtStatus,
        minimum && minimum.coverage < DEBT_COVERAGE_THRESHOLD ? "Sécurisez la couverture pendant les années d’échéance." : "Vérifiez l’échéancier et les flux prévisionnels."
    ));
    ratios.push(ratioLine(
        "Ratio Apport/Investissement",
        `${apportRatio.toFixed(1)}%`,
        "Référence indicative ≥ 30% si un apport est déclaré",
        (data.personalContribution || 0) <= 0 ? "ℹ️ Neutre" : (apportRatio >= 30 ? "✅ Bon" : "⚠️ Limite"),
        (data.personalContribution || 0) <= 0
            ? "Aucun apport personnel déclaré : critère neutre dans cette grille indicative, ne justifie ni rejet ni plafonnement de note."
            : "Indicateur informatif de structure du montage, sans rejet automatique.",
        (data.personalContribution || 0) <= 0
            ? "Aucune correction obligatoire liée à l'apport."
            : (apportRatio >= 30 ? "Aucune." : "Renforcer l'apport peut améliorer le confort du montage, mais ce n'est pas une condition de refus.")
    ));
    ratios.push(ratioLine(
        "Plan de Financement",
        planFinEquilibre ? "ÉQUILIBRÉ" : `DÉSÉQUILIBRÉ (${fmtCurrency(fp.gap)})`,
        "Équilibre impératif (écart ≈ 0)",
        planFinEquilibre ? "✅ Bon" : "❌ Insuffisant",
        "Condition de base de finançabilité (besoins = ressources).",
        planFinEquilibre ? "Aucune." : "Corrigez une ressource ou un besoin pour ramener l'écart à 0."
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
        recommendations.push(`Augmentez les flux disponibles pour la dette en An ${minimum.year} de ${fmtCurrency(gap)} → couverture ≥ 1,2 cette année.`);
    }
    if (!planFinEquilibre) {
        recommendations.push(`Corrigez le plan de financement pour ramener l'écart à 0 (écart actuel = ${fmtCurrency(fp.gap)}).`);
    }
    if (!pendingAssessment && Number.isFinite(breakEvenRatioY1) && breakEvenRatioY1 > 75) {
        const { fixed, contribution } = costStructures[0];
        const reduction = fixed - 0.75 * contribution;
        recommendations.push(`Réduisez les charges fixes An1 de ${fmtCurrency(reduction)} pour atteindre un seuil de 75 % du CA, à autres hypothèses constantes.`);
    }

    const scoreText = pendingAssessment ? "En attente de données" : `${score}/10`;

    return [
        "## 1. Vérification des données",
        "Cette simulation applique la grille indicative de la plateforme. La banque décide de l’octroi du crédit.",
        ...operatingYears.map((year, index) => {
            const repayment = results.loanRepayment[index];
            return `- Année ${index + 1} · CA ${fmtCurrency(year.turnover)} · Résultat net ${fmtCurrency(year.netResult)} · Annuité ${fmtCurrency(repayment?.total ?? 0)}`;
        }),
        `- Dette : ${debtStatus}`,
        ...debtYears.map(period => `- Couverture An ${period.year} : ${period.coverage.toFixed(3)}${period.coverage < DEBT_COVERAGE_THRESHOLD ? " · insuffisante" : ""}`),
        ...(dataErrors.length ? dataErrors.map(e => `- ${e}`) : ["✅ Cohérence globale : OK."]),
        ...(dataWarnings.length ? ["", ...dataWarnings.map(w => `- ${w}`)] : []),
        "",
        "## 2. Évaluation globale",
        `- Horizon analysé : An1 → An${operatingYears.length}`,
        `- Secteur (référence) : ${structuredAnalysis ? structuredAnalysis.sector : "Non renseigné"}`,
        `- Synthèse : rentabilité (VAN/TRI) + risque (coûts, marge de sécurité, dette) évalués sur toute la période.`,
        `- Décision : ${decision}`,
        "",
        "## 3. Analyse des ratios financiers",
        ratios.join("\n\n"),
        "",
        "## 4. Analyse du modèle économique (section clé)",
        "1. Secteur identifié",
        `- ${structuredAnalysis ? structuredAnalysis.sector : "Non renseigné"}`,
        "2. Modèle économique",
        `- ${structuredAnalysis ? `activity_type=${structuredAnalysis.profile.activity_type} | revenue_model=${structuredAnalysis.profile.revenue_model} | sales_channel=${structuredAnalysis.profile.sales_channel} | customer_type=${structuredAnalysis.profile.customer_type.join(", ")}` : "Profil structuré non renseigné."}`,
        "3. Attributs du projet",
        ...(structuredAnalysis ? [
            `- Digital : ${structuredAnalysis.attributes.digital ? "oui" : "non"}`,
            `- Scalabilité : ${structuredAnalysis.attributes.scalable}`,
            `- Revenus récurrents : ${structuredAnalysis.attributes.recurring_revenue ? "oui" : "non"}`,
            `- Intensité CAPEX : ${structuredAnalysis.attributes.capex}`,
            `- Complexité opérationnelle : ${structuredAnalysis.attributes.operational_complexity}`,
        ] : ["- Non calculable : renseignez le profil d'activité (secteur/type/modèle/canal/client)."]),
        "4. Analyse des coûts",
        `- Charges fixes (moyenne période) : ${pct(avgFixedRatio)} du CA`,
        `- Charges variables (moyenne période) : ${pct(avgVariableRatio)} du CA`,
        `- Robustesse / rigidité : ${modelRigidity}`,
        `- Sensibilité au chiffre d’affaires : ${avgFixedRatio >= 35 ? "élevée" : "modérée"}`,
        `- Coûts clés (mapping) : ${structuredAnalysis ? structuredAnalysis.costs.join(", ") : "Non calculable"}`,
        "5. Analyse des revenus",
        `- Logique de revenus (mapping) : ${structuredAnalysis ? structuredAnalysis.revenue_logic : "Non calculable"}`,
        `- Trajectoire CA : ${fmtCurrency(y1?.turnover)} → ${fmtCurrency(yN?.turnover)} (An1→AnN)`,
        "6. Risques",
        `- Risques sectoriels (mapping) : ${structuredAnalysis ? structuredAnalysis.risks.join(", ") : "Non calculable"}`,
        `- Risque financier : ${riskSignals.some(r => r.level === "❌ Risque élevé") ? "élevé" : riskSignals.some(r => r.level === "⚠️ Risque modéré") ? "modéré" : "faible"}`,
        "7. Scalabilité",
        `- ${structuredAnalysis ? structuredAnalysis.scalability : "Non calculable"}`,
        "8. Points faibles ⚠️",
        ...(structuredAnalysis?.warnings?.length ? structuredAnalysis.warnings.map(w => `- ${w}`) : []),
        ...riskSignals
            .filter(sg => sg.level !== "✅ Faible risque")
            .map(sg => `- ${sg.level} — ${sg.label} : ${sg.why}`),
        ...(riskSignals.every(sg => sg.level === "✅ Faible risque") ? ["- Aucun point faible majeur détecté."] : []),
        "9. Recommandations",
        ...(recommendations.length ? recommendations.slice(0, 5).map((t, idx) => `- Reco ${idx + 1} : ${t}`) : ["- Reco 1 : Aucune."]),
        "",
        "## 5. Analyse du seuil de rentabilité",
        `- Ratio point mort/CA (An1 / max / min période) : ${breakEvenSummary}`,
        `- Interprétation : ${breakEvenConcern}`,
        "",
        "## 6. Recommandations",
        ...(recommendations.length ? recommendations.slice(0, 5).map((t, idx) => `- **Action ${idx + 1} :** ${t}`) : ["- **Action 1 :** Aucune."]),
        "",
        "## 7. Décision finale",
        `- Qualification du risque (graduée) :`,
        ...riskSignals.map(sg => `- ${sg.level} — ${sg.label} : ${sg.why}`),
        `- Score de banquabilité : ${scoreText}`,
        `- Décision motivée : ${decision}${pendingAssessment ? "" : hardReject ? " (erreurs bloquantes)" : shouldCondition ? " (risques à conditionner)" : " (risques maîtrisés)"}`,
        `- Conditions éventuelles : ${pendingAssessment ? "Complétez les données et vérifiez l’échéancier." : decision === "CONDITIONNER" ? "Réviser les hypothèses et les points de contrôle signalés." : hardReject ? "Revoir les points bloquants et recalculer le dossier." : "Aucune condition majeure."}`
    ].join("\n");
}
