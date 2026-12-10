import { studyModel } from "@/data/projectModel";
import type { BusinessPlanData, StudyModel } from "@/types/businessPlan";
import { commonInstruction, sectionCatalogue, type SectionId } from "./sectionCatalogue";
import { financeFacts, format, money, type Fact } from "./sectionFinance";
import { AIError, type GenerationOptions } from "./types";

type Project = Partial<BusinessPlanData>;
import { normalizeDecimalDigits, projectLanguage, type Language } from "../../i18n/language";
import { glossaryArabic } from "../../i18n/glossary";

export type Intent = "proposer" | "reformuler" | "traduire";
export type { Fact } from "./sectionFinance";
export interface DraftRequest { champ: SectionId; mode: Intent; faits: Fact[]; modele?: StudyModel; langue?: Language; langueQuestion?: Language; nomsDuBrouillon?: string[]; controlesChiffres?: Fact[] }
export interface DraftResult {
  statut: "proposition" | "a_completer";
  texte: string;
  question: string;
  pointsAVerifier?: string[];
  truncated?: boolean;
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
  facts.push(...financial);
  if (mode === "reformuler") {
    const duplicate = facts.findIndex(fact => fact.valeur === original.trim());
    if (duplicate >= 0 && !financial.includes(facts[duplicate])) facts.splice(duplicate, 1);
    facts.push({ id: "brouillon", source: "Brouillon intégral de la rubrique", valeur: original });
  }
  if (!facts.length) return ask("Quels faits souhaitez-vous présenter dans cette rubrique ? Ajoutez quelques notes pour les reformuler.", "ما المعطيات التي تريد عرضها في هذا القسم؟ أضف بعض الملاحظات لإعادة صياغتها.");
  if (JSON.stringify(facts).length > 22000) return ask("Les éléments de cette rubrique dépassent la taille disponible. Précisez les éléments essentiels dans le dossier puis réessayez.", "تجاوزت معطيات هذا القسم الحجم المتاح. حدّد العناصر الأساسية في الملف ثم أعد المحاولة.");
  return { request: { champ, mode, modele, faits: facts, langue, langueQuestion } };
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
    details.push("Si une donnée essentielle manque, présente un avis réservé. À écart calculé nul, les ressources couvrent les besoins du plan complet. Ne reconstitue pas le solde à partir du crédit ou de l’apport. Si la demande de crédit est inconnue, précise-le dans l’appréciation de faisabilité.");
    details.push("Interprète au plus six indicateurs chiffrés décisifs, hors exercices de couverture insuffisante à expliquer. Pour chaque valeur retenue, conserve sans arrondir le signe, l’unité et l’exercice. Si l’échéancier est exploitable, distingue les conditions inscrites au dossier de leur confirmation future. Une couverture prévisionnelle ne garantit pas le remboursement.");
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
  const isRewrite = request.mode === "reformuler" || request.mode === "traduire";
  const complexSection = request.champ === "marketStudy" || request.champ === "loanPurpose"
    || request.champ === "creditRationale" || request.champ === "workingCapitalJustification"
    || request.champ === "conclusion";

  let base: number;
  if (request.champ === "editorAdvice") {
    base = 4096;
  } else if (isRewrite) {
    base = 1024;
  } else if (complexSection) {
    base = 3072;
  } else {
    base = 2048;
  }

  const languageBudget = request.langue === "ar" ? Math.ceil(base * 1.25) : base;
  const draftSize = request.faits.find(fact => fact.id === "brouillon")?.valeur.length ?? 0;
  const maxTokens = Math.min(6144, Math.max(languageBudget, Math.ceil(draftSize / 2) + 512));
  const taskComplexity = request.champ === "editorAdvice" || (request.mode === "proposer" && complexSection)
    ? "complex" as const
    : "simple" as const;
  return { temperature: 0.15, maxTokens, taskComplexity };
}

export async function requestDraft(
  request: DraftRequest,
  generate: (prompt: string, options: GenerationOptions) => Promise<string>,
  wasTruncated?: () => boolean,
) {
  const { prompt, systemInstruction } = makePrompt(request);
  const { taskComplexity, ...settings } = draftSettings(request);
  const options: GenerationOptions = {
    ...settings,
    taskComplexity,
    systemInstruction,
    ...(request.champ === "conclusion" && request.mode === "proposer" && { puterReasoningEffort: "none" as const }),
    ...(request.champ === "editorAdvice" && request.mode === "proposer" && { puterTask: "editorAdvice" as const }),
  };
  const raw = await generate(prompt, options);
  return readDraft(raw, request, { truncated: wasTruncated?.() });
}

