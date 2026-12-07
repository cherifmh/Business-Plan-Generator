import { aiManager, hasAIConsent } from "@/lib/ai/manager";
import {
  SELECTABLE_AMORTIZATION_CATEGORIES,
} from "@/data/amortizationCategories";

/**
 * Classification automatique d'un équipement dans le barème du
 * Décret n° 2008-492 du 25 février 2008.
 *
 * Les noms reconnus sont classés localement. Les autres libellés peuvent être
 * soumis au service sélectionné avec l’accord du promoteur pour cet usage.
 */

export type EquipmentClassificationSource = "ai" | "heuristic";

export interface EquipmentClassification {
  categoryId: string;
  source: EquipmentClassificationSource;
  confidence: number;
}

/* ───────────────────────────── Classifieur local ───────────────────────────── */

const normalizeText = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Réduit un mot à sa racine approximative (pluriels simples). */
const stem = (word: string): string =>
  word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;

const containsKeyword = (words: string[], keyword: string): boolean => {
  const keywordWords = normalizeText(keyword).split(" ").filter(Boolean);
  if (keywordWords.length === 0) return false;
  const stems = words.map(stem);
  const keywordStems = keywordWords.map(stem);

  for (let start = 0; start <= stems.length - keywordStems.length; start++) {
    let matched = true;
    for (let offset = 0; offset < keywordStems.length; offset++) {
      if (stems[start + offset] !== keywordStems[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
};

/**
 * Règles ordonnées : la première correspondance l'emporte. Les termes les plus
 * spécifiques sont placés avant les termes génériques (« machine à laver »
 * avant « machine »).
 */
const LOCAL_RULES: Array<{ categoryId: string; keywords: string[] }> = [
  {
    categoryId: "IV.1.g",
    keywords: [
      "ordinateur", "pc", "laptop", "portable", "serveur", "imprimante", "scanner",
      "logiciel", "ecran", "moniteur", "clavier", "souris", "routeur", "switch",
      "reseau", "photocopieur", "copieur", "onduleur", "tablette", "gps",
      "caisse enregistreuse", "terminal de paiement", "tpe", "video projecteur",
      "projecteur", "nas", "disque dur", "camera de surveillance",
    ],
  },
  { categoryId: "V.2", keywords: ["vaisselle", "assiette", "couvert", "verre", "tasse"] },
  { categoryId: "V.4", keywords: ["linge", "draps", "serviette", "lingerie"] },
  { categoryId: "V.3", keywords: ["tapis", "rideau", "decor", "decoration", "lustre"] },
  { categoryId: "V.5", keywords: ["chaise longue", "parasol", "transat"] },
  {
    categoryId: "V.1",
    keywords: [
      "cuisine", "cuisinier", "four", "friteuse", "hotte", "plancha", "laverie",
      "buanderie", "machine a laver", "seche linge", "lave vaisselle", "marmite",
    ],
  },
  {
    categoryId: "IV.1.c",
    keywords: [
      "frigo", "refrigerateur", "congelateur", "chambre froide", "climatiseur",
      "climatisation", "chauffage", "chaudiere", "vitrine refrigeree",
    ],
  },
  { categoryId: "IV.1.d", keywords: ["ascenseur", "monte charge", "escalier mecanique"] },
  { categoryId: "IV.1.e", keywords: ["silo", "bac de stockage", "cuve de stockage"] },
  { categoryId: "IV.1.i", keywords: ["rayonnage", "rack", "racking", "palettier"] },
  { categoryId: "IV.1.j", keywords: ["conteneur", "container"] },
  { categoryId: "IV.1.k", keywords: ["citerne", "fut", "tonneau", "bidon"] },
  {
    categoryId: "IV.1.h",
    keywords: [
      "mobilier", "bureau", "chaise", "table", "armoire", "etagere", "meuble",
      "fauteuil", "banc", "placard", "comptoir", "cloison",
    ],
  },
  {
    categoryId: "IV.5.a",
    keywords: [
      "vehicule", "voiture", "camion", "camionnette", "fourgon", "moto", "scooter",
      "bus", "autocar", "remorque", "pick up", "tracteur routier", "utilitaire",
    ],
  },
  {
    categoryId: "IV.6.a",
    keywords: [
      "bulldozer", "betonniere", "pelle", "excavatrice", "grue", "compacteur",
      "dumper", "foreuse", "pervibrateur", "treuil", "polisseuse", "travaux publics",
      "chantier", "engin",
    ],
  },
  {
    categoryId: "IV.1.a",
    keywords: [
      "machine", "materiel industriel", "equipement industriel", "presse",
      "compresseur", "convoyeur", "ligne de production", "production", "usine",
      "tour", "fraiseuse", "perceuse", "poste a souder", "soudure", "moulin",
      "broyeur", "malaxeur", "extrudeuse", "injection", "automate", "robot",
    ],
  },
  {
    categoryId: "IV.7.a",
    keywords: ["transformateur", "poste de transformation", "ligne electrique", "compteur electrique"],
  },
  { categoryId: "IV.4.a", keywords: ["bateau", "navire", "yacht", "embarcation"] },
  { categoryId: "IV.3.a", keywords: ["avion", "aircraft"] },
  { categoryId: "IV.2.a", keywords: ["locomotive", "wagon", "train"] },
  { categoryId: "III.1", keywords: ["construction legere", "hangar", "kiosque", "abri"] },
  {
    categoryId: "III.2",
    keywords: [
      "construction", "batiment", "local", "immobilier", "amenagement",
      "amenagements", "travaux", "renovation", "extension",
    ],
  },
  { categoryId: "II.1", keywords: ["brevet", "marque", "developpement"] },
  {
    categoryId: "I.1",
    keywords: [
      "frais preliminaire", "frais d etablissement", "frais de constitution",
      "etude de marche", "licence", "autorisation",
    ],
  },
  { categoryId: "VI.1", keywords: ["tracteur agricole"] },
  { categoryId: "VI.2", keywords: ["materiel agricole", "motoculteur", "charru", "moissonneuse", "semoir"] },
  { categoryId: "VI.3", keywords: ["animal", "vache", "chevre", "mouton", "poulet", "cheptel", "ruche"] },
  { categoryId: "VI.4.a", keywords: ["olivier"] },
  { categoryId: "VI.4.e", keywords: ["agrume", "oranger", "citronnier"] },
  { categoryId: "VI.4.d", keywords: ["palmier"] },
  { categoryId: "VI.6", keywords: ["puits"] },
  { categoryId: "VI.7", keywords: ["arrosage", "goutte a goutte", "irrigation", "pompe agricole"] },
];

const VALID_CATEGORY_IDS = new Set(
  SELECTABLE_AMORTIZATION_CATEGORIES.map((category) => category.id)
);

/** Classification purement locale, sans appel réseau. */
export const classifyEquipmentLocally = (
  name: string
): EquipmentClassification | null => {
  const words = normalizeText(name).split(" ").filter(Boolean);
  if (words.length === 0) return null;

  for (const rule of LOCAL_RULES) {
    if (!VALID_CATEGORY_IDS.has(rule.categoryId)) continue;
    if (rule.keywords.some((keyword) => containsKeyword(words, keyword))) {
      return { categoryId: rule.categoryId, source: "heuristic", confidence: 0.7 };
    }
  }
  return null;
};

/* ─────────────────────────────── Classifieur IA ─────────────────────────────── */

const AI_SYSTEM_INSTRUCTION = [
  "Tu es un expert-comptable tunisien chargé de classer une immobilisation dans le barème du Décret n° 2008-492 du 25 février 2008.",
  "Réponds UNIQUEMENT par un objet JSON de la forme {\"categoryId\":\"IV.1.g\"}.",
  "N'invente aucun identifiant : utilise exclusivement la liste fournie.",
  "Si aucune catégorie ne correspond, réponds {\"categoryId\":null}.",
].join("\n");

const CATEGORY_PROMPT_LIST = SELECTABLE_AMORTIZATION_CATEGORIES.map(
  (category) => `- ${category.id} : ${category.label}`
).join("\n");

const parseAiCategory = (response: string): string | null => {
  const cleaned = response.trim().replace(/^<think>[\s\S]*?<\/think>\s*/iu, "").replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, "");
  try {
    const parsed = JSON.parse(cleaned);
    if (typeof parsed?.categoryId === "string" && VALID_CATEGORY_IDS.has(parsed.categoryId)) {
      return parsed.categoryId;
    }
  } catch {
    // Fallback recovery if model wrapped JSON in prose or returned malformed JSON.
  }
  const keyMatch = cleaned.match(/"categoryId"\s*:\s*"([^"]+)"/i);
  if (keyMatch && VALID_CATEGORY_IDS.has(keyMatch[1])) return keyMatch[1];
  const bareMatch = cleaned.match(/\b((?:I|II|III|IV|V|VI)\.\d+(?:\.[a-z])?)\b/);
  return bareMatch && VALID_CATEGORY_IDS.has(bareMatch[1]) ? bareMatch[1] : null;
};
const classifyWithAI = async (
  name: string
): Promise<EquipmentClassification | null> => {
  const provider = aiManager.getProviderId();

  const prompt = [
    `Équipement ou immobilisation à classer : « ${name} »`,
    "",
    "Catégories autorisées (identifiant et libellé) :",
    CATEGORY_PROMPT_LIST,
    "",
    'Réponds uniquement avec le JSON : {"categoryId":"..."}',
  ].join("\n");

  const response = await aiManager.generateSection(prompt, {
    maxTokens: 512,
    provider, purpose: "equipment",
    temperature: 0,
    responseFormat: "json",
    taskComplexity: "structured",
    systemInstruction: AI_SYSTEM_INSTRUCTION,
  });

  const categoryId = parseAiCategory(response);
  if (!categoryId) return null;

  return { categoryId, source: "ai", confidence: 0.9 };
};

/* ────────────────────────────────── API ────────────────────────────────── */

/**
 * Au-delà de ce délai, on n'attend plus l'IA : la classification locale prend
 * le relais pour ne pas bloquer la saisie. Puter.js peut ouvrir une fenêtre
 * d'authentification, d'où un contrôle de session préalable.
 */
const AI_TIMEOUT_MS = 6000;
const PUTER_AUTH_TIMEOUT_MS = 1500;

const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });

