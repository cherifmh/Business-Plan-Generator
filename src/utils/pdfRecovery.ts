import type { BusinessPlanData } from "@/types/businessPlan";

interface PdfField {
  key: keyof BusinessPlanData | "workingCapitalJustification";
  label: string;
  terms: string[];
  kind?: "amount" | "paragraph";
}

export const pdfFields: PdfField[] = [
  { key: "projectTitle", label: "Titre du projet", terms: ["Titre du projet", "Nom du projet"] },
  { key: "promoterName", label: "Nom du promoteur", terms: ["Nom et prénom", "Nom du promoteur", "Nom prénom"] },
  { key: "projectLocation", label: "Lieu d’implantation", terms: ["Localisation", "Lieu d'implantation"] },
  { key: "promoterCin", label: "CIN", terms: ["Numéro CIN", "CIN"] },
  { key: "promoterAddress", label: "Adresse", terms: ["Adresse"] },
  { key: "promoterPhone", label: "Téléphone", terms: ["Téléphone"] },
  { key: "promoterEmail", label: "E-mail", terms: ["Email", "E-mail"] },
  { key: "investmentCost", label: "Coût global du projet", terms: ["Coût d'investissement", "Coût global du projet", "TOTAL DES BESOINS"], kind: "amount" },
  { key: "loanAmount", label: "Crédit demandé", terms: ["Montant du crédit sollicité", "Crédit bancaire BTS/BCT", "Montant du crédit", "Crédit bancaire", "Crédit demandé", "Montant sollicité"], kind: "amount" },
  { key: "workingCapital", label: "Fonds de roulement", terms: ["Fonds de roulement retenu", "Fonds de roulement", "Besoin en fonds de roulement"], kind: "amount" },
  { key: "personalContribution", label: "Apport personnel", terms: ["Apport personnel", "Autofinancement"], kind: "amount" },
  { key: "grantAmount", label: "Subventions", terms: ["Subventions", "Subvention"], kind: "amount" },
  { key: "startupCosts", label: "Frais d’établissement", terms: ["Frais d'établissement"], kind: "amount" },
  { key: "amenagements", label: "Aménagements", terms: ["Aménagements et travaux", "Aménagements"], kind: "amount" },
  { key: "otherFunding", label: "Autres financements", terms: ["Autres financements", "Autres ressources"], kind: "amount" },
  { key: "loanPurpose", label: "Objet du crédit", terms: ["Objet du crédit"], kind: "paragraph" },
  { key: "loanJustification", label: "Ancienne justification du crédit", terms: ["Justification du crédit"], kind: "paragraph" },
  { key: "workingCapitalJustification", label: "Justification du fonds de roulement", terms: ["Justification du fonds de roulement", "Justification du fond de roulement"], kind: "paragraph" },
  { key: "projectDescription", label: "Description du projet", terms: ["Description de l'activité", "Description du projet"], kind: "paragraph" },
  { key: "marketStudy", label: "Étude de marché", terms: ["Marché et concurrence", "Étude de marché"], kind: "paragraph" },
  { key: "productsDescription", label: "Produits et services", terms: ["Description des produits/services"], kind: "paragraph" },
  { key: "manufacturingProcess", label: "Procédé de fabrication", terms: ["Procédé de fabrication / Mode opératoire"], kind: "paragraph" },
  { key: "targetAudience", label: "Clientèle cible", terms: ["Clientèle cible"], kind: "paragraph" },
  { key: "conclusion", label: "Conclusion", terms: ["Conclusion générale"], kind: "paragraph" },
];

export type PdfEntry = { page?: number; value: string };
export type PdfCandidates = Record<string, PdfEntry[]>;
export type PdfPage = { page: number; lines: string[] };