// Extraction légère des nombres pour émettre des avertissements non bloquants.
function numericValues(text: string): string[] {
  const digits = normalizeDecimalDigits(text).replace(/٬/g, " ");
  const pattern = /[+\-−]?\d+(?:[ \u00a0\u202f]\d{3}(?!\d))*(?:[.,]\d+)?/gu;
  return Array.from(digits.matchAll(pattern), match => {
    const raw = match[0].replace(/[ \u00a0\u202f]/g, "").replace("−", "-").replace(",", ".");
    const num = Number(raw);
    return Number.isFinite(num) ? String(num) : raw;
  });
}

const bankDecision = /\b(?:BTS|ANETI|banque|organisme (?:public|financeur))\b.{0,55}(?:a (?:déjà )?(?:validé|accepté|accordé|approuvé|refusé|octroyé)|donne son accord|émet un avis|accepte|accorde|octroie|approuve|a décidé|s’engage)|(?:crédit|financement|prêt)\b.{0,50}\b(?:accordé|octroyé|approuvé|accepté|validé|refusé)\b|\bnous (?:accordons|approuvons|acceptons|refusons|octroyons)\b|(?:وافق البنك|وافق المصرف|قرّر البنك منح القرض|تم قبول القرض)/iu;
const disclaimer = "Relisez la proposition et rapprochez-la des faits du dossier avant validation.";

export function hasValidSimplifiedConclusion(text: string, language: Language) {
  if (!text?.trim()) return true;
  const arabic = text.normalize("NFKC").replace(/[\p{M}\u0640]/gu, "");
  const arabicVoice = /(?<!\p{L})[وف]?(?:نحن|ن(?:سعى|طمح|هدف|عمل|عتزم|تطلع|توقع|قترح|نجز|حرص|لتزم|قدّم|قدم|تابع|طور|ضع|خطط|واصل|عتمد|وفر|درك)\p{L}*|(?:مشروع|نشاط|رؤيت|فريق|هدف|خطت|استعداد|تمويل|عرض|ورشت|جهود|التزام|خدمت)نا)(?!\p{L})/u;
  const isArabic = language === "ar" || /[\u0600-\u06FF]/u.test(text);
  if (isArabic ? !arabicVoice.test(arabic) : !/\b(?:nous|notre|nos)\b/iu.test(text) || /\b(?:le promoteur|la promotrice|les promoteurs|l’entrepreneur|le porteur du projet)\b/iu.test(text)) {
    return false;
  }
  if (/\p{N}/u.test(text) || /[%٪€$]|\b(?:TND|DT|VAN|TRI|DSCR)\b/u.test(text)) return false;
  if (bankDecision.test(text) || /رأي (?:بنكي|إيجابي|سلبي|متحفظ)/u.test(arabic) || /\bavis (?:bancaire|favorable|défavorable|réservé|d[’']octroi)\b/iu.test(text)) return false;
  return true;
}

function sanitizeOutput(text: string): string {
  // Supprime uniquement les caractères de contrôle non imprimables.
  return text.replace(/[\t\n\r]|(\p{Cc})/gu, (match, ctrl: string | undefined) => (ctrl ? "" : match)).trim();
}

function unescapeJsonFragment(value: string): string {
  return value
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "")
    .replace(/\\t/g, " ")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\")
    .trim();
}

function extractWriting(raw: string): { texte: string; question: string } {
  const answer = sanitizeOutput(raw).replace(/^<think>[\s\S]*?<\/think>\s*/iu, "");
  const fenced = answer.match(/^\x60{3}(?:json|text|plaintext|markdown|md)?[ \t]*\r?\n([\s\S]*?)(?:\s*\x60{3})?$/iu);
  const content = (fenced?.[1] ?? answer).trim().replace(/\r\n?/g, "\n");
  if (!content) throw new AIError("empty");

  if (!/^(?:\{|\[)/u.test(content)) {
    if (/^<think>/i.test(content)) throw new AIError("format");
    const onlyQuestion = !content.includes("\n") && content.length <= 220 && /^[^.!؟?]+[؟?]$/u.test(content);
    return onlyQuestion ? { texte: "", question: content } : { texte: content, question: "" };
  }

  // Enveloppes JSON héritées : lecture tolérante avec récupération textuelle si le JSON est tronqué ou mal formé.
  try {
    const legacy = JSON.parse(content) as { texte?: unknown; text?: unknown; question?: unknown; statut?: unknown };
    const text = legacy?.texte ?? legacy?.text;
    const texte = typeof text === "string" ? sanitizeOutput(text) : "";
    const question = typeof legacy?.question === "string" ? sanitizeOutput(legacy.question) : "";
    if ((legacy?.statut === "conflit" || legacy?.statut === "a_completer") && question && !texte) {
      return { texte: "", question };
    }
    if (texte) return { texte, question };
    if (question) return { texte: "", question };
  } catch {
    const recoveredField = content.match(/"(?:texte|text)"\s*:\s*"((?:\\.|[^"\\])*)"?/i);
    if (recoveredField?.[1]) {
      const recovered = sanitizeOutput(unescapeJsonFragment(recoveredField[1]));
      if (recovered) return { texte: recovered, question: "" };
    }
    const recoveredQuestion = content.match(/"question"\s*:\s*"((?:\\.|[^"\\])*)"?/i);
    if (recoveredQuestion?.[1]) {
      const question = sanitizeOutput(unescapeJsonFragment(recoveredQuestion[1]));
      if (question) return { texte: "", question };
    }
    // Texte libre accidentellement préfixé d'une accolade sans structure JSON exploitable.
    const plainFallback = content.replace(/^[{[\s]+|[}\]\s]+$/g, "").trim();
    if (plainFallback && !/^"(?:statut|texte|text|question|faitsUtilises)"\s*:/i.test(plainFallback)) {
      return { texte: plainFallback, question: "" };
    }
  }
  throw new AIError("format");
}

