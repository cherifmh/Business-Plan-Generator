import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateOperatingResults, calculateFinancialPlan, calculateInvestment } from "./financialCalculations";
import { generateAnalysis } from "./businessAnalysis";

export function generateBankingAnalysis(data: BusinessPlanData) {
    const fmtCurrency = (n?: number) =>
        n !== undefined
            ? new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND" }).format(n)
            : "N/A";

    const pct = (n?: number) => (n !== undefined && Number.isFinite(n) ? `${n.toFixed(1)}%` : "N/A");

    const results = calculateOperatingResults(data);
    const inv = calculateInvestment(data.equipments || []);
    const fp = calculateFinancialPlan(data);
    const s = results.summary;
    const firstOperatingIndex = data.includeYearZero ? 1 : 0;
    const operatingYears = results.years.slice(firstOperatingIndex);
    const y1 = operatingYears[0];
    const yN = operatingYears[operatingYears.length - 1];

    const totalInvestment = inv.totalTTC + (data.startupCosts || 0) + (data.amenagements || 0) + (data.workingCapital || 0);
    const van = s.van;
    const tri = s.roi;

    const planFinEquilibre = Math.abs(fp.gap) < 0.001;

    // Point mort / Seuil de rentabilité doit être analysé PAR ANNÉE (tendance),
    // pas via le seul point mort d'année de croisière.
    const personnelIsVariable = data.personnelCostMode === 'percentage' && data.personnelCostPercentage != null;
    const breakEvenRatios = operatingYears.map((y) => {
        const turnover = y.turnover;
        if (!turnover || turnover <= 0) return { ratio: Infinity, bep: Infinity };
        const variable = y.materialsCost + (personnelIsVariable ? y.personnelCost : 0);
        const fixed = y.totalExpenses - variable + y.totalTaxes - y.corporateTax;
        const contributionMargin = turnover - variable;
        const bep = contributionMargin > 0 ? (fixed * turnover) / contributionMargin : Infinity;
        const ratio = bep / turnover * 100;
        return { ratio, bep };
    });
    const breakEvenRatioY1 = breakEvenRatios[0]?.ratio ?? Infinity;
    const breakEvenRatioMax = breakEvenRatios.length ? Math.max(...breakEvenRatios.map(r => r.ratio)) : Infinity;
    const breakEvenRatioMin = breakEvenRatios.length ? Math.min(...breakEvenRatios.map(r => r.ratio)) : Infinity;
    const firstYearBelow75 = breakEvenRatios.findIndex(r => r.ratio <= 75);

    const netMarginCruise = s.cruiseYearData.turnover > 0 ? (s.cruiseYearData.netResult / s.cruiseYearData.turnover) * 100 : 0;
    const avgNetMargin = operatingYears.length
        ? (operatingYears.reduce((acc, y) => acc + (y.turnover > 0 ? (y.netResult / y.turnover) * 100 : 0), 0) / operatingYears.length)
        : 0;

    const debt = results.loanRepayment[s.cruiseYear - 1];
    const cafCruise = s.cruiseYearData.cashFlow + (debt?.interest ?? 0);
    const annualDebtService = debt?.total ?? 0;
    const debtCoverage = annualDebtService > 0 ? cafCruise / annualDebtService : null;

    const apportRatio = totalInvestment > 0 ? ((data.personalContribution || 0) / totalInvestment) * 100 : 0;

    const dataErrors: string[] = [];
    const dataWarnings: string[] = [];

    const structuredAnalysis = generateAnalysis(data);

    if (!data.projectTitle) dataWarnings.push("ATTENTION : Titre du projet non renseigné.");
    if (!planFinEquilibre) dataErrors.push(`ERREUR : Plan de financement déséquilibré (écart = ${fmtCurrency(fp.gap)}) — rejet.`);
    if (!operatingYears.length) dataErrors.push("ERREUR : Aucune année d'exploitation calculable.");

    if (!y1?.turnover || totalInvestment <= 0) dataErrors.push("ERREUR : Hypothèses de vente en année 1 ou besoins du projet à renseigner.");
    if (tri <= (data.discountRate ?? 10)) dataErrors.push(`ERREUR CRITIQUE : TRI (${pct(tri)}) ≤ taux d'actualisation (${data.discountRate ?? 10}%).`);
    if (van < 0) dataErrors.push(`ERREUR : VAN négative (${fmtCurrency(van)}).`);
    if (totalInvestment > 0 && van > totalInvestment * 5) dataWarnings.push(`ATTENTION : VAN (${fmtCurrency(van)}) > 5× le capital investi (${fmtCurrency(totalInvestment)}). Vérifiez les hypothèses de vente et de marge.`);
    if (Number.isFinite(breakEvenRatioY1) && breakEvenRatioY1 > 75) {
        // Ce n'est pas forcément un rejet si l'amélioration est rapide; on signale l'alerte de tension An1.
        dataWarnings.push(`ATTENTION : Seuil de rentabilité élevé en An1 (${breakEvenRatioY1.toFixed(1)}% du CA). À analyser sur la tendance An1→AnN.`);
    }

    if (!data.hasGuarantees) dataWarnings.push("ATTENTION : Garanties non renseignées.");

    const overvaluation = totalInvestment > 0 && van > totalInvestment * 5;
    const tooHighTRI = tri > 200; // heuristique incohérence
    const strategy = overvaluation || tooHighTRI ? "RÉDUIRE_HYPOTHÈSES" : "RENFORCER_HYPOTHÈSES";

    // --- Modèle économique: structure coûts & sensibilité CA (sur toute la période) ---
    const fixedRatios = operatingYears.map((y) => {
        if (!y.turnover || y.turnover <= 0) return Infinity;
        const fixed = y.totalExpenses - y.materialsCost + y.totalTaxes - y.corporateTax;
        return (fixed / y.turnover) * 100;
    });
    const variableRatios = operatingYears.map((y) => {
        if (!y.turnover || y.turnover <= 0) return 0;
        return (y.materialsCost / y.turnover) * 100;
    });
    const avgFixedRatio = fixedRatios.length ? fixedRatios.reduce((a, b) => a + b, 0) / fixedRatios.length : Infinity;
    const avgVariableRatio = variableRatios.length ? variableRatios.reduce((a, b) => a + b, 0) / variableRatios.length : 0;

    const modelRigidity =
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
    } else if (firstYearBelow75 >= 0) {
        riskSignals.push({ label: "Seuil de rentabilité", level: "⚠️ Risque modéré", why: `Tension en An1, mais amélioration: ratio ≤ 75% à partir de An ${firstYearBelow75 + 1}.` });
    } else {
        riskSignals.push({ label: "Seuil de rentabilité", level: "❌ Risque élevé", why: "Ratio > 75% sur toute la période: faible marge de sécurité, vulnérabilité aux baisses d’activité." });
    }
    // Marge nette
    if (avgNetMargin >= 20) riskSignals.push({ label: "Marge nette", level: "✅ Faible risque", why: `Marge nette moyenne période = ${avgNetMargin.toFixed(1)}%.` });
    else if (avgNetMargin >= 10) riskSignals.push({ label: "Marge nette", level: "⚠️ Risque modéré", why: `Marge nette moyenne période = ${avgNetMargin.toFixed(1)}% (sensibilité aux coûts/prix).` });
    else riskSignals.push({ label: "Marge nette", level: "❌ Risque élevé", why: `Marge nette moyenne période = ${avgNetMargin.toFixed(1)}% (insuffisante).` });
    // Couverture dette
    if (debtCoverage === null) riskSignals.push({ label: "Dette", level: "✅ Faible risque", why: "Aucune annuité à couvrir à l’année de croisière." });
    else if (debtCoverage >= 1.5) riskSignals.push({ label: "Dette", level: "✅ Faible risque", why: `Couverture dette = ${debtCoverage.toFixed(2)}.` });
    else if (debtCoverage >= 1.2) riskSignals.push({ label: "Dette", level: "⚠️ Risque modéré", why: `Couverture dette = ${debtCoverage.toFixed(2)} (proche du minimum).` });
    else riskSignals.push({ label: "Dette", level: "❌ Risque élevé", why: `Couverture dette = ${debtCoverage.toFixed(2)} (< 1.2).` });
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
    } else {
        riskSignals.push({ label: "Structure des coûts", level: "✅ Faible risque", why: `Structure ${modelRigidity} (fixes ~${avgFixedRatio.toFixed(1)}%, variables ~${avgVariableRatio.toFixed(1)}%) — bonne flexibilité opérationnelle.` });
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
        if (tri <= (data.discountRate ?? 10)) {
            instructions.push("Augmentez uniformément le Chiffre d'Affaires de 5,0% sur toutes les années (An1 → AnN) → Impact : hausse TRI et VAN.");
        }
        // Seuil de rentabilité: privilégier la tendance (objectif: repasser <75% rapidement).
        if (breakEvenRatioMax > 75 && y1?.turnover > 0) {
            if (firstYearBelow75 >= 0) {
                instructions.push(
                    `Stabilisez la montée en charge : objectif seuil < 75% atteint à partir de An ${firstYearBelow75 + 1}. Maintenez la trajectoire CA/charges fixes pour conserver la tendance.`
                );
            } else {
                const reduction = ((breakEvenRatioY1 / 100) * y1.turnover) - (0.75 * y1.turnover);
                if (reduction > 0) {
                    instructions.push(`Réduisez les charges fixes annuelles (Loyer/Personnel/Services) de ${fmtCurrency(reduction)} → Impact : seuil de rentabilité ≤ 75% du CA An1.`);
                }
            }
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
        fmtCurrency(van),
        "VAN > 0 (et cohérente vs capital investi)",
        van > 0 && !(totalInvestment > 0 && van > totalInvestment * 5) ? "✅ Bon" : "❌ Insuffisant",
        van > 0 ? "Création de valeur positive après actualisation." : "Destruction de valeur (VAN négative).",
        totalInvestment > 0 && van > totalInvestment * 5 ? "Vérifiez et documentez les hypothèses de ventes et de marge." : (van > 0 ? "Aucune." : "Augmentez la rentabilité (CA/marge) ou réduisez les charges fixes/variables.")
    ));
    ratios.push(ratioLine(
        "TRI",
        pct(tri),
        `TRI > ${data.discountRate ?? 10}%`,
        tri > (data.discountRate ?? 10) ? (tri > 200 ? "⚠️ Limite" : "✅ Bon") : "❌ Insuffisant",
        `Comparaison au taux d’actualisation (${data.discountRate ?? 10}%).`,
        tri > 200 ? "TRI atypiquement élevé : vérifiez hypothèses CA/marges (risque de surévaluation)." : (tri > (data.discountRate ?? 10) ? "Aucune." : "Augmentez CA/marges ou réduisez charges pour dépasser le taux d'actualisation.")
    ));
    ratios.push(ratioLine(
        "Délai de Récupération du Capital",
        s.payback ? `${s.payback.years} an(s) ${s.payback.months} mois` : "Non récupéré sur la période",
        "Payback récupéré sur l'horizon",
        s.payback ? "✅ Bon" : "❌ Insuffisant",
        "Temps nécessaire pour rembourser l’investissement via les flux.",
        s.payback ? "Aucune." : "Augmentez les cash-flows (CA/marges) ou réduisez CAPEX/charges fixes."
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
        `${breakEvenRatioY1.toFixed(1)}% / ${breakEvenRatioMax.toFixed(1)}% / ${breakEvenRatioMin.toFixed(1)}%`,
        "< 75% (An1) et tendance maîtrisée",
        (breakEvenRatioMax <= 75)
            ? "✅ Bon"
            : (firstYearBelow75 >= 0 ? "⚠️ Limite" : "❌ Insuffisant"),
        "Analyse de marge de sécurité et vulnérabilité au CA sur la période.",
        (breakEvenRatioMax <= 75)
            ? "Aucune."
            : (firstYearBelow75 >= 0
                ? `Le ratio repasse sous 75% à partir de An ${firstYearBelow75 + 1}. Surveillez la montée en charge (charges fixes) et la trajectoire de CA.`
                : "Le ratio reste > 75% sur toute la période : réduisez charges fixes ou augmentez CA/marge pour sécuriser la couverture des charges.")
    ));
    ratios.push(ratioLine(
        "Ratio couverture dette (CAF/Service) — Croisière",
        debtCoverage !== null ? debtCoverage.toFixed(2) : "N/A (pas de dette)",
        "> 1.2",
        debtCoverage === null ? "✅ Bon" : (debtCoverage >= 1.2 ? "✅ Bon" : "❌ Insuffisant"),
        "Capacité à servir la dette sans tension de trésorerie.",
        debtCoverage === null ? "Aucune." : (debtCoverage >= 1.2 ? "Aucune." : "Augmentez CAF ou réduisez service de la dette (montant/durée/taux).")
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
    const decision = hardReject ? "REFUSER" : shouldCondition ? "CONDITIONNER" : "ACCEPTER";
    const score =
        hardReject ? 4 :
        highRiskCount >= 2 ? 5.5 :
        highRisk ? 6.5 :
        moderateRiskCount >= 3 ? 7 :
        moderateRiskCount >= 1 ? 7.5 :
        8.5;

    const recommendations: string[] = [];
    // recommandations chiffrées priorisées, cohérentes avec stratégie & risques
    recommendations.push(...instructions);
    if (debtCoverage !== null && debtCoverage < 1.2) {
        const cafTarget = 1.2 * annualDebtService;
        const cafGap = cafTarget - cafCruise;
        if (cafGap > 0) {
            recommendations.push(`Augmentez la CAF de croisière de ${fmtCurrency(cafGap)} → Impact : couverture dette ≥ 1,2.`);
        }
    }
    if (!planFinEquilibre) {
        recommendations.push(`Corrigez le plan de financement pour ramener l'écart à 0 (écart actuel = ${fmtCurrency(fp.gap)}).`);
    }
    // seuil de rentabilité: si jamais sous 75% sur période
    if (firstYearBelow75 < 0 && y1?.turnover > 0) {
        const fixedY1 = y1.totalExpenses - y1.materialsCost + y1.totalTaxes - y1.corporateTax;
        const contributionY1 = y1.turnover - y1.materialsCost;
        const fixedTarget = 0.75 * contributionY1;
        const reduction = fixedY1 - fixedTarget;
        if (reduction > 0) {
            recommendations.push(`Réduisez les charges fixes An1 de ${fmtCurrency(reduction)} → Impact : seuil de rentabilité ≈ 75% du CA (An1).`);
        }
    }

    const scoreText = !y1?.turnover || totalInvestment <= 0 ? "En attente de données" : `${score}/10`;

    return [
        "## 1. Vérification des données",
        "Cette simulation applique la grille indicative de la plateforme. La banque décide de l’octroi du crédit.",
        ...operatingYears.map((year, index) => {
            const repayment = results.loanRepayment[index];
            return `- Année ${index + 1} · CA ${fmtCurrency(year.turnover)} · Résultat net ${fmtCurrency(year.netResult)} · Annuité ${fmtCurrency(repayment?.total ?? 0)}`;
        }),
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
        `- Charges fixes (moyenne période) : ≈ ${avgFixedRatio.toFixed(1)}% du CA`,
        `- Charges variables (moyenne période) : ≈ ${avgVariableRatio.toFixed(1)}% du CA`,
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
        `- Ratio point mort/CA (An1 / max / min période) : ${breakEvenRatioY1.toFixed(1)}% / ${breakEvenRatioMax.toFixed(1)}% / ${breakEvenRatioMin.toFixed(1)}%`,
        `- Interprétation : ${breakEvenRatioMax <= 75
            ? "marge de sécurité acceptable sur toute la période."
            : firstYearBelow75 >= 0
                ? `tension initiale puis amélioration (≤ 75% à partir de An ${firstYearBelow75 + 1}).`
                : "marge de sécurité insuffisante sur toute la période (risque opérationnel élevé)."
        }`,
        "",
        "## 6. Recommandations",
        ...(recommendations.length ? recommendations.slice(0, 5).map((t, idx) => `- **Action ${idx + 1} :** ${t}`) : ["- **Action 1 :** Aucune."]),
        "",
        "## 7. Décision finale",
        `- Qualification du risque (graduée) :`,
        ...riskSignals.map(sg => `- ${sg.level} — ${sg.label} : ${sg.why}`),
        `- Score de banquabilité : ${scoreText}`,
        `- Décision motivée : ${decision}${hardReject ? " (erreurs bloquantes)" : shouldCondition ? " (risques à conditionner)" : " (risques maîtrisés)"}`,
        `- Conditions éventuelles : ${decision === "CONDITIONNER" ? "Réviser charges fixes / hypothèses CA, préciser garanties et sécuriser marge de sécurité." : hardReject ? "Revoir les points bloquants et recalculer le dossier." : "Aucune condition majeure."}`
    ].join("\n");
}