const isPuterSignedIn = async (): Promise<boolean> => {
  if (typeof window === "undefined") return false;
  const puter = (
    window as unknown as {
      puter?: { auth?: { isSignedIn?: () => boolean | Promise<boolean> } };
    }
  ).puter;
  if (!puter?.auth?.isSignedIn) return false;
  try {
    const value = puter.auth.isSignedIn();
    if (typeof value === "boolean") return value;
    return await withTimeout(Promise.resolve(value), PUTER_AUTH_TIMEOUT_MS, false);
  } catch {
    return false;
  }
};

const classificationCache = new Map<string, EquipmentClassification | null>();

/**
 * Détecte la catégorie localement et, sur autorisation, avec le service choisi,
 * sinon le classifieur local. Le résultat est mis en cache par libellé.
 */
export const classifyEquipment = async (
  name: string
): Promise<EquipmentClassification | null> => {
  const trimmed = name.trim();
  if (!trimmed) return null;

  const cacheKey = normalizeText(trimmed);
  if (classificationCache.has(cacheKey)) {
    return classificationCache.get(cacheKey) ?? null;
  }

  let result = classifyEquipmentLocally(trimmed);
  const provider = aiManager.getProviderId();
  if (!result && aiManager.isReady() && hasAIConsent(provider, "equipment")) {
    const canUseAi = provider !== "puter" || await isPuterSignedIn();
    if (canUseAi && provider === aiManager.getProviderId()) {
      result = await withTimeout(classifyWithAI(trimmed), AI_TIMEOUT_MS, null);
    }
  }
  // Cache uniquement les résultats exploitables : un nom inconnu doit pouvoir
  // être reclassé après correction du libellé par l'utilisateur.
  if (result) classificationCache.set(cacheKey, result);
  return result;
};

/** Vide le cache (utile si le fournisseur IA change). */
export const clearEquipmentClassificationCache = (): void => {
  classificationCache.clear();
};