export function detectPdfStudyModel(pages: PdfPage[]) {
  const header = pages.slice(0, 2).flatMap(page => page.lines).slice(0, 20).join(" ").normalize("NFC");
  const short = /étude (?:de projet )?succincte|(?:projet|co[uû]t).{0,45}moins de 30\s*(?:000|mdt)|دراسة مختصرة|كلفة تقل عن 30/iu.test(header);
  const detailed = /(?:modèle BTS|crédit|projet).{0,45}(?:supérieur à|plus de) 30\s*(?:000|mdt)|دراسة مشروع تفصيلية|يفوق 30/iu.test(header);
  if (short === detailed) return undefined;
  return short ? "bts_simplified" as const : "bts_detailed" as const;
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").toLowerCase();
const isMissing = (s: string) => /^(?:[-—–]|non (?:renseigne|specifie|precise)|a (?:renseigner|completer|confirmer)|motif a confirmer en relecture|sans titre|n\/?a)[.\s]*$/i.test(fold(s));
const amountPattern = /^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)([.,]\d{1,3})?(?:\s*(?:TND|DT))?(?=\s|$)/i;

export function parsePdfAmount(value: string): number | undefined {
  const clean = value.trim().replace(/\s*(?:TND|DT)$/i, "").trim();
  if (!/^(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,3})?$/.test(clean)) return undefined;
  const number = Number(clean.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(number) ? number : undefined;
}

export function findPdfCandidates(pages: PdfPage[]): PdfCandidates {
  const result: PdfCandidates = {};
  for (const { page, lines } of pages) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const normalized = fold(line);
      for (const field of pdfFields) {
        for (const term of field.terms) {
          const index = normalized.indexOf(fold(term));
          if (index < 0 || (index > 0 && (field.kind !== "amount" || !/\d(?:\s*(?:dt|tnd))?\s+$/i.test(normalized.slice(0, index))))) continue;
          const rest = line.slice(index + term.length);
          if (rest && !/^[\s:]/.test(rest)) continue;
          let value = rest.replace(/^\s*:?\s*/, "").trim();
          if (field.kind === "amount") {
            const amount = amountPattern.exec(value)?.[0].trim();
            // A second column may follow an amount. Reject a truncated/malformed number.
            if (!amount || /^\s*(?:[\d.,]|(?:à|a|[-–—])\s*\d)/i.test(value.slice(amount.length))) continue;
            value = amount;
          } else if (field.kind === "paragraph" && !value) {
            const paragraph: string[] = [];
            for (const next of lines.slice(i + 1)) {
              if (/^(?:\d+(?:\.\d+)*[.\s]+[A-ZÀ-Ü]|.{2,75}\s:|[A-ZÀ-Ü0-9 /'’&.-]{5,}:?$)/.test(next)) break;
              paragraph.push(next.trim());
            }
            value = paragraph.join(" ").trim();
          }
          if (!value || isMissing(value)) continue;
          const entries = result[field.key] ??= [];
          if (!entries.some((entry) => entry.value === value && entry.page === page)) entries.push({ page, value });
          break;
        }
      }
    }
  }
  return result;
}

export async function readPdfPages(bytes: Uint8Array, signal: AbortSignal): Promise<PdfPage[]> {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  signal.throwIfAborted();
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true });
  const abort = () => { void task.destroy(); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    const doc = await task.promise;
    const pages: PdfPage[] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      signal.throwIfAborted();
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      const rows: { y: number; parts: { x: number; text: string }[] }[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [, , , , x, y] = item.transform;
        const row = rows.find((item) => Math.abs(item.y - y) <= 1.5);
        const part = { x, text: item.str.trim() };
        if (row) row.parts.push(part);
        else rows.push({ y, parts: [part] });
      }
      const lines = rows.sort((a, b) => b.y - a.y)
        .map((row) => row.parts.sort((a, b) => a.x - b.x).map((part) => part.text).join(" "));
      pages.push({ page: number, lines });
      page.cleanup();
    }
    return pages;
  } finally {
    signal.removeEventListener("abort", abort);
    if (!signal.aborted) await task.destroy();
  }
}