export function readDraft(raw: string, request: DraftRequest, options: { truncated?: boolean } = {}): DraftResult {
  const { texte, question } = extractWriting(raw);
  if (!texte) return { statut: "a_completer", texte: "", question };

  const pointsAVerifier: string[] = [];

  if (request.mode === "traduire") {
    pointsAVerifier.push("Vérifiez les noms propres, les faits et les réserves avant d’accepter la traduction.");
    return { statut: "proposition", texte, question, pointsAVerifier, ...(options.truncated ? { truncated: true } : {}) };
  }

  const allowedNumbers = new Set(request.faits.flatMap(fact => numericValues(fact.valeur)));
  const proposedNumbers = numericValues(texte);
  const unknownNumbers = proposedNumbers.some(value => !allowedNumbers.has(value));

  if (request.champ === "conclusion") {
    pointsAVerifier.push("Vérifiez que la conclusion reprend les faits et réserves du dossier dans la voix du promoteur. " + disclaimer);
    if (/\p{N}/u.test(texte) || /[%٪€$]|\b(?:TND|DT|VAN|TRI|DSCR)\b/u.test(texte)) {
      pointsAVerifier.push("La conclusion contient des chiffres ou ratios : vérifiez s’il convient de les retirer avant l’export.");
    }
    if (bankDecision.test(texte)) {
      pointsAVerifier.push("Vérifiez qu’aucune décision bancaire définitive n’est prêtée à l’établissement financier.");
    }
  } else if (request.champ === "editorAdvice") {
    pointsAVerifier.push("Confirmez le lien entre les indicateurs, les risques et l’avis final. " + disclaimer);
    if (unknownNumbers) {
      pointsAVerifier.push("Certains chiffres proposés ne figurent pas tels quels dans les données transmises : vérifiez-les avant d’accepter.");
    }
    if (bankDecision.test(texte)) {
      pointsAVerifier.push("Vérifiez que l’avis reste celui du conseiller et non une décision bancaire acquise.");
    }
  } else if (proposedNumbers.length > 0) {
    pointsAVerifier.push(unknownNumbers
      ? "Certains chiffres diffèrent des données transmises : vérifiez-les avant d’accepter."
      : "Rapprochez les chiffres, leur objet et leurs unités des données transmises.");
  }

  return {
    statut: "proposition",
    texte,
    question,
    ...(pointsAVerifier.length ? { pointsAVerifier } : {}),
    ...(options.truncated ? { truncated: true } : {}),
  };
}
