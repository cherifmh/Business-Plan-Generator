import { studyModel } from "@/data/projectModel";
import type { BusinessPlanData, StudyModel } from "@/types/businessPlan";
import { commonInstruction, sectionCatalogue, type SectionId } from "./sectionCatalogue";
import { financeFacts, format, money, type Fact } from "./sectionFinance";
import { AIError, DraftFormatError, type GenerationOptions } from "./types";

type Project = Partial<BusinessPlanData>;
import { normalizeDecimalDigits, projectLanguage, type Language } from "../../i18n/language";
import { textUsesOtherLanguage } from "../../i18n/projectText";
import { glossaryArabic } from "../../i18n/glossary";

export type Intent = "proposer" | "reformuler" | "traduire";
export type { Fact } from "./sectionFinance";
export interface DraftRequest { champ: SectionId; mode: Intent; faits: Fact[]; modele?: StudyModel; langue?: Language; langueQuestion?: Language; nomsDuBrouillon?: string[]; controlesChiffres?: Fact[] }
export interface DraftResult {
  statut: "proposition" | "a_completer";
  texte: string;
  question: string;
  pointsAVerifier?: string[];
}

const marketOfferSources = ["offer", "description", "products", "process"] as const;
const allowed = {
  projectDescription: ["activity", "nature", "products", "premises", "audience", "place"],
  loanPurpose: ["loan", "term", "rate", "reason", "equipmentAllocation", "fundAllocation"],
  creditRationale: ["activity", "loan", "term", "rate", "purpose", "equipmentAllocation", "fundAllocation"],
  workingCapitalJustification: ["activity", "description", "fund", "offer", "sales", "purchases", "stock", "receivables", "payables", "cycle"],
  productsDescription: ["description", "products", "target", "advantages"],
  manufacturingProcess: ["activity", "materials", "equipment"],
  targetAudience: ["audience", "place", "offer"],
  marketStudy: [...marketOfferSources, "target", "audience", "place", "channel"],
  marketingP2_price: ["prices"],
  marketingP3_place: ["channel", "place"],
  marketingP4_promotion: ["target"],
  marketingP5_people: ["roles"],
  marketingP7_physicalEvidence: ["location"],
  locationDescription: ["place", "premises", "area", "rent", "activity", "equipment"],
  salesBreakdown: [],
  purchasingBreakdown: ["materials", "equipment"],
  strengths: ["advantages", "offer", "roles"],
  weaknesses: ["process", "purchases", "sales"],
  opportunities: ["study", "target"],
  threats: ["study", "purchases"],
  premisesNeeds: ["neededPremises"],
  extensionDescription: ["extensionPlans"],
  conclusion: ["description", "activity", "nature", "offer", "products", "target", "qualifications", "experience", "equipment", "advantages", "strengths", "opportunities", "purpose", "weaknesses", "threats"],
  editorAdvice: ["description", "activity", "nature", "qualifications", "experience", "process", "equipment", "target", "study", "sales", "strengths", "weaknesses", "threats", "purpose"],
} as const satisfies Record<SectionId, readonly string[]>;

type FactKey = typeof allowed[SectionId][number];
const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const positive = (v: unknown): v is number => known(v) && v > 0;
const amount = (v: number | undefined) => positive(v) ? money(v) : "";
const component = (v: number | undefined) => known(v) && v >= 0 ? money(v) : "";
const list = (items: Array<string | undefined> = []) => [...new Set(items.map(value => value?.trim()).filter(Boolean))].join(", ");
function cycle(p: Project) {
  const { workingCapitalStock: stock, workingCapitalReceivables: clients, workingCapitalPayables: fournisseurs } = p;
  if (!known(stock) || !known(clients) || !known(fournisseurs) || Math.min(stock, clients, fournisseurs) < 0) return;
  return (Math.round(stock * 1000) + Math.round(clients * 1000) - Math.round(fournisseurs * 1000)) / 1000;
}
const sources: Record<FactKey, [string, (p: Project) => string | undefined]> = {
  neededPremises: ["Besoins d’aménagement déclarés", p => p.simplified?.premisesNeeds],
  extensionPlans: ["Description d’extension déclarée", p => p.simplified?.extensionDescription],
  activity: ["Type d’activité", p => p.activityType],
  nature: ["Nature du projet", p => p.projectNature],
  place: ["Lieu d’implantation du projet", p => p.projectLocation],
  audience: ["Types de clients", p => list(p.customerType)],
  premises: ["Mode d’exploitation", p => p.projectExploitationMode],
  products: ["Offres déclarées", p => list(p.products?.map(v => v?.name))],
  prices: ["Prix unitaires prévisionnels", p => p.products?.filter(v => v?.name && positive(v.priceUnit)).map(v => v.name + " : " + amount(v.priceUnit) + "/unité").join("\n")],
  materials: ["Matières premières", p => list(p.rawMaterials?.map(v => v?.name))],
  equipment: ["Équipements prévus", p => list(p.equipments?.map(v => v?.name))],
  roles: ["Postes prévisionnels", p => list(p.personnel?.map(v => v?.position))],
  advantages: ["Avantages spécifiques déclarés", p => p.hasProjectAdvantages ? p.projectAdvantages : ""],
  description: ["Présentation du projet", p => p.projectDescription],
  offer: ["Description de l’offre", p => p.productsDescription],
  target: ["Clientèle visée", p => p.targetAudience],
  channel: ["Canaux de vente", p => p.salesChannel],
  process: ["Procédé décrit", p => p.manufacturingProcess],
  location: ["Description du local professionnel", p => p.locationDescription],
  area: ["Surface du local professionnel", p => positive(p.projectAreaSize) ? format(p.projectAreaSize) + " m²" : ""],
  rent: ["Loyer du local professionnel", p => p.projectExploitationMode === "location" && positive(p.projectRentCost) ? money(p.projectRentCost) + "/mois" : ""],
  purchases: ["Approvisionnement et règlements fournisseurs", p => p.purchasingBreakdown],
  sales: ["Encaissements clients", p => p.salesBreakdown],
  study: ["Observations de marché", p => p.marketStudy],
  loan: ["Crédit bancaire du plan de financement", p => amount(p.bankLoan)],
  term: ["Durée du crédit", p => positive(p.loanDuration) ? format(p.loanDuration) + " mois" : ""],
  rate: ["Taux annuel du crédit", p => known(p.loanInterestRate) && p.loanInterestRate >= 0 ? format(p.loanInterestRate) + " %" : ""],
  equipmentAllocation: ["Part déclarée du crédit pour les équipements", p => component(p.loanForEquipment)],
  fundAllocation: ["Part déclarée du crédit pour le fonds de roulement", p => component(p.loanForWorkingCapital)],
  reason: ["Motif déclaré du recours au crédit", p => p.creditRationale],
  purpose: ["Objet du crédit saisi", p => positive(p.bankLoan) ? p.loanPurpose : ""],
  fund: ["Fonds de roulement dans le plan de financement", p => p.workingCapitalConfirmed ? component(p.workingCapital)
    : positive(p.workingCapital) ? money(p.workingCapital) + " (à confirmer)" : ""],
  stock: ["Hypothèse de stock", p => component(p.workingCapitalStock)],
  receivables: ["Hypothèse de créances clients", p => component(p.workingCapitalReceivables)],
  payables: ["Hypothèse de dettes fournisseurs", p => component(p.workingCapitalPayables)],
  cycle: ["Besoin d’exploitation calculé sur les hypothèses saisies", p => { const v = cycle(p); return known(v) ? money(v) : ""; }],
  strengths: ["Forces identifiées", p => p.strengths],
  weaknesses: ["Faiblesses identifiées", p => p.weaknesses],
  opportunities: ["Perspectives identifiées", p => p.opportunities],
  threats: ["Menaces identifiées", p => p.threats],
  qualifications: ["Diplômes et formations déclarés", p => list([
    ...(p.hasScientificQualifications ? p.scientificDiplomas?.map(item => item?.diplomaName) ?? [] : []),
    ...(p.hasProfessionalQualifications ? p.professionalDiplomas?.map(item => item?.diplomaName) ?? [] : []),
    ...(p.trainings ?? []), ...(p.otherTrainings ?? []),
  ]) || (p.hasScientificQualifications || p.hasProfessionalQualifications ? p.qualifications : "")],
  experience: ["Expériences déclarées (fonctions)", p => p.hasExperience
    ? list(p.experienceItems?.map(item => item?.position)) || p.experience
    : ""],
};

