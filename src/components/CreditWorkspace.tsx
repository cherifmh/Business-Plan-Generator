import { useRef, useState, type ReactNode } from "react";
import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateFinancialPlan } from "@/utils/financialCalculations";
import { tnd, workingCapitalEstimate } from "@/utils/projectReview";
import { MonetaryInput } from "@/components/ui/monetary-input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

type UpdateField = <K extends keyof BusinessPlanData>(key: K, value: BusinessPlanData[K]) => void;
type CreditWorkspaceProps = { data: BusinessPlanData; updateField: UpdateField; purpose: ReactNode; justification: ReactNode };

const hypotheses = [
  ["workingCapitalStock", "Stock initial"],
  ["workingCapitalReceivables", "Créances clients"],
  ["workingCapitalPayables", "Crédit fournisseurs"],
] as const;

function OptionalAmount({ label, value, onChange }: { label: string; value?: number; onChange: (v?: number) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const display = value == null ? "" : value.toLocaleString("fr-TN", { maximumFractionDigits: 3 });
  return <label>{label}
    <input inputMode="decimal" placeholder="À renseigner" className="h-9 rounded-md border border-input bg-background px-3 text-right text-sm font-normal"
      value={editing ?? display} onFocus={() => setEditing(value == null ? "" : String(value).replace(".", ","))}
      onChange={event => {
        const next = event.target.value.replace(/\s/g, "");
        if (/^\d*(?:[.,]\d{0,3})?$/.test(next)) setEditing(next);
      }}
      onBlur={() => {
        if (editing !== null) {
          const parsed = /\d/.test(editing) ? Number(editing.replace(",", ".")) : undefined;
          if (parsed !== value && (parsed === undefined || Number.isFinite(parsed))) onChange(parsed);
        }
        setEditing(null);
      }}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
    />
  </label>;
}

export function CreditWorkspace({ data, updateField, purpose, justification }: CreditWorkspaceProps) {
  const details = useRef<HTMLDetailsElement>(null);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const estimate = workingCapitalEstimate(data);
  const uses = calculateFinancialPlan(data).uses;
  const cost = data.investmentCost || uses;
  const amountText = (amount?: number) => amount == null ? "À renseigner" : tnd(amount);
  const hasGap = estimate != null && data.workingCapitalConfirmed && Math.abs(data.workingCapital - estimate) >= 0.001;
  const openHypotheses = () => {
    if (!details.current) return;
    details.current.open = true;
    details.current.querySelector("input")?.focus();
    details.current.scrollIntoView({ block: "nearest" });
  };

  return <div className="bpg-credit-grid">
    <div className="bpg-credit-fields">
      {purpose}
      {justification}
      <fieldset className="bpg-credit-group">
        <legend>Conditions du crédit</legend>
        <div className="bpg-credit-numbers">
          <label>Montant demandé (TND)<MonetaryInput value={data.loanAmount} min={0} onChange={v => { if (v !== data.loanAmount || v !== data.bankLoan) updateField("loanAmount", v); }} /></label>
          <label>Durée (mois)<MonetaryInput value={data.loanDuration} min={0} monetary={false} onChange={v => updateField("loanDuration", Math.round(v))} /></label>
          <label>Taux annuel (%)<MonetaryInput value={data.loanInterestRate} min={0} decimals={3} onChange={v => updateField("loanInterestRate", v)} /></label>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer">Affectation du crédit (si connue)</summary>
          <div className="bpg-credit-numbers mt-2">
            <OptionalAmount label="Part pour les équipements (TND)" value={data.loanForEquipment} onChange={v => updateField("loanForEquipment", v)} />
            <OptionalAmount label="Part pour le fonds de roulement (TND)" value={data.loanForWorkingCapital} onChange={v => updateField("loanForWorkingCapital", v)} />
          </div>
          <p className="mt-2 text-sm">Ces parts décrivent l’utilisation du prêt. Elles ne s’ajoutent pas aux besoins du projet.</p>
        </details>
        {data.loanAmount > 0 && data.loanAmount <= 30000 && <p className="mt-2">Le modèle détaillé utilisé ici concerne les demandes supérieures à 30 000 TND.</p>}
        {data.loanAmount !== data.bankLoan && <p className="mt-2" role="status">Le plan de financement contient un crédit de {tnd(data.bankLoan)}. Vérifiez le montant demandé et validez sa saisie pour rapprocher les deux rubriques.</p>}
      </fieldset>
      <details ref={details} className="bpg-credit-detail">
        <summary>Hypothèses du fonds de roulement</summary>
        <div className="bpg-credit-hypotheses">
          <p>Renseignez les trois montants en TND. Saisissez zéro lorsqu’un poste est nul.</p>
          <div className="bpg-credit-numbers">{hypotheses.map(([key, label]) =>
            <OptionalAmount key={key} label={label} value={data[key]} onChange={v => updateField(key, v)} />)}</div>
          <p aria-live="polite"><strong>Besoin calculé</strong> = stock + créances clients − crédit fournisseurs{estimate == null ? ". Le calcul attend les trois montants." : ` = ${tnd(estimate)}.`}</p>
          {estimate != null && <Button type="button" variant="outline" className="justify-self-start whitespace-normal h-auto py-2" onClick={() => {
            updateField("workingCapital", Math.max(0, Math.round(estimate * 1000) / 1000));
            updateField("workingCapitalConfirmed", true);
          }}>{estimate < 0 ? "Retenir 0 TND pour ce besoin négatif" : "Retenir le besoin calculé"}</Button>}
          <div className="bpg-credit-numbers"><label>Fonds retenu au financement (TND)
            <MonetaryInput value={data.workingCapital} min={0} onChange={v => {
              if (v !== data.workingCapital) {
                updateField("workingCapital", v);
                updateField("workingCapitalConfirmed", false);
              }
            }} />
          </label></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={Boolean(data.workingCapitalConfirmed)} onChange={event => updateField("workingCapitalConfirmed", event.target.checked)} /> Je confirme le montant retenu de {tnd(data.workingCapital)}.</label>
          {hasGap && <p>Expliquez dans la justification pourquoi le montant retenu diffère du besoin calculé.</p>}
        </div>
      </details>
      {(data.loanJustification || legacyOpen) && <details className="bpg-credit-detail" onToggle={event => setLegacyOpen(event.currentTarget.open)}>
        <summary>Justification du crédit de l’ancien dossier</summary>
        <p>Ce texte reste modifiable. Lors de la relecture, indiquez le motif général que vous souhaitez présenter dans le dossier.</p>
        <label className="sr-only" htmlFor="legacy-credit-reason">Justification historique</label>
        <Textarea id="legacy-credit-reason" value={data.loanJustification} onChange={event => updateField("loanJustification", event.target.value)} />
      </details>}
    </div>
    <aside className="bpg-credit-aside" aria-label="Résumé financier">
      <section className="bpg-credit-summary"><h3>Financement du projet</h3><dl>
        <div><dt>Coût du projet</dt><dd>{amountText(cost || undefined)}</dd></div>
        <div><dt>Apport personnel</dt><dd>{tnd(data.personalContribution)}</dd></div>
        <div><dt>Crédit demandé</dt><dd>{amountText(data.loanAmount || undefined)}</dd></div>
      </dl></section>
      <section className="bpg-credit-summary"><h3>Fonds de roulement</h3><dl>
        {hypotheses.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{data[key] != null && key === "workingCapitalPayables" ? "− " : ""}{amountText(data[key])}</dd></div>)}
        <div><dt>Besoin calculé</dt><dd>{estimate == null ? "À calculer" : tnd(estimate)}</dd></div>
      </dl><p className="bpg-credit-note">Fonds retenu · {data.workingCapitalConfirmed || data.workingCapital ? tnd(data.workingCapital) : "À confirmer"}</p>
        <button type="button" onClick={openHypotheses}>Modifier les hypothèses</button>
      </section>
    </aside>
  </div>;
}
