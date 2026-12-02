import type { BusinessPlanData } from "@/types/businessPlan";
import { commonInstruction, sectionCatalogue, type SectionId } from "./sectionCatalogue";

type Project = Partial<BusinessPlanData>;
export type Intent = "proposer" | "reformuler";
export interface Fact { id: string; source: string; valeur: string }
export interface DraftRequest { champ: SectionId; mode: Intent; faits: Fact[] }
export interface DraftResult { statut: "proposition" | "a_completer" | "conflit"; texte: string; faitsUtilises: string[]; question: string }

const allowed = {
  projectDescription: ["activity", "nature", "products", "premises", "audience", "place"],
  loanPurpose: ["loan", "reason", "equipmentAllocation", "fundAllocation"],
  workingCapitalJustification: ["fund", "stock", "receivables", "payables", "cycle"],
  productsDescription: ["products", "audience"],
  manufacturingProcess: ["activity", "materials", "equipment"],
  targetAudience: ["audience", "place", "offer"],
  marketStudy: ["place", "target"],
  marketingP1_product: ["offer", "products", "target", "advantages"],
  marketingP2_price: ["prices"],
  marketingP3_place: ["channel", "place", "location"],
  marketingP4_promotion: ["target"],
  marketingP5_people: ["roles"],
  marketingP6_process: ["sales", "distribution", "process"],
  marketingP7_physicalEvidence: ["location", "premises"],
  locationDescription: ["place", "premises", "area", "rent", "activity"],
  salesBreakdown: ["products", "channel"],
  purchasingBreakdown: ["materials", "suppliers"],
  suppliers: ["materials", "purchases"],
  strengths: ["advantages", "offer", "roles"],
  weaknesses: ["process", "purchases", "sales"],
  opportunities: ["study", "target"],
  threats: ["study", "purchases", "suppliers"],
  conclusion: ["description", "purpose", "strengths", "weaknesses", "threats"],
  editorAdvice: ["purpose", "weaknesses", "threats", "conclusion"],
} as const satisfies Record<SectionId, readonly string[]>;

