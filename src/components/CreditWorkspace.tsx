import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { useRef, useState, type ReactNode } from "react";
import type { BusinessPlanData } from "@/types/businessPlan";
import { OptionalAmount } from "@/components/ui/optional-amount";
import { tnd as formatTnd, workingCapitalDisplay, workingCapitalEstimate } from "@/utils/projectReview";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

type UpdateField = <K extends keyof BusinessPlanData>(key: K, value: BusinessPlanData[K]) => void;
type CreditWorkspaceProps = { data: BusinessPlanData; updateField: UpdateField; purpose: ReactNode; justification: ReactNode; workingCapitalJustification: ReactNode };

const hypotheses = [
  ["workingCapitalStock", "Stock initial"],
  ["workingCapitalReceivables", "Créances clients"],
  ["workingCapitalPayables", "Crédit fournisseurs"],
] as const;

export function CreditWorkspace({ data, updateField, purpose, justification, workingCapitalJustification }: CreditWorkspaceProps) {
  const localized = useMessages();
  const fixedText = useFixedText();
  const { language } = useLanguage();
  const tnd = (value: number) => language === "ar" ? formatTnd(value).replace(/TND$/u, "د.ت") : formatTnd(value);
  const details = useRef<HTMLDetailsElement>(null);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const estimate = workingCapitalEstimate(data);
  const amountText = (amount?: number) => amount == null ? localized("creditWorkspace_a_renseigner") : tnd(amount);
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
      <div className="space-y-4" data-working-capital-rationale>
        {workingCapitalJustification}
        <details ref={details} className="bpg-credit-detail">
          <summary>{localized("creditWorkspace_hypotheses_du_fonds_de_roulement")}</summary>
          <div className="bpg-credit-hypotheses">
            <p>{localized("creditWorkspace_renseignez_les_trois_montants_en_tnd_saisissez")}</p>
            <div className="bpg-credit-numbers">{hypotheses.map(([key, label]) =>
              <OptionalAmount key={key} label={fixedText(label)} value={data[key]} onChange={v => updateField(key, v)} />)}</div>
            <p aria-live="polite"><strong>{localized("creditWorkspace_besoin_calcule")}</strong> {localized("creditWorkspace_stock_creances_clients_credit_fournisseurs")}{estimate == null ? localized("creditWorkspace_le_calcul_attend_les_trois_montants") : ` = ${tnd(estimate)}.`}</p>
            {estimate != null && <Button type="button" variant="outline" className="justify-self-start whitespace-normal h-auto py-2" onClick={() => {
              updateField("workingCapital", Math.max(0, Math.round(estimate * 1000) / 1000));
              updateField("workingCapitalConfirmed", true);
            }}>{estimate < 0 ? localized("creditWorkspace_retenir_0_tnd_pour_ce_besoin_negatif") : localized("creditWorkspace_retenir_le_besoin_calcule")}</Button>}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={Boolean(data.workingCapitalConfirmed)} onChange={event => updateField("workingCapitalConfirmed", event.target.checked)} /> {localized("creditWorkspace_je_confirme_le_montant_retenu_de")} {tnd(data.workingCapital)}.</label>
            {hasGap && <p>{localized("creditWorkspace_expliquez_dans_la_justification_pourquoi_le_mo")}</p>}
          </div>
        </details>
      </div>
      {(data.loanJustification || legacyOpen) && <details className="bpg-credit-detail" onToggle={event => setLegacyOpen(event.currentTarget.open)}>
        <summary>{localized("creditWorkspace_justification_du_credit_de_l_ancien_dossier")}</summary>
        <p>{localized("creditWorkspace_ce_texte_reste_modifiable_lors_de_la_relecture")}</p>
        <label className="sr-only" htmlFor="legacy-credit-reason">{localized("creditWorkspace_justification_historique")}</label>
        <Textarea id="legacy-credit-reason" value={data.loanJustification} onChange={event => updateField("loanJustification", event.target.value)} />
      </details>}
    </div>
    <aside className="bpg-credit-aside" aria-label={localized("creditWorkspace_resume_financier")}>
      <section className="bpg-credit-summary"><h3>{localized("creditWorkspace_fonds_de_roulement")}</h3><dl>
        {hypotheses.map(([key, label]) => <div key={key}><dt>{fixedText(label)}</dt><dd>{data[key] != null && key === "workingCapitalPayables" ? "− " : ""}{amountText(data[key])}</dd></div>)}
        <div><dt>{localized("creditWorkspace_besoin_calcule")}</dt><dd>{estimate == null ? localized("creditWorkspace_a_calculer") : tnd(estimate)}</dd></div>
      </dl><p className="bpg-credit-note">{localized("creditWorkspace_fonds_de_roulement_2")} {workingCapitalDisplay(data, tnd, language)}</p>
        <button type="button" onClick={openHypotheses}>{localized("creditWorkspace_modifier_les_hypotheses")}</button>
      </section>
    </aside>
  </div>;
}