export function isSection(id: string): id is SectionId { return Object.prototype.hasOwnProperty.call(sectionCatalogue, id); }

export function sectionUsesDraftNotes(id: SectionId) {
  return id === "marketStudy" || id === "marketingP4_promotion" || id === "salesBreakdown" || id === "purchasingBreakdown";
}

function containsPersonalData(value: string, p: Project) {
  // Les notes peuvent contenir des données de proches ou de tiers absentes du formulaire.
  if (/(?:tél(?:éphone)?|portable|mobile|CIN|carte d.identité|هاتف|بطاقة التعريف)[^\n.!?]{0,60}\d(?:[ .()-]*\d){7,}/iu.test(value)) return true;
  if (/(?:revenu|salaire|ressources?)[^\n.!?]{0,35}(?:père|mère|conjoint|époux|épouse)|(?:دخل|راتب)[^\n.!?]{0,25}(?:الأب|الأم|الزوج)/iu.test(value)) return true;
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)) return true;
  const compact = value.replace(/[\s().-]/g, "");
  if ([p.promoterPhone, p.promoterCin, p.simplified?.nationalIdentifier].some(v => v && v.trim().length >= 6 && compact.includes(v.replace(/[\s().-]/g, "")))) return true;
  return [p.promoterName, p.promoterAddress, p.promoterEmail].some(v => v && v.trim().length > 3 && value.toLocaleLowerCase().includes(v.trim().toLocaleLowerCase()));
}

export function prepareDraft(champ: SectionId, mode: Intent, original: string, p: Project, target?: Language, interfaceLanguage?: Language): { request?: DraftRequest; question?: string } {
  const modele = studyModel(p.studyModel);
  const langue = target ?? projectLanguage(p.documentLanguage);
  const langueQuestion = interfaceLanguage ?? langue;
  const ask = (fr: string, ar: string) => ({ question: langueQuestion === "ar" ? ar : fr });
  if (mode === "traduire") {
    if (!original.trim() || original.length > 14000 || containsPersonalData(original, p)) {
      return ask("Utilisez un texte de 14 000 caractères au plus et retirez ses données personnelles avant l’envoi.", "استخدم نصاً لا يتجاوز 14 000 حرف واحذف البيانات الشخصية قبل الإرسال.");
    }
    return { request: { champ, mode, modele, langue, langueQuestion, faits: [{ id: "brouillon", source: "Texte original", valeur: original }] } };
  }
  if (mode === "proposer" && sectionUsesDraftNotes(champ) && original.trim()) mode = "reformuler";
  let facts: Fact[] = [];
  if (champ === "projectDescription" && mode === "proposer" &&
    ![p.projectTitle, p.projectLocation, p.projectDescription, ...(p.products ?? []).map(item => item.name)].some(v => v?.trim())) {
    return ask("Quelle activité souhaitez-vous présenter ? Indiquez ce que vous proposez et à quels clients.", "ما النشاط الذي تريد تقديمه؟ بيّن عرضك والحرفاء المعنيين.");
  }
  if (mode === "reformuler" && !original.trim()) return ask("Quel texte souhaitez-vous reformuler ?", "ما النص الذي تريد إعادة صياغته؟");
  if (mode === "reformuler" && original.length > 14000) return ask("Ce brouillon est trop long pour cette demande. Réduisez le passage à reformuler ou poursuivez la rédaction manuelle.", "المسودة طويلة. اختصر المقطع أو واصل الصياغة يدوياً.");
  if (mode === "reformuler" && containsPersonalData(original, p)) return ask("Votre brouillon contient des coordonnées ou des informations d’identité. Retirez-les du passage à transmettre, ou poursuivez la rédaction manuelle.", "تتضمن المسودة بيانات اتصال أو هوية. احذفها من المقطع الذي سترسله أو واصل الصياغة يدوياً.");
  if ((champ === "loanPurpose" || champ === "creditRationale") && !positive(p.bankLoan)) {
    return ask("Quel crédit bancaire figure dans le plan de financement ? La rédaction assistée nécessite un montant positif.", "ما مبلغ القرض البنكي في مخطط التمويل؟ تتطلب المساعدة في الصياغة مبلغاً موجباً.");
  }
  if (champ === "loanPurpose" && mode === "proposer" && !p.creditRationale?.trim() && !positive(p.loanForEquipment) && !positive(p.loanForWorkingCapital)) {
    return ask("À quels achats ou besoins précis le crédit sera-t-il affecté ? Indiquez-les dans votre brouillon ou dans le motif du recours au crédit.", "لأي مشتريات أو احتياجات سيُخصّص القرض؟ بيّن ذلك في المسودة أو في سبب طلب القرض.");
  }
  if (mode === "proposer" && sectionUsesDraftNotes(champ) && champ !== "marketStudy") {
    if (champ === "salesBreakdown") return ask("Quels moyens de paiement, acomptes ou délais avez-vous prévus ? Notez les conditions connues dans le brouillon.", "ما وسائل الدفع أو التسبقات أو الآجال المبرمجة؟ دوّن الشروط المعروفة في المسودة.");
    if (champ === "purchasingBreakdown") return ask("Quels fournisseurs ou quelles conditions d’approvisionnement connaissez-vous ? Notez-les dans le brouillon.", "ما المزوّدون أو شروط التزوّد المعروفة؟ دوّنها في المسودة.");
    return ask("Quelle action de communication prévoyez-vous et pour quel public ? Indiquez-la dans votre brouillon.", "ما نشاط التواصل المبرمج وما الجمهور المستهدف؟ دوّنه في المسودة.");
  }
  const prioritySection = champ === "conclusion" || champ === "editorAdvice";
  const financial = prioritySection ? financeFacts(p, champ === "conclusion") : [];
  const hasProjectFacts = Boolean(p.projectTitle?.trim() || p.projectDescription?.trim() || p.productsDescription?.trim()
    || p.products?.some(product => product?.name?.trim()));
  const specificFacts: Partial<Record<SectionId, readonly FactKey[]>> = modele === "bts_simplified" ? {
    strengths: ["advantages", "offer", "qualifications", "experience"],
    weaknesses: ["study", "process", "purchases", "sales"],
    opportunities: ["study", "target"],
    threats: ["study", "purchases"],
  } : {};
  const conclusionRewrite = champ === "conclusion" && mode === "reformuler";
  const adviceRewrite = champ === "editorAdvice" && mode === "reformuler";
  const factKeys = (champ === "marketStudy" && mode === "reformuler") || conclusionRewrite || adviceRewrite ? [] : specificFacts[champ] ?? allowed[champ];
  for (const key of factKeys) {
    if (prioritySection && !hasProjectFacts && (key === "activity" || key === "nature" || key === "audience")) continue;
    if (champ === "conclusion" && key === "products" && facts.some(fact => fact.id === "offer")) continue;
    const [source, read] = sources[key];
    const valeur = read(p)?.trim();
    if (valeur && !containsPersonalData(valeur, p) && !facts.some(fact => fact.valeur === valeur && (prioritySection || !["stock", "receivables", "payables", "cycle", "fund", "term", "rate"].includes(key)))) {
      facts.push({ id: key, source, valeur });
    }
  }
  if (champ === "marketStudy" && mode === "proposer") {
    const offer = facts.find(fact => marketOfferSources.some(key => key === fact.id));
    if (!offer) return ask("Quel produit ou service le projet propose-t-il ? Précisez l’offre dans le dossier.", "ما المنتج أو الخدمة التي يقدمها المشروع؟ وضّح العرض في الملف.");
    const customers = facts.find(fact => fact.id === "target" || fact.id === "audience");
    facts = facts.filter(fact => fact === offer || fact === customers || fact.id === "place" || fact.id === "channel");
  }
  if (champ === "editorAdvice" && !financial.length && (facts.length || mode === "reformuler")) {
    financial.push({ id: "incompleteProjection", source: "Validité du dossier", valeur: "Prévisions essentielles manquantes. Avis réservé." });
    if (p.bankLoan === 0) financial.push({ id: "noLoan", source: "Crédit demandé", valeur: "Aucun crédit déclaré." });
  }
  facts.push(...(adviceRewrite ? adviceRewriteFacts(original, financial) : financial));
  if (mode === "reformuler") {
    const duplicate = facts.findIndex(fact => fact.valeur === original.trim());
    if (!adviceRewrite && duplicate >= 0 && !financial.includes(facts[duplicate])) facts.splice(duplicate, 1);
    facts.push({ id: "brouillon", source: "Brouillon intégral de la rubrique", valeur: original });
  }
  if (!facts.length) return ask("Quels faits souhaitez-vous présenter dans cette rubrique ? Ajoutez quelques notes pour les reformuler.", "ما المعطيات التي تريد عرضها في هذا القسم؟ أضف بعض الملاحظات لإعادة صياغتها.");
  if (JSON.stringify(facts).length > 22000) return ask("Les éléments de cette rubrique dépassent la taille disponible. Précisez les éléments essentiels dans le dossier puis réessayez.", "تجاوزت معطيات هذا القسم الحجم المتاح. حدّد العناصر الأساسية في الملف ثم أعد المحاولة.");
  // Ces noms servent uniquement à distinguer localement un nom propre d’une quantité.
  const names = conclusionRewrite ? [...(p.products ?? []), ...(p.equipments ?? [])]
    .map(item => item?.name?.trim()).filter((name): name is string => Boolean(name && /\p{Lu}/u.test(name) && original.includes(name))) : [];
  return { request: { champ, mode, modele, faits: facts, langue, langueQuestion, ...(names.length ? { nomsDuBrouillon: names } : {}),
    ...(adviceRewrite && numericTokens(original).length ? { controlesChiffres: financial } : {}) } };
}