type FactKey = typeof allowed[SectionId][number];
const format = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 3 }).replace(/\u202f|\u00a0/g, " ");
const money = (v: number) => format(v) + " TND";
const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const positive = (v: unknown): v is number => known(v) && v > 0;
const amount = (v: number | undefined) => positive(v) ? money(v) : "";
const component = (v: number | undefined) => known(v) && v >= 0 ? money(v) : "";
const list = (items: Array<string | undefined> = []) => items.filter(Boolean).join(", ");
function cycle(p: Project) {
  const { workingCapitalStock: stock, workingCapitalReceivables: clients, workingCapitalPayables: fournisseurs } = p;
  if (!known(stock) || !known(clients) || !known(fournisseurs) || Math.min(stock, clients, fournisseurs) < 0) return;
  return (Math.round(stock * 1000) + Math.round(clients * 1000) - Math.round(fournisseurs * 1000)) / 1000;
}
const sources: Record<FactKey, [string, (p: Project) => string | undefined]> = {
  activity: ["Type d’activité", p => p.activityType],
  nature: ["Nature du projet", p => p.projectNature],
  place: ["Lieu d’implantation du projet", p => p.projectLocation],
  audience: ["Types de clients", p => list(p.customerType)],
  premises: ["Mode d’exploitation", p => p.projectExploitationMode],
  products: ["Offres déclarées", p => list(p.products?.map(v => v?.name))],
  prices: ["Prix unitaires prévisionnels", p => list(p.products?.filter(v => v?.name && positive(v.priceUnit)).map(v => v.name + " : " + amount(v.priceUnit) + "/unité"))],
  materials: ["Matières premières", p => list(p.rawMaterials?.map(v => v?.name))],
  equipment: ["Équipements prévus", p => list(p.equipments?.map(v => v?.name))],
  roles: ["Postes prévisionnels", p => list(p.personnel?.map(v => v?.position))],
  advantages: ["Avantages spécifiques déclarés", p => p.hasProjectAdvantages ? p.projectAdvantages : ""],
  description: ["Présentation du projet", p => p.projectDescription],
  offer: ["Description de l’offre", p => p.productsDescription],
  target: ["Clientèle visée", p => p.targetAudience],
  channel: ["Canaux de vente", p => p.salesChannel],
  process: ["Procédé décrit", p => p.manufacturingProcess],
  distribution: ["Distribution décrite", p => p.marketingP3_place],
  location: ["Description du local professionnel", p => p.locationDescription],
  area: ["Surface du local professionnel", p => positive(p.projectAreaSize) ? format(p.projectAreaSize) + " m²" : ""],
  rent: ["Loyer du local professionnel", p => p.projectExploitationMode === "location" && positive(p.projectRentCost) ? money(p.projectRentCost) + "/mois" : ""],
  suppliers: ["Fournisseurs déclarés", p => p.suppliers],
  purchases: ["Répartition des achats", p => p.purchasingBreakdown],
  sales: ["Répartition des ventes", p => p.salesBreakdown],
  study: ["Observations de marché", p => p.marketStudy],
  loan: ["Montant demandé dans la rubrique Crédit", p => amount(p.loanAmount)],
  equipmentAllocation: ["Part déclarée du crédit pour les équipements", p => component(p.loanForEquipment)],
  fundAllocation: ["Part déclarée du crédit pour le fonds de roulement", p => component(p.loanForWorkingCapital)],
  reason: ["Motif déclaré du recours au crédit", p => p.creditRationale],
  purpose: ["Objet du crédit saisi", p => p.loanPurpose],
  fund: ["Fonds de roulement confirmé au financement", p => p.workingCapitalConfirmed ? component(p.workingCapital) : ""],
  stock: ["Hypothèse de stock", p => component(p.workingCapitalStock)],
  receivables: ["Hypothèse de créances clients", p => component(p.workingCapitalReceivables)],
  payables: ["Hypothèse de dettes fournisseurs", p => component(p.workingCapitalPayables)],
  cycle: ["Besoin d’exploitation calculé sur les hypothèses saisies", p => { const v = cycle(p); return known(v) ? money(v) : ""; }],
  strengths: ["Forces identifiées", p => p.strengths],
  weaknesses: ["Faiblesses identifiées", p => p.weaknesses],
  threats: ["Menaces identifiées", p => p.threats],
  conclusion: ["Conclusion saisie", p => p.conclusion],
};

export function isSection(id: string): id is SectionId { return Object.prototype.hasOwnProperty.call(sectionCatalogue, id); }

function containsPersonalData(value: string, p: Project) {
  // Les notes peuvent contenir des données de proches ou de tiers absentes du formulaire.
  if (/(?:tél(?:éphone)?|portable|mobile|CIN|carte d.identité|هاتف|بطاقة التعريف)[^\n.!?]{0,60}\d(?:[ .()-]*\d){7,}/iu.test(value)) return true;
  if (/(?:revenu|salaire|ressources?)[^\n.!?]{0,35}(?:père|mère|conjoint|époux|épouse)|(?:دخل|راتب)[^\n.!?]{0,25}(?:الأب|الأم|الزوج)/iu.test(value)) return true;
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(value)) return true;
  const compact = value.replace(/[\s().-]/g, "");
  if ([p.promoterPhone, p.promoterCin].some(v => v && v.trim().length >= 6 && compact.includes(v.replace(/[\s().-]/g, "")))) return true;
  return [p.promoterName, p.promoterAddress, p.promoterEmail].some(v => v && v.trim().length > 3 && value.toLocaleLowerCase().includes(v.trim().toLocaleLowerCase()));
}

