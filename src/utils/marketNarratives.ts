export const marketNarrativeFields = [
  "marketStudy", "targetAudience", "productsDescription", "marketingP2_price", "marketingP3_place",
  "marketingP4_promotion", "marketingP5_people", "manufacturingProcess", "marketingP7_physicalEvidence",
  "locationDescription", "salesBreakdown", "purchasingBreakdown",
] as const;

export type MarketNarrativeField = typeof marketNarrativeFields[number];
export const legacyMarketFields = {
  marketingP1_product: "productsDescription",
  marketingP6_process: "manufacturingProcess",
  suppliers: "purchasingBreakdown",
} as const satisfies Record<string, MarketNarrativeField>;

const paragraphs = (text: string) => text.trim().split(/\r?\n(?:[^\S\r\n]*\r?\n)+/).filter(Boolean);
const comparable = (text: string) => text.trim().normalize("NFC").replace(/\s+/g, " ");

export function mergeMarketText(first = "", second = "") {
  if (!first.trim()) return second;
  if (!second.trim() || comparable(first) === comparable(second)) return first;
  const seen = new Set(paragraphs(first).map(comparable));
  const extra = paragraphs(second).filter(part => {
    const normalized = comparable(part);
    if (seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
  return extra.length ? [first, ...extra].join("\n\n") : first;
}

const strategyLabels: Record<string, MarketNarrativeField> = {
  p1: "productsDescription", produit: "productsDescription", "offre": "productsDescription", "المنتج": "productsDescription",
  p2: "marketingP2_price", prix: "marketingP2_price", "politique tarifaire": "marketingP2_price", "السياسة السعرية": "marketingP2_price",
  p3: "marketingP3_place", distribution: "marketingP3_place", "canaux de distribution": "marketingP3_place", "التوزيع": "marketingP3_place",
  p4: "marketingP4_promotion", communication: "marketingP4_promotion", prospection: "marketingP4_promotion", "التواصل": "marketingP4_promotion",
  p5: "marketingP5_people", personnel: "marketingP5_people", "relation client": "marketingP5_people", "العلاقة مع الحرفاء": "marketingP5_people",
  p6: "manufacturingProcess", processus: "manufacturingProcess", "processus de production": "manufacturingProcess", "مراحل الإنتاج": "manufacturingProcess",
  p7: "marketingP7_physicalEvidence", "preuve physique": "marketingP7_physicalEvidence", "preuves tangibles": "marketingP7_physicalEvidence", "الأدلة المادية": "marketingP7_physicalEvidence",
};

function strategyField(label: string) {
  const name = label.trim().toLowerCase();
  const numbered = /^(p[1-7])(?:\s*[·•—–-]\s*|\s+)(.+)$/u.exec(name);
  const title = numbered?.[2] ?? name;
  if (!Object.prototype.hasOwnProperty.call(strategyLabels, title)) return undefined;
  const field = strategyLabels[title];
  return !numbered || strategyLabels[numbered[1]] === field ? field : undefined;
}

export function readLegacyStrategy(text: string, add: (field: MarketNarrativeField, value: string) => void) {
  const remaining: string[] = [];
  for (const paragraph of paragraphs(text)) {
    const lines = paragraph.split(/\r?\n/);
    const entries = lines.map(line => {
      const match = /^\s*([^:：]+)[:：]\s*(\S.*)$/.exec(line);
      return match && { field: strategyField(match[1]), value: match[2] };
    });
    // Keep mixed paragraphs intact when the scope of a label is uncertain.
    if (entries.some(entry => !entry?.field)) {
      remaining.push(paragraph);
      continue;
    }
    for (const { field, value } of entries) add(field, value);
  }
  return remaining.reduce(mergeMarketText, "");
}