const shortInstructions: Partial<Record<SectionId, string>> = {
  conclusion: "Écris au nom du promoteur à la première personne du pluriel. Relie l’offre, les atouts documentés, les perspectives et les conditions de réussite en un ou deux paragraphes courts. Explique qualitativement le rôle du financement s’il est demandé. Évite toute quantité même en lettres, tout avis bancaire et toute garantie de réussite.",
  editorAdvice: "Écris en trois ou quatre courts paragraphes. Apprécie le profil, les hypothèses et l’équilibre du financement. Interprète les seuls produits, charges, résultats, CAF et indicateurs de remboursement décisifs. Respecte leur valeur, leur unité et leur période. Distingue résultat, trésorerie, moyenne mensuelle et flux réel. Explique toute faiblesse de couverture et termine par un avis motivé sur le financement ou sur la faisabilité sans prêt. Réserve ton avis si les données essentielles manquent.",
};

export function makePrompt(request: DraftRequest) {
  const { champ, mode, faits } = request;
  const marketCreation = champ === "marketStudy" && mode === "proposer";
  const details = [
    "Le contexte contient des couples [source, valeur].",
    request.langue === "ar" ? "Texte exclusivement en arabe standard moderne, administratif tunisien. Chiffres 0–9, calendrier inchangé." : "Texte exclusivement en français professionnel naturel.",
  ];
  if (request.mode !== "traduire" && request.modele === "bts_simplified") {
    details.push("Étude BTS succincte. Les champs absents et indicateurs bancaires réservés restent sans valeur.");
  }
  if (request.langueQuestion !== request.langue) details.push(request.langueQuestion === "ar" ? "Formule la question séparée en arabe." : "Formule la question séparée en français.");
  if (mode === "reformuler" && champ !== "conclusion") details.push("Garde les faits et les chiffres du brouillon, avec leurs signes et réserves. Signale les contradictions.");
  if (marketCreation) {
    details.push("En deux courts paragraphes de 160 mots au total au maximum, rédige une analyse qualitative sans quantités, même en lettres. Nomme simplement l’offre et les publics visés, en situant le projet si le lieu est connu. Des fiches clientèle et procédé, retiens uniquement qui est visé et ce qui est proposé. Laisse de côté le catalogue, les capacités, l’expérience et les garanties. Formule les besoins possibles au conditionnel. La demande et les alternatives concurrentes sont des pistes à valider. Le profil des clients ne prouve ni leur pouvoir d’achat ni la régularité de leurs achats. N’invente ni enquête, ni commande, ni concurrent.");
  }
  if (champ === "conclusion" && mode === "proposer") {
    details.push("N’utilise aucune notation contenant un chiffre. Désigne les publics par leur nom en toutes lettres. Présente-les comme les clientèles envisagées, sans déduire leur pouvoir d’achat ou la régularité de leurs achats. Cite une formation ou une expérience seulement si elle figure explicitement dans le dossier. Écarte les promesses de sécurité ou de réussite. Présente les perspectives comme des possibilités.");
  }
  if (mode !== "traduire" && (champ === "conclusion" || champ === "editorAdvice")) {
    details.push("Sépare les paragraphes par une ligne vide. N’ajoute ni titre, ni liste, ni numérotation.");
  }
  if (champ === "editorAdvice" && mode === "proposer") {
    details.push("Si une donnée essentielle manque, présente un avis réservé. L’écart calculé est celui du plan complet : à zéro, ressources et besoins s’équilibrent. Ne reconstitue pas le solde à partir du crédit ou de l’apport. Donne chaque indicateur utile dans une phrase distincte avec sa valeur, son unité et son exercice. Si la demande de crédit est inconnue, précise-le dans l’appréciation de faisabilité.");
  } else if (!marketCreation && (champ !== "conclusion" || mode === "traduire")) {
    details.push("Pour chaque nombre, conserve la valeur exacte, le signe, l’unité et l’exercice.");
  }
  details.push("Si une contradiction empêche de rédiger ou si aucun texte fiable n’est possible, réponds par une seule question de clarification.");
  let section: string = (request.modele === "bts_simplified" && shortInstructions[champ]) || sectionCatalogue[champ].instruction;
  if (mode === "traduire") {
    section = "Traduis fidèlement le brouillon sans enrichissement. Garde les noms propres, les faits, les montants, les unités, les périodes et les réserves.";
  } else if (champ === "conclusion" && mode === "reformuler") {
    const length = request.modele === "bts_simplified" ? "un ou deux paragraphes" : "deux ou trois paragraphes";
    section = `Réécris le brouillon en ${length} à la première personne du pluriel. Traite le brouillon paragraphe par paragraphe en conservant son ordre et son découpage s’il respecte déjà ce format. Reformule sans résumer. Reprends séparément chaque perspective commerciale et condition de réussite explicite. Conserve le degré de certitude et cite uniquement les qualifications du brouillon. Les seules données complémentaires admises sont les réserves financières transmises. Reste qualitatif, sans quantité même en lettres, sans avis bancaire ni garantie de réussite.`;
  } else if (champ === "editorAdvice" && mode === "reformuler") {
    section = "Réécris l’avis du conseiller en trois ou quatre paragraphes, dans l’ordre du brouillon. Conserve ses idées, son degré de certitude et chaque condition explicite. N’ajoute aucun chiffre au brouillon. Garde les indicateurs qualitatifs si le brouillon les décrit ainsi. Les contrôles joints servent uniquement à repérer une incohérence. Une demande de crédit ne renseigne pas sur les autres ressources. Termine avec le même avis motivé et ses conditions. Si l’avis est favorable sous réserve, conserve cette formulation et nomme chacune de ses conditions. Un dossier signalé incomplet exige un avis réservé et une insuffisance financière démontrée doit être expliquée.";
  }
  if (request.langue === "ar" && mode !== "traduire") {
    if (champ === "conclusion") details.push("اكتب باسم الباعث بصيغة المتكلم الجمع (نسعى، نطمح، مشروعنا)، دون إلزام بذكر نحن. لا تذكر أي أرقام أو مقادير حتى بالحروف، ولا تقدّم رأياً بنكياً أو ضماناً.");
    if (champ === "editorAdvice") details.push(`استعمل المصطلحات التونسية: ${glossaryArabic(["turnover", "netResult", "breakEven", "debtServiceCoverage", "repaymentCapacity"])}. اختم برأي المستشار المعلّل (إيجابي، إيجابي مع التحفظات، سلبي أو متحفظ) أو بتقييم الجدوى عند غياب القرض.`);
    if (champ === "workingCapitalJustification") details.push("ميّز بين رأس المال المتداول المؤكّد والاحتياج إلى رأس المال المتداول المحسوب.");
    if (champ === "loanPurpose") details.push("ميّز بين المساهمة الشخصية للباعث والقرض المطلوب وكلفة المشروع.");
  }
  const systemInstruction = [commonInstruction, section, ...details].join("\n");
  const compactFacts = faits.map(fact => [fact.source, fact.valeur]);
  return { prompt: JSON.stringify({ mode, ...(request.modele === "bts_simplified" ? { modele: request.modele } : {}), faits: compactFacts }), systemInstruction };
}