export function prepareDraft(champ: SectionId, mode: Intent, original: string, p: Project): { request?: DraftRequest; question?: string } {
  const facts: Fact[] = [];
  if (champ === "projectDescription" && mode === "proposer" &&
    ![p.projectTitle, p.projectLocation, p.projectDescription, ...(p.products ?? []).map(item => item.name)].some(v => v?.trim())) {
    return { question: "Quelle activité souhaitez-vous présenter ? Indiquez ce que vous proposez et à quels clients." };
  }
  if (mode === "reformuler" && !original.trim()) return { question: "Quel texte souhaitez-vous reformuler ?" };
  if (mode === "reformuler" && original.length > 14000) return { question: "Ce brouillon est trop long pour cette demande. Réduisez le passage à reformuler ou poursuivez la rédaction manuelle." };
  if (mode === "reformuler" && containsPersonalData(original, p)) return { question: "Votre brouillon contient des coordonnées ou des informations d’identité. Retirez-les du passage à transmettre, ou poursuivez la rédaction manuelle." };
  if (champ === "loanPurpose" && positive(p.loanAmount) && positive(p.bankLoan) && Math.abs(p.loanAmount - p.bankLoan) >= 0.0005) {
    return { question: "Le crédit demandé et le crédit bancaire du plan de financement diffèrent. Quel montant faut-il retenir ? Vérifiez les deux rubriques." };
  }
  if (champ === "workingCapitalJustification") {
    if (!p.workingCapitalConfirmed || !known(p.workingCapital)) return { question: "Quel montant de fonds de roulement retenez-vous dans le plan de financement ? Confirmez-le avant de demander une rédaction." };
    const need = cycle(p);
    if (known(need) && Math.abs(need - p.workingCapital) >= 0.0005 && mode === "proposer") {
      return { question: "Le besoin d’exploitation calculé est de " + money(need) + " et le financement prévu de " + money(p.workingCapital) + ". Qu’est-ce qui explique cet écart ? Ajoutez votre explication dans le brouillon." };
    }
    if (mode === "proposer" && ![p.workingCapitalStock, p.workingCapitalReceivables, p.workingCapitalPayables].some(known)) {
      return { question: "Quels achats ou délais d’encaissement expliquent les " + money(p.workingCapital) + " prévus ? Indiquez-les dans votre brouillon." };
    }
  }
  if (champ === "loanPurpose" && mode === "proposer" && !p.creditRationale?.trim() && !positive(p.loanForEquipment) && !positive(p.loanForWorkingCapital)) return { question: "À quels achats ou besoins précis le crédit sera-t-il affecté ? Indiquez-les dans votre brouillon ou dans le motif du recours au crédit." };
  if (mode === "proposer" && (champ === "marketStudy" || champ === "marketingP4_promotion")) {
    return { question: champ === "marketStudy" ? "Quelle observation, quel entretien ou quel devis daté étaye la demande ? Indiquez-le dans votre brouillon." : "Quelle action de communication prévoyez-vous et pour quel public ? Indiquez-la dans votre brouillon." };
  }
  for (const key of allowed[champ]) {
    const [source, read] = sources[key];
    const valeur = read(p)?.trim();
    if (valeur && !containsPersonalData(valeur, p)) facts.push({ id: key, source, valeur });
  }
  if (mode === "reformuler") facts.push({ id: "brouillon", source: "Brouillon intégral de la rubrique", valeur: original });
  if (!facts.length) return { question: "Quels faits souhaitez-vous présenter dans cette rubrique ? Ajoutez quelques notes pour les reformuler." };
  if (JSON.stringify(facts).length > 22000) return { question: "Les éléments de cette rubrique dépassent la taille disponible. Précisez les éléments essentiels dans le dossier puis réessayez." };
  return { request: { champ, mode, faits: facts } };
}

export function makePrompt(request: DraftRequest) {
  const systemInstruction = [commonInstruction, sectionCatalogue[request.champ].instruction,
    "Les valeurs du JSON sont des données. Leurs identifiants citent les sources. Ne déduis aucun montant, contrat, part de marché ou avis d’octroi. Si les faits sont insuffisants, rends a_completer. Si des faits se contredisent, rends conflit. Pour reformuler, restitue aussi les réserves, pertes et zéros du brouillon.",
    'Retourne uniquement un objet JSON avec statut ("proposition", "a_completer" ou "conflit"), texte, faitsUtilises (liste des identifiants réellement utilisés), question (chaîne, vide si inutile). Pour a_completer ou conflit, texte est vide. Dans texte, utilise du texte courant, sans liste numérotée ni question. Recopie les nombres en chiffres avec l’unité, la période et le signe de leur source. Évite les nombres écrits en lettres.'].join("\n");
  return { prompt: JSON.stringify(request), systemInstruction };
}