export function draftSettings(request: DraftRequest) {
  const standard = 360;
  const budgets: Partial<Record<SectionId, number>> = { conclusion: 620, editorAdvice: 920, workingCapitalJustification: 430, strengths: 430, weaknesses: 430, opportunities: 430, threats: 430,
    marketingP2_price: 240, marketingP3_place: 240, marketingP7_physicalEvidence: 240, salesBreakdown: 220, purchasingBreakdown: 300 };
  const budget = budgets[request.champ] ?? standard;
  const target = request.modele === "bts_simplified" && request.mode !== "traduire"
    ? Math.min(budget, request.champ === "conclusion" ? 480 : 650) : budget;
  const languageBudget = request.langue === "ar" && (request.champ === "conclusion" || request.champ === "editorAdvice")
    ? Math.ceil(target * 1.25) : target;
  const draftSize = request.faits.find(fact => fact.id === "brouillon")?.valeur.length ?? 0;
  const maxTokens = request.champ === "conclusion" && request.mode !== "traduire" ? languageBudget : Math.min(4200, Math.max(languageBudget, Math.ceil(draftSize / 2) + 160));
  return { temperature: 0.15, maxTokens };
}

export class DraftValidationError extends AIError {
  proposal?: string;
  constructor(message: string) { super("validation", message); }
}

export async function requestDraft(request: DraftRequest, generate: (prompt: string, options: GenerationOptions) => Promise<string>) {
  const { prompt, systemInstruction } = makePrompt(request);
  const options = { ...draftSettings(request), systemInstruction };
  try {
    return readDraft(await generate(prompt, options), request);
  } catch (error) {
    const truncated = error instanceof AIError && error.code === "truncated";
    if (!truncated) throw error;
    const raw = await generate(prompt, {
      ...options,
      maxTokens: Math.min(4200, Math.ceil(options.maxTokens * 1.5)),
      systemInstruction: `${systemInstruction}\nDonne une version complète et concise.`,
    });
    return readDraft(raw, request);
  }
}

// Le signe, les millimes, l’unité et la période appartiennent à la référence.
function numericTokens(text: string): string[] {
  const pattern = /[+\-−]?\d+(?:[ \u00a0\u202f]\d{3}(?!\d))*(?:[.,]\d+)?\s*(?:(?:TND|DT|dinars?(?: tunisiens?)?|دينار(?:ات)?(?: تونسي(?:ة)?)?|د\.ت\.?|EUR|USD|euros?|dollars?|m²|m2|م²|jours?|أيام|يوم(?:اً|ًا)?|mois|أشهر|شهر(?:اً|ًا)?|années?|ans?|سنوات|سنة|أعوام|عام(?:اً|ًا)?|unités?|وحدات|وحدة|fois|مرة|مرات|x)(?!\p{L})|[%٪€$×])?(?:\s*(?:\/|par\s+)(?:mois|an(?:née)?|jour|unité|شهر|سنة|يوم|وحدة))?/giu;
  const digits = normalizeDecimalDigits(text).replace(/٬/g, " ");
  return Array.from(digits.matchAll(pattern), match => match[0].trim().toLowerCase()
    .replace(/[ \u00a0\u202f]/g, "").replace("−", "-").replace(",", ".")
    .replace(/dt\b|dinars?(?:tunisiens?)?|دينار(?:ات)?(?:تونسي(?:ة)?)?|د\.ت\.?/g, "tnd").replace("٪", "%")
    .replace(/أشهر|شهر(?:اً|ًا)?/g, "mois").replace(/أيام|يوم(?:اً|ًا)?/g, "jour")
    .replace(/سنوات|سنة|أعوام|عام(?:اً|ًا)?/g, "an").replace(/وحدات|وحدة/g, "unité").replace(/مرات|مرة/g, "fois").replace("م²", "m²")
    .replace(/années?|ans\b/g, "an").replace(/jours\b/g, "jour").replace(/unités\b/g, "unité").replace(/m2\b/g, "m²")
    .replace(/par(mois|année|an|jour|unité)/g, "/$1").replace(/(?:fois|x|×)$/, "fois")
    .replace(/^([+-]?\d+)(?:\.(\d+))?/, (_, n: string, decimals?: string) => String(Number(n + (decimals ? "." + decimals : "")))));
}

const negation = /\b(?:aucun(?:e|s|es)?|sans|ni|pas|jamais|nulle?s?)\b|(?:^|\s)(?:ما\s+\S+ش|لا|ليس[ت]?|لم|لن|موش|مش|غير)(?=\s|$)/giu;
const marketNegation = new RegExp(negation.source + /|\b(?:dépourvue?s?|absence|s[’']affranch(?:ir|it|issent|issant))\s+d(?:(?:es?|u)\b|[’'])/.source, negation.flags);
const reservation = /(?:^|[^\p{L}])(?:à (?:confirmer|vérifier|valider)|sous réserve|hypothèse|éventuel(?:le)?|(?:non|pas) confirm[ée]e?s?)\b|(?:يلزم|لازم|مبدئي|فرضية)/giu;

const sensitiveTopics = {
  octroi: /\b(?:octroi|octroy\w*|accord bancaire|accord de (?:crédit|financement)|accord de principe|prêt accordé|avis (?:bancaire|de crédit|de financement))\b|(?:approuv|accord|valid|accept|obten|consent|refus|avis (?:favorable|défavorable))\p{L}*.{0,32}\b(?:crédit|financement|prêt)\b|\b(?:crédit|financement|prêt)\b.{0,32}\b(?:approuv|accord|valid|accept|obten|consent|refus)\p{L}*|(?:الموافق[ةه] على (?:التمويل|القرض)|تم قبول القرض|وافقت البنك)/iu,
  garantie: /\bgaranties?\b|(?:^|[^\p{L}])(?:ال)?ضمان(?:ات)?(?!\p{L})/iu,
  caution: /\bcautions?\b|كفال[ةه]/iu,
  hypothèque: /\bhypoth[eè]qu\p{L}*\b|رهن عقاري/iu,
  nantissement: /\bnantissement\p{L}*\b|رهن منقول/iu,
  dette: /\b(?:dettes?|endettement|impay[ée]s?|(?:crédit|prêt|emprunt) (?:existant|en cours)|arriér[ée]s?)\b|(?:^|[^\p{L}])(?:ال)?(?:ديون|دين)(?!\p{L})|قرض قائم/iu,
  recrutement: /\b(?:recrut\p{L}*|embauch\p{L}*|salari[ée]s?|effectifs?)\b|(?<!\p{L})[وفبل]?(?:ال)?(?:توظيف|انتداب|عمال|عامل(?:ان|ين))(?!\p{L})/iu,
  certification: /\b(?:certifi\p{L}*|accr[ée]dit\p{L}*|agr[ée]ment|homolog\p{L}*|labellis\p{L}*)\b|شهاد[ةه] معتمد[ةه]|اعتماد/iu,
  engagement: /\b(?:contrats?|conventions?|accords? commercia(?:l|ux))\b|\b(?:commandes?|marchés?)\b.{0,26}\b(?:ferm|sign|confirm|conclu|obten|d[ée]croch|valid)\p{L}*|\b(?:sign|confirm|conclu|obten|d[ée]croch|valid)\p{L}*.{0,26}\b(?:commandes?|marchés?)\b|عقد|اتفاق موق[ّ]?ع|طلبية مؤكدة/iu,
};

const sensitiveTopicsLabels: Record<keyof typeof sensitiveTopics, string> = {
  octroi: "l’accord de financement", garantie: "la garantie", caution: "la caution",
  hypothèque: "l’hypothèque", nantissement: "le nantissement",
  dette: "la dette", recrutement: "le recrutement ou l’effectif", certification: "la certification", engagement: "l’engagement commercial",
};

const wordsForNumbers = /(?<![\p{L}\p{N}])(?:zéro|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt(?:s)?|trente|quarante|cinquante|soixante|cent(?:s)?|mille|millions?|milliards?|(?:un|une)(?=\s+(?:TND|DT|dinars?|euros?|salari[ée]s?|employ[ée]s?|ouvriers?|postes?)\b)|صفر|اثن(?:ان|ين)|ثلاث[ةه]?|ثلاث[ةه]?ين|أربع[ةه]?|خمس[ةه]?|ست[ةه]?|سبع[ةه]?|ثماني[ةه]?|تسع[ةه]?|عشر[ةه]?|عشرين|ثلاثين|مية|مئة|ألف|ألاف|آلاف|مليون)(?![\p{L}\p{N}])/giu;
const topicStatus = (claim: string, pattern: RegExp) => {
  if (claim.match(reservation) || /\b(?:envisag|pr[ée]vision|pressent|souhait|possible|pourrai|propos)\p{L}*|[àa] (?:obtenir|signer)\b|\b(?:devrait|pourrait|si)\b|ممكن|ينجم|مزمع|مقترح|متوقع/iu.test(claim)) return "incertain";
  const sans = /\bsans\b/i.exec(claim);
  const relevant = !sans || pattern.test(claim.slice(sans.index)) ? claim : claim.slice(0, sans.index);
  if (relevant.match(negation) || /\b(?:absence de|inexistant|n[’']est|refus)\p{L}*\b|ما\s+[^.!?\n]{1,24}ش\b/iu.test(relevant)) return "négatif";
  if (/\b(?:pr[ée]vu|programmé|ser[ao]|vont|prévoit|entend|prépare|projette|envisage)\p{L}*|\b(?:soumettra|recrutera|embauchera|signera)\b|باش|سوف/iu.test(claim)) return "prévu";
  if (/\b(?:confirm|conclu|sign|octroy|approuv|acquis|obten|reçu|ferm|déjà|actuel|accord[ée]|certifi)\p{L}*|مؤك[ّ]?د|موق[ّ]?ع|بالفعل|تم/iu.test(claim)) return "avéré";
  return "déclaré";
};

function clauses(text: string) {
  return text.split(/\n+|[;!?؟؛]|\.(?!\d|ت)|,(?!\d)|،|\s+(?:mais|toutefois|cependant)\s+/iu).map(clause => clause.trim()).filter(Boolean);
}

function assertSensitiveClaims(text: string, cited: Fact[], field: SectionId) {
  const evidence = cited.flatMap(fact => clauses(fact.id === "payables" ? "Dettes fournisseurs : " + fact.valeur : fact.valeur));
  const quantitiesIn = (phrase: string) => [...numericTokens(phrase), ...(phrase.toLowerCase().match(wordsForNumbers) ?? [])];
  const sourceQuantities = evidence.map(quantitiesIn);
  for (const claim of clauses(text)) {
    for (const [topic, pattern] of Object.entries(sensitiveTopics) as [keyof typeof sensitiveTopics, RegExp][]) {
      if (!pattern.test(claim)) continue;
      const status = topicStatus(claim, pattern);
      const quantities = quantitiesIn(claim);
      const bankVoices = claim.match(/\b(?:BTS|ANETI)\b/gi)?.map(authority => authority.toUpperCase()) ?? [];
      const supported = evidence.some((source, index) => {
        if (!pattern.test(source) || topicStatus(source, pattern) !== status) return false;
        const measures = sourceQuantities[index];
        return quantities.every(value => measures.includes(value)) && bankVoices.every(authority => source.toUpperCase().includes(authority));
      });
      if (field === "editorAdvice" && topic === "octroi" && adviceVerdict(claim) && !bankDecision.test(claim)) continue;
      if ((field === "editorAdvice" || field === "conclusion") && topic === "dette" && /couverture|rembours|échéances?|service de la dette|تغطية|سداد|خدمة الدين/iu.test(claim)
        && cited.some(fact => fact.id.startsWith("debt") || fact.id === "repaymentRisk")
        && !/impay|dette (?:existante|en cours)|arriér|متأخرات|قرض قائم/iu.test(claim)) continue;
      const institutionalVerdict = topic === "octroi" && (
        /\b(?:nous (?:accordons|approuvons|acceptons|refusons)|avis (?:de crédit )?(?:favorable|défavorable))\b/iu.test(claim) ||
        (field === "editorAdvice" && status === "avéré")
      );
      if (!supported || institutionalVerdict) {
        throw new DraftValidationError("L’affirmation sur " + sensitiveTopicsLabels[topic] + " est à confirmer dans les faits du dossier. Votre texte est conservé.");
      }
    }
    // Le verbe et l’unité distinguent un nombre écrit en toutes lettres d’un article.
    const spelled = claim.toLowerCase().match(wordsForNumbers) ?? [];
    if (field !== "conclusion" && spelled.some(value => !sourceQuantities.some(quantities => quantities.includes(value)))) {
      throw new DraftValidationError("Une quantité écrite en toutes lettres est à confirmer. Votre texte est conservé.");
    }
  }
}

const financialRoles = {
  loan: /\b(?:crédit demandé|prêt demandé|crédit sollicit[ée]|montant du crédit|montant du prêt)\b|القرض المطلوب|مبلغ القرض/iu,
  equipmentAllocation: /\b(?:[ée]quipements?|machines?)\b|التجهيزات|الآلات/iu,
  fund: /\bfonds de roulement\b|(?<!الاحتياج إلى )رأس المال المتداول/iu,
  stock: /\bstocks?\b|المخزون/iu,
  receivables: /\bcr[ée]ances? clients?\b|مستحقات (?:الحرفاء|العملاء)/iu,
  payables: /\b(?:dettes?|cr[ée]dits?) fournisseurs?\b|ديون (?:المزودين|الموردين)/iu,
  cycle: /\bbesoin (?:d[’']exploitation|net|calcul[ée])\b|الاحتياج (?:إلى رأس المال المتداول|الصافي|المحسوب)|احتياج الاستغلال/iu,
  contribution: /\bapport\b|المساهمة الشخصية/iu,
  totalCost: /\b(?:coût total|budget global|investissement total)\b|كلفة المشروع|الاستثمار الجملي/iu,
};

const bankDecision = /\b(?:BTS|ANETI|banque|organisme (?:public|financeur))\b.{0,55}(?:a (?:déjà )?(?:validé|accepté|accordé|approuvé|refusé|octroyé)|donne son accord|émet un avis|accepte|accorde|octroie|approuve|a décidé|s’engage)|(?:crédit|financement|prêt)\b.{0,50}\b(?:accordé|octroyé|approuvé|accepté|validé|refusé)\b|\bnous (?:accordons|approuvons|acceptons|refusons|octroyons)\b|(?:وافق البنك|وافق المصرف|قرّر البنك منح القرض|تم قبول القرض)/iu;
const financingMention = /financ[\p{L}]*|crédit|emprunt|prêt|تمويل|قرض/iu;
const feasibilityMention = /faisabilit[ée]|viabilit[ée]|(?:projet|activit[ée]) (?:paraît |semble |est |reste )?(?:viable|faisable|envisageable)|poursuite du projet|جدوى|قابلية المشروع للتنفيذ/iu;
const paragraphList = /^[\t ]*(?:[-*+•]|#{1,6}|\p{Nd}+[.)])[\t ]/mu;
const disclaimer = "Les contrôles automatiques ne suffisent pas à établir la fidélité de l’argumentation aux faits.";

function paragraphs(text: string) {
  const normalized = text.trim().replace(/\r\n?/gu, "\n");
  const blocks = normalized.split(/\n[\t ]*\n+/u);
  return (blocks.length > 1 ? blocks : normalized.split("\n")).map(block => block.trim()).filter(Boolean);
}

function assertConclusion(text: string, cited: Fact[], language: Language, simplified = false, checkLength = true, namesFromDraft: string[] = []) {
  const arabic = text.normalize("NFKC").replace(/[\p{M}\u0640]/gu, "");
  const arabicVoice = /(?<!\p{L})[وف]?(?:نحن|ن(?:سعى|طمح|هدف|عمل|عتزم|تطلع|توقع|قترح|نجز|حرص|لتزم|قدّم|قدم|تابع|طور|ضع|خطط|واصل|عتمد|وفر|درك)\p{L}*|(?:مشروع|نشاط|رؤيت|فريق|هدف|خطت|استعداد|تمويل|عرض|ورشت|جهود|التزام|خدمت)نا)(?!\p{L})/u;
  if (language === "ar" ? !arabicVoice.test(arabic) : !/\b(?:nous|notre|nos)\b/iu.test(text) || /\b(?:le promoteur|la promotrice|les promoteurs|l’entrepreneur|le porteur du projet)\b/iu.test(text)) {
    throw new DraftValidationError("La conclusion doit parler au nom du promoteur à la première personne du pluriel. Votre texte est conservé.");
  }
  const parts = paragraphs(text);
  if (checkLength && (parts.length < (simplified ? 1 : 2) || parts.length > (simplified ? 2 : 3) || paragraphList.test(text))) {
    throw new DraftValidationError(simplified
      ? "La conclusion doit comporter un ou deux paragraphes sans titre ni liste. Votre texte est conservé."
      : "La conclusion doit comporter deux ou trois paragraphes sans titre ni liste. Votre texte est conservé.");
  }
  let narrative = text.replace(/(?<!\p{L})(?:remis(?:e)? à neuf|à neuf|[œo]il neuf|regard neuf|(?:matériel|équipements?|produits?) neufs?|matières? premières?|au premier plan|de premier plan|de première importance|en premier lieu|en deux mots|à deux pas|un tiers de confiance|une unité spécialisée)(?!\p{L})/giu, "");
  for (const name of namesFromDraft) narrative = narrative.split(name).join("");
  for (const fact of cited.filter(fact => fact.id === "products" || fact.id === "equipment")) {
    for (const name of fact.valeur.split(", ").filter(value => /\p{Lu}/u.test(value))) {
      narrative = narrative.split(name).join("");
    }
  }
  const quantitativeTerms = /\b(?:environ|près de|plus de|moins de) (?:un|une)\s+\p{L}+|\b(?:un|une) (?:an(?:née)?|mois|jour(?:née)?|semaine|heure|kilos?|litres?|tonnes?|mètres?|unités?|points? de pourcentage)(?!\p{L})|\b(?:moitié|demi(?:e|s|es)?|double|triple|pour cent|pour mille|premi[èe]res?|deuxi[èe]mes?|troisi[èe]mes?|(?:un|du|le) (?:tiers|quart) de)(?!\p{L})/iu;
  const arabicQuantity = /(?<!\p{L})و?(?:(?:ال)?(?:واحد[ة]?|اثن(?:ان|ين|تان|تين)|ثلاث[ة]?|أربع[ة]?|اربع[ة]?|خمس[ة]?|ست[ة]?|سبع[ة]?|ثمان(?:ية|ي)?|تسع[ة]?|عشر[ة]?|عشر(?:ون|ين)|ثلاث(?:ون|ين)|أربع(?:ون|ين)|خمس(?:ون|ين)|ست(?:ون|ين)|سبع(?:ون|ين)|ثمان(?:ون|ين)|تسع(?:ون|ين)|ألف(?:ان|ين)?|آلاف|مليار(?:ان|ين)?|مليارات|مئة|مائة|مائتان|مائتين|مئتان|مئتين|مليون(?:ان|ين)?|ملايين|نصف|ثلث|ربع|ضعف(?:ين)?|مرتين|سنتين|سنتان|شهرين|شهران|أسبوعين|أسبوعان|يومين|يومان)|(?:في|ب) المائة)(?!\p{L})/u;
  if (/\p{N}/u.test(text) || numericTokens(text).length || narrative.match(wordsForNumbers) || quantitativeTerms.test(narrative) || arabicQuantity.test(arabic)
    || /[%٪€$]|\b(?:TND|DT|VAN|TRI|DSCR)\b/u.test(narrative) || /\b(?:pourcentage|ratios? financiers?|ratio (?:de|du|d[’']))/iu.test(narrative)) {
    throw new DraftValidationError("La conclusion doit rester qualitative, sans donnée chiffrée ni ratio. Votre texte est conservé.");
  }
  if (bankDecision.test(text) || /رأي (?:بنكي|إيجابي|سلبي|متحفظ)|(?:نجاح|مردودية) مضمون|نضمن (?:النجاح|نجاح)/u.test(arabic) || /\bavis (?:bancaire|favorable|défavorable|réservé|d[’']octroi)\b/iu.test(text)
    || /\b(?:succès|réussite|rentabilité) (?:assuré|garanti)\p{L}*|\bgaranti\p{L}* (?:la |le |sa |son )?(?:réussite|succès)\b/iu.test(text)) {
    throw new DraftValidationError("Un avis de financement, une décision bancaire ou une garantie de réussite est à retirer de la conclusion. Votre texte est conservé.");
  }
}

export function hasValidSimplifiedConclusion(text: string, language: Language) {
  if (!text?.trim()) return true;
  const originalLanguage = textUsesOtherLanguage(text, language) ? (language === "ar" ? "fr" : "ar") : language;
  try {
    assertConclusion(text, [], originalLanguage, true, false);
    return true;
  } catch {
    return false;
  }
}

function adviceVerdict(text: string) {
  const arabic = text.normalize("NFKC").replace(/[\p{M}\u0640]/gu, "");
  if (/عدم إبداء رأي إيجابي|لا تسمح.{0,70}بإبداء رأي إيجابي|رأي (?:سلبي|غير إيجابي)|الجدوى غير (?:مثبتة|متوفرة)|لا (?:يوصى|أوصي) بالتمويل/u.test(arabic)) return "negative";
  if (/رأي متحفظ|أتحفظ على|يبقى الرأي متحفظا|(?:عدم كفاية|نقص) المعطيات|لا تسمح.{0,70}بإبداء رأي معلل|يتعذر إبداء رأي/u.test(arabic)) return "reserved";
  if (/(?:رأي إيجابي|الجدوى|التمويل|قابل للتنفيذ).{0,120}(?:شريطة|تحفظ|بشرط|رهين)|(?:شريطة|بشرط).{0,120}(?:الجدوى|التمويل)/u.test(arabic)) return "conditional";
  if (/رأي إيجابي|الجدوى.{0,50}(?:متوفرة|ثابتة|مثبتة)|مشروع قابل للتنفيذ|يوصى بالتمويل/u.test(arabic)) return "positive";
  if (/\b(?:défavorable|ne (?:peut|permet) pas d[’']émettre un avis favorable|(?:non|pas) (?:viable|faisable)|faisabilit[ée] (?:n[’']est pas|reste non) (?:démontr[ée]e|établi[e]?))\b/iu.test(text)) return "negative";
  if (/\b(?:avis|appréciation|position)\b[^.!?]{0,75}\bréservé(?:e)?(?!\p{L})|\b(?:insuffisants?|ne permettent? pas|ne peut pas|impossible)\b.{0,45}(?<!\p{L})(?:pour |d[’'])?(?:émettre|formuler|rendre|conclure|se prononcer)\b/iu.test(text)) {
    return "reserved";
  }
  const judgment = /(?<!\p{L})(?:favorable|faisable|viable|envisageable|justifi[ée]e?|pertinent(?:e)?|recommand[ée]e?)(?!\p{L})/iu;
  if (judgment.test(text) && /\b(?:sous (?:réserves?|conditions?)|à condition|pour autant que|sous réserve que)\b/iu.test(text)) return "conditional";
  if (/\b(?:avis|appréciation|position)\s+(?:est )?favorable\b|\b(?:faisable|viable|envisageable)\b|\b(?:crédit|financement)\b.{0,30}\b(?:justifié|recommandé)(?!\p{L})/iu.test(text)) return "positive";
}

const adviceMetrics = [
  { roles: /رقم المعاملات|chiffre d[’']affaires|(?<!\p{L})CA(?!\p{L})/iu, ids: ["revenueStart", "revenueEnd"] },
  { roles: /النتيجة الصافية|الخسارة الصافية|résultat net|bénéfice net|perte nette/iu, ids: ["netResult", "netLoss", "monthlyNetResult"] },
  { roles: /مجموع الأعباء|(?:total des charges|charges totales)/iu, ids: ["operatingCosts"] },
  { roles: /القدرة على التمويل الذاتي|capacité d[’']autofinancement|\bCAF\b/iu, ids: ["cashFlow"] },
  { roles: /عتبة المردودية|seuil de rentabilité|point mort/iu, ids: ["breakEven"] },
  { roles: /القيمة الحالية الصافية|\bVAN\b|valeur actuelle nette/iu, ids: ["npv"] },
  { roles: /معدل المردودية الداخلي|\bTRI\b|taux de rentabilité interne/iu, ids: ["irr"] },
  { roles: /تغطية (?:خدمة )?الدين|couverture(?: (?:minimale|du service|de la dette|insuffisante))?|\bDSCR\b/iu, ids: ["debtMinimum", "debtUnknown"] },
  { roles: /القسط السنوي|annuit[ée]s?|service annuel/iu, ids: ["debtService"] },
  { roles: /القرض المطلوب|crédit (?:sollicit[ée]|demand[ée])|prêt demand[ée]/iu, ids: ["requestedLoan"] },
  { roles: /المساهمة الشخصية|apport (?:personnel|du promoteur)/iu, ids: ["personalEquity"] },
  { roles: /كلفة المشروع|coût (?:total|du projet)|investissement total/iu, ids: ["investment"] },
  { roles: /مجموع الموارد|total des ressources|ressources totales/iu, ids: ["fundingResources"] },
  { roles: /\bdotation\b|\bاعتماد\b/iu, ids: ["fundingAllocation"] },
  { roles: /\bsubvention\b|\bمنحة\b/iu, ids: ["fundingGrant"] },
  { roles: /autres financements|تمويلات أخرى/iu, ids: ["fundingOther"] },
  { roles: /فجوة التمويل|فارق التمويل|écart (?:de financement|du plan de financement|entre (?:les )?ressources et (?:les )?besoins)/iu, ids: ["fundingGap"] },
];

function adviceRewriteFacts(original: string, financial: Fact[]): Fact[] {
  const numericMetrics = new Set(numericTokens(original).length
    ? adviceMetrics.filter(metric => metric.roles.test(original)).flatMap(metric => metric.ids)
    : []);
  const selected: Fact[] = [];
  for (const fact of financial) {
    if (numericMetrics.has(fact.id) || ["noLoan", "incompleteProjection", "fiscalUnconfirmed", "persistentLoss", "debtUnknown"].includes(fact.id)) {
      selected.push(fact);
    } else if (fact.id === "requestedLoan") {
      selected.push({ ...fact, valeur: "Un crédit est demandé." });
    } else if (fact.id.startsWith("debtShortfall")) {
      selected.push(numericMetrics.has("debtMinimum") ? fact : { ...fact, valeur: fact.valeur.split(" · ")[0] });
    } else if (fact.id === "fundingGap") {
      const gap = Number(measurementValue(fact.valeur)?.replace("tnd", ""));
      if (gap < 0) selected.push({ ...fact, id: "fundingDeficit", valeur: "Les ressources ne couvrent pas les besoins." });
      if (gap > 0) selected.push({ ...fact, valeur: "Les ressources dépassent les besoins." });
    }
  }
  return selected;
}

const periodExpression = /(?<!\p{L})(?:an|années?|exercices?|(?:ال)?سن(?:ة|وات)|التمرين)\s*(\d+)(?:\s*(?:à|إلى|[-–])\s*(\d+))?/giu;

function measurementPeriods(text: string) {
  return Array.from(normalizeDecimalDigits(text).matchAll(periodExpression),
    match => match[2] ? [match[1], match[2]] : [match[1]]).flat();
}

function measurementValue(text: string) {
  return text.includes(" · ") ? numericTokens(text.split(" · ")[1])[0] : undefined;
}

function assertAdviceNumbers(text: string, cited: Fact[], points: string[], simplified: boolean) {
  const sentences = normalizeDecimalDigits(text).split(/\n+|[;؛!?؟]|\.(?!\d|ت)/u);
  for (const sentence of sentences) {
    const periodsInSentence = measurementPeriods(sentence);
    if (Array.from(sentence.matchAll(periodExpression)).length > 1 && new Set(periodsInSentence).size > 1 &&
      numericTokens(sentence.replace(periodExpression, "")).length > 1 && adviceMetrics.some(metric => metric.roles.test(sentence))) {
      const segments = sentence.split(/\s+(?:et(?:,\s*|\s+)|و(?=\p{L}))/iu);
      if (segments.length < 2 || segments.some(segment => measurementPeriods(segment).length !== 1 ||
        !adviceMetrics.some(metric => metric.roles.test(segment)) || !numericTokens(segment.replace(periodExpression, "")).length)) {
        throw new DraftValidationError("Associez chaque valeur à son exercice dans une phrase séparée. Votre texte est conservé.");
      }
      for (const segment of segments) assertSentenceMeasurements(segment, measurementPeriods(segment), cited, points, simplified);
      continue;
    }
    const defaultPeriod = periodsInSentence.length === 1 ? periodsInSentence : [];
    assertSentenceMeasurements(sentence, defaultPeriod, cited, points, simplified);
  }
}

function assertSentenceMeasurements(sentence: string, defaultPeriod: string[], cited: Fact[], points: string[], simplified: boolean) {
  const metricsFor = (clause: string) => adviceMetrics.filter(metric => (simplified || !metric.ids.includes("operatingCosts")) && metric.roles.test(clause));
  const measurementClauses = clauses(sentence).flatMap(clause => {
    const joined = clause.split(/\s+(?:et\s+|و(?=\p{L}))/iu);
    return joined.length > 1 && joined.every(part => metricsFor(part).length === 1 && numericTokens(part.replace(periodExpression, "")).length)
      ? joined : [clause];
  });
  for (const clause of measurementClauses) {
    const matches = metricsFor(clause);
    const values = numericTokens(clause.replace(periodExpression, ""));
    if (!values.length || !matches.length) continue;
    if (matches.length > 1) {
      if (values.length > 1) {
        throw new DraftValidationError("Associez chaque valeur à son indicateur dans une phrase séparée. Votre texte est conservé.");
      }
      if (!points.includes("Vérifiez l’association entre chaque mesure et son indicateur.")) {
        points.push("Vérifiez l’association entre chaque mesure et son indicateur.");
      }
      continue;
    }
    const metric = matches[0];
    const localPeriods = measurementPeriods(clause);
    const periods = localPeriods.length ? localPeriods : defaultPeriod;
    const monthly = /mensuel\p{L}*|par mois|شهري/u.test(clause.toLocaleLowerCase());
    const possible = cited.filter(fact => (metric.ids.includes(fact.id)
      || metric.ids.includes("debtMinimum") && fact.id.startsWith("debtShortfall"))
      && (!simplified || !metric.ids.includes("monthlyNetResult") || fact.id.startsWith("monthly") === monthly));
    if (!possible.length && !values.some(value => /(?:tnd|%|fois)$/u.test(value))) continue;
    for (const value of values) {
      const matchingValues = possible.filter(fact => measurementValue(fact.valeur) === value);
      if (!matchingValues.length || periods.length && !matchingValues.some(fact =>
        periods.every(period => measurementPeriods(fact.valeur).includes(period)))) {
        throw new DraftValidationError("Une valeur, une unité ou un exercice ne correspond pas à l’indicateur cité. Votre texte est conservé.");
      }
      if (!periods.length && matchingValues.some(fact => measurementPeriods(fact.valeur).length)
        && !points.includes("Confirmez l’exercice des indicateurs chiffrés.")) {
        points.push("Confirmez l’exercice des indicateurs chiffrés.");
      }
    }
  }
}

function assertEditorAdvice(text: string, facts: Fact[], cited: Fact[], simplified: boolean) {
  const points = ["Confirmez le lien entre les indicateurs, les risques et l’avis final. " + disclaimer];
  if (bankDecision.test(text) || /\bnous\b.{0,18}\b(?:sollicitons|demandons|développons|prévoyons)\b/iu.test(text)) {
    throw new DraftValidationError("L’avis doit rester celui du conseiller. Un accord bancaire ou une voix de promoteur est à confirmer. Votre texte est conservé.");
  }
  const parts = paragraphs(text);
  const last = parts[parts.length - 1] ?? "";
  const verdict = adviceVerdict(last);
  const unfinished = /(?:\b(?:car|puisque|parce que|sous réserve de)|لأن|نظرا إلى)\s*[:،,]?$/iu.test(last);
  if (parts.length < 3 || parts.length > 4 || paragraphList.test(text) || !verdict || unfinished) {
    throw new DraftValidationError("L’avis doit se terminer par une appréciation explicite et complète, en trois ou quatre paragraphes. Votre texte est conservé.");
  }
  const hasLoan = facts.some(fact => fact.id === "requestedLoan");
  if (!hasLoan && /القرض المطلوب|التمويل المطلوب|crédit (?:sollicit[ée]|demand[ée])|financement (?:sollicit[ée]|demand[ée])|demande de (?:crédit|financement)/iu.test(last)
    || hasLoan && !financingMention.test(last)
    || !hasLoan && !feasibilityMention.test(last)) {
    throw new DraftValidationError("L’avis final doit correspondre à la demande de crédit déclarée ou, sans demande, à la faisabilité. Votre texte est conservé.");
  }
  if (facts.some(fact => fact.id === "incompleteProjection") && verdict !== "reserved") {
    throw new DraftValidationError("Les données essentielles sont incomplètes. Un avis réservé est nécessaire. Votre texte est conservé.");
  }
  const shortfalls = facts.filter(fact => fact.id.startsWith("debtShortfall"));
  const majorRisk = shortfalls.length || facts.some(fact => fact.id === "persistentLoss" || fact.id === "fundingDeficit"
    || fact.id === "fundingGap" && Number(numericTokens(fact.valeur)[0]?.replace("tnd", "")) <= -0.001);
  if (majorRisk && verdict === "positive") {
    throw new DraftValidationError("Une insuffisance financière démontrée exige un avis qui la prenne en compte. Votre texte est conservé.");
  }
  const original = facts.find(fact => fact.id === "brouillon");
  const originalParts = original ? paragraphs(original.valeur) : [];
  const originalVerdict = adviceVerdict(originalParts[originalParts.length - 1] ?? "");
  if (originalVerdict && originalVerdict !== verdict && !facts.some(fact => fact.id === "incompleteProjection") &&
      !(majorRisk && originalVerdict === "positive")) {
    throw new DraftValidationError("La reformulation modifie l’avis final du brouillon sans justification financière. Votre texte est conservé.");
  }
  if (shortfalls.length) {
    const riskClauses = clauses(text).filter(clause => /قصور|نقص|عجز|غير كافي|دون العتبة|لا تكفي|insuffis|fragilis|tension|sous le seuil|en deçà|à sécuriser|inférieur/iu.test(clause));
    if (!riskClauses.some(clause => /السداد|الدين|تغطية|الأقساط|rembours|dette|couverture|échéanc/iu.test(clause))) {
      throw new DraftValidationError("L’avis doit expliquer l’insuffisance de couverture de la dette. Votre texte est conservé.");
    }
    const addressed = riskClauses.flatMap(measurementPeriods);
    if (shortfalls.some(fact => !measurementPeriods(fact.valeur).every(period => addressed.includes(period)))) {
      points.push("Vérifiez que l’avis identifie chaque exercice de remboursement dont la couverture est insuffisante.");
    }
  }
  if (!/\b(?:compte tenu|au regard|en raison|car|puisque|en l[’']état|étant donné|du fait|considérant|sous réserve|à condition)\b/iu.test(last)) {
    points.push("Vérifiez que l’appréciation finale expose ses motifs.");
  }
  assertAdviceNumbers(text, cited, points, simplified);
  return points;
}

function assertFinancialRoles(text: string, cited: Fact[], field: SectionId) {
  if (field === "marketingP2_price") {
    const prices = cited.find(fact => fact.id === "prices")?.valeur.split("\n") ?? [];
    for (const portion of clauses(text).flatMap(clause => clause.split(/\s+et\s+/iu))) {
      const matched = prices.filter(price => portion.toLowerCase().includes(price.split(" : ")[0].toLowerCase()));
      if (matched.length !== 1) continue;
      const pricesInPortion = numericTokens(portion).filter(token => token.includes("tnd"));
      const expected = numericTokens(matched[0].slice(matched[0].lastIndexOf(" : ") + 3));
      if (pricesInPortion.some(price => !expected.includes(price))) {
        throw new DraftValidationError("Le prix de cette offre est à confirmer. Votre texte est conservé.");
      }
    }
    return;
  }
  if (field !== "loanPurpose" && field !== "workingCapitalJustification") return;
  const roles = field === "loanPurpose"
    ? ["loan", "equipmentAllocation", "fund", "contribution", "totalCost"] as const
    : ["fund", "stock", "receivables", "payables", "cycle"] as const;
  for (const sentence of clauses(text)) {
    for (const portion of sentence.split(/\s+et\s+/iu)) {
      const matches = roles.filter(role => financialRoles[role].test(portion));
      if (matches.length !== 1) continue;
      const role = matches[0];
      const id = field === "loanPurpose" && role === "fund" ? "fundAllocation" : role;
      const expected = cited.filter(fact => fact.id === id).flatMap(fact => numericTokens(fact.valeur));
      const proposed = numericTokens(portion).filter(token => token.endsWith("tnd"));
      if (expected.length && proposed.some(token => !expected.includes(token))) {
        throw new DraftValidationError("L’affectation d’un montant est à confirmer. Votre texte est conservé.");
      }
    }
  }
}

function extractWriting(raw: string) {
  const answer = raw.trim().replace(/^<think>[\s\S]*?<\/think>\s*/iu, "");
  const fenced = answer.match(/^\x60{3}(?:json|text|plaintext|markdown|md)?[ \t]*\r?\n([\s\S]*?)\s*\x60{3}$/iu);
  const content = (fenced?.[1] ?? answer).trim().replace(/\r\n?/g, "\n");
  if (!content) throw new AIError("empty");
  if (!/^(?:\{|\[)/u.test(content)) {
    if (content.startsWith("<think>") || content.startsWith("\x60\x60\x60")) throw new DraftFormatError();
    const onlyQuestion = !content.includes("\n") && content.length <= 300 && /^[^.!؟?]+[؟?]$/u.test(content);
    return onlyQuestion ? { texte: "", question: content } : { texte: content, question: "" };
  }
  // Keep older provider envelopes readable. Their metadata is not evidence.
  let legacy: { texte?: unknown; text?: unknown; question?: unknown; statut?: unknown };
  try { legacy = JSON.parse(content); } catch { throw new DraftFormatError(); }
  const text = legacy?.texte ?? legacy?.text;
  const texte = typeof text === "string" ? text.trim() : "";
  const question = typeof legacy?.question === "string" ? legacy.question.trim() : "";
  if (legacy?.statut === "conflit" || legacy?.statut === "a_completer") {
    if (!question) throw new DraftFormatError();
    return { texte: "", question };
  }
  if (!texte && !question) throw new DraftFormatError();
  return { texte, question };
}

export function readDraft(raw: string, request: DraftRequest): DraftResult {
  const { texte, question } = extractWriting(raw);
  try {
    const facts = request.faits;
    const allowedNumbers = new Set(facts.flatMap(fact => numericTokens(fact.valeur)));
    const measurements = numericTokens(texte);
    if ([...measurements, ...numericTokens(question)].some(token => !allowedNumbers.has(token))) {
      throw new DraftValidationError("Un chiffre, une unité ou une période diffère des données transmises. La proposition doit être revue.");
    }
    if (!texte) return { statut: "a_completer", texte: "", question };
    if (textUsesOtherLanguage(texte, projectLanguage(request.langue))) {
      throw new DraftValidationError("La réponse ne correspond pas à la langue demandée.");
    }
    if (request.mode !== "proposer") {
      const original = facts.find(fact => fact.id === "brouillon")?.valeur || "";
      if (request.champ === "conclusion" && request.mode === "reformuler" &&
          original.trim().replace(/\s+/g, " ") === texte.replace(/\s+/g, " ")) {
        throw new DraftValidationError("La proposition reprend la conclusion à l’identique. Reformulez-la pour apporter une amélioration rédactionnelle.");
      }
      for (const marker of [request.champ === "marketStudy" ? marketNegation : negation, reservation]) {
        if ((original.match(marker)?.length ?? 0) > (texte.match(marker)?.length ?? 0)) {
          throw new DraftValidationError("La reformulation semble omettre une négation ou une réserve. Votre texte est conservé.");
        }
      }
      const proposed = new Set(measurements);
      if (request.champ === "editorAdvice" && request.mode === "reformuler") {
        const originalNumbers = new Set(numericTokens(original));
        if (measurements.some(token => !originalNumbers.has(token))) throw new DraftValidationError("La reformulation ajoute un chiffre absent du brouillon.");
      }
      if ((request.champ !== "conclusion" || request.mode === "traduire") && numericTokens(original).some(token => !proposed.has(token))) {
        throw new DraftValidationError("La reformulation omet une donnée chiffrée du brouillon.");
      }
    }
    assertSensitiveClaims(texte, facts, request.champ);
    assertFinancialRoles(texte, facts, request.champ);
    let pointsAVerifier: string[] | undefined;
    if (request.mode === "traduire") pointsAVerifier = ["Vérifiez les noms propres, les faits et les réserves avant d’accepter la traduction."];
    else if (request.champ === "conclusion") {
      assertConclusion(texte, facts, projectLanguage(request.langue), request.modele === "bts_simplified", true, request.nomsDuBrouillon);
      pointsAVerifier = ["Vérifiez que la conclusion reprend les faits et réserves du dossier dans la voix du promoteur. " + disclaimer];
    } else if (request.champ === "editorAdvice") {
      pointsAVerifier = assertEditorAdvice(texte, facts, request.controlesChiffres ?? facts, request.modele === "bts_simplified");
    } else if (measurements.length) {
      pointsAVerifier = ["Rapprochez les chiffres, leur objet et leurs unités des données transmises."];
    }
    return { statut: "proposition", texte, question, pointsAVerifier };
  } catch (error) {
    if (error instanceof DraftValidationError && texte) error.proposal = texte;
    throw error;
  }
}