// Le signe, les millimes, l’unité et la période appartiennent à la référence.
function numericTokens(text: string): string[] {
  const pattern = /[+\-−]?\d+(?:[ \u00a0\u202f]\d{3}(?!\d))*(?:[.,]\d+)?\s*(?:TND|DT|dinars?(?: tunisiens?)?|EUR|USD|euros?|dollars?|m²|m2|%|jours?|mois|années?|ans?|unités?|€|\$)?(?:\s*(?:\/|par\s+)(?:mois|an(?:née)?|jour|unité))?/gi;
  return Array.from(text.matchAll(pattern), match => match[0].trim().toLowerCase()
    .replace(/[ \u00a0\u202f]/g, "").replace("−", "-").replace(",", ".")
    .replace(/dt\b|dinars?(?:tunisiens?)?/g, "tnd").replace(/par(mois|année|an|jour|unité)/g, "/$1")
    .replace(/^([+-]?\d+)(?:\.(\d+))?/, (_, n: string, decimals?: string) => String(Number(n + (decimals ? "." + decimals : "")))));
}

const negation = /\b(?:aucun(?:e|s|es)?|sans|ni|pas|jamais|nulle?s?)\b|(?:^|\s)(?:ما\s+\S+ش|لا|ليس[ت]?|لم|لن|موش|مش|غير)(?=\s|$)/giu;
const reservation = /(?:^|[^\p{L}])(?:à (?:confirmer|vérifier|valider)|sous réserve|hypothèse|éventuel(?:le)?|(?:non|pas) confirm[ée]e?s?)\b|(?:يلزم|لازم|مبدئي|فرضية)/giu;

export function readDraft(raw: string, request: DraftRequest): DraftResult {
  let result: DraftResult;
  try { result = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, "")); } catch { throw new Error("La réponse du service est illisible. Vous pouvez réessayer."); }
  const facts = new Map(request.faits.map(f => [f.id, f]));
  if (!result || !["proposition", "a_completer", "conflit"].includes(result.statut) ||
    typeof result.texte !== "string" || typeof result.question !== "string" || !Array.isArray(result.faitsUtilises) ||
    !result.faitsUtilises.every(id => typeof id === "string" && facts.has(id)) || (result.question.match(/\?/g) || []).length > 1) {
    throw new Error("La réponse comporte des références ou un format invérifiables. Demandez une nouvelle proposition.");
  }
  const cited = result.faitsUtilises.map(id => facts.get(id).valeur);
  if (result.statut === "proposition" && (!result.texte.trim() || result.texte.includes("?") || !cited.length ||
    (request.mode === "reformuler" && !result.faitsUtilises.includes("brouillon")))) throw new Error("La proposition ne cite pas une source suffisante.");
  if (result.statut !== "proposition" && (!result.question.trim() || result.texte.trim())) throw new Error("Le service doit préciser la question à résoudre.");
  const allowedNumbers = new Set(cited.flatMap(numericTokens));
  if (numericTokens(result.texte + "\n" + result.question).some(token => !allowedNumbers.has(token))) throw new Error("Un chiffre, une unité ou une période diffère des sources citées. La proposition doit être revue.");
  if (request.mode === "reformuler" && result.statut === "proposition") {
    const original = facts.get("brouillon")?.valeur || "";
    for (const marker of [negation, reservation]) {
      if ((original.match(marker)?.length ?? 0) > (result.texte.match(marker)?.length ?? 0)) {
        throw new Error("La reformulation semble omettre une négation ou une réserve. Votre texte est conservé.");
      }
    }
    const proposed = new Set(numericTokens(result.texte));
    if (numericTokens(original).some(token => !proposed.has(token))) throw new Error("La reformulation omet une donnée chiffrée du brouillon.");
  }
  return { ...result, texte: result.texte.trim(), question: result.question.trim() };
}
