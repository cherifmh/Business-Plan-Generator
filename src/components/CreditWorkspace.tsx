import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { useRef, useState, type ReactNode } from "react";
import { detailedCreditOutsideModel, isSimplified } from "@/data/projectModel";
import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateFinancialPlan } from "@/utils/financialCalculations";
import { normalizeDecimalDigits } from "@/i18n/language";
import { tnd as formatTnd, workingCapitalDisplay, workingCapitalEstimate } from "@/utils/projectReview";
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
  const localized = useMessages();
  const [editing, setEditing] = useState<string | null>(null);
  const display = value == null ? "" : value.toLocaleString("fr-TN", { maximumFractionDigits: 3 });
  return <label>{label}
    <input dir="ltr" inputMode="decimal" placeholder={localized("creditWorkspace_a_renseigner")} className="h-9 rounded-md border border-input bg-background px-3 text-right text-sm font-normal"
      value={editing ?? display} onFocus={() => setEditing(value == null ? "" : String(value).replace(".", ","))}
      onChange={event => {
        const next = normalizeDecimalDigits(event.target.value).replace(/\s/g, "");
        if (/^\d*(?:[.,]\d{0,3})?$/.test(next)) setEditing(next);
      }}
      onBlur={() => {
        if (editing === "" || editing !== null && /\d/.test(editing)) {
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
  const localized = useMessages();
  const fixedText = useFixedText();
  const { language } = useLanguage();
  const tnd = (value: number) => language === "ar" ? formatTnd(value).replace(/TND$/u, "د.ت") : formatTnd(value);
  const details = useRef<HTMLDetailsElement>(null);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const estimate = workingCapitalEstimate(data);
  const uses = calculateFinancialPlan(data).uses;
  const cost = data.investmentCost || uses;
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
      <fieldset className="bpg-credit-group">
        <legend>{localized("creditWorkspace_conditions_du_credit")}</legend>
        <div className="bpg-credit-numbers">
          <label>{localized("creditWorkspace_montant_demande_tnd")}<MonetaryInput value={data.loanAmount} min={0} onChange={v => { if (v !== data.loanAmount || v !== data.bankLoan) updateField("loanAmount", v); }} /></label>
          <label>{localized("creditWorkspace_duree_mois")}<MonetaryInput value={data.loanDuration} min={0} monetary={false} onChange={v => updateField("loanDuration", Math.round(v))} /></label>
          <label>{localized("creditWorkspace_taux_annuel")}<MonetaryInput value={data.loanInterestRate} min={0} decimals={3} onChange={v => updateField("loanInterestRate", v)} /></label>
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer">{localized("creditWorkspace_affectation_du_credit_si_connue")}</summary>
          <div className="bpg-credit-numbers mt-2">
            <OptionalAmount label={localized("creditWorkspace_part_pour_les_equipements_tnd")} value={data.loanForEquipment} onChange={v => updateField("loanForEquipment", v)} />
            <OptionalAmount label={localized("creditWorkspace_part_pour_le_fonds_de_roulement_tnd")} value={data.loanForWorkingCapital} onChange={v => updateField("loanForWorkingCapital", v)} />
          </div>
          <p className="mt-2 text-sm">{localized("creditWorkspace_ces_parts_decrivent_l_utilisation_du_pret_elle")}</p>
        </details>
        {!isSimplified(data) && data.loanAmount > 0 && detailedCreditOutsideModel(data.loanAmount) && <p className="mt-2">{localized("creditWorkspace_le_modele_detaille_utilise_ici_concerne_les_de")}</p>}
        {data.loanAmount !== data.bankLoan && <p className="mt-2" role="status">{localized("creditWorkspace_le_plan_de_financement_contient_un_credit_de")} {tnd(data.bankLoan)}{localized("creditWorkspace_verifiez_le_montant_demande_et_validez_sa_sais")}</p>}
      </fieldset>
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
          <div className="bpg-credit-numbers"><label>{localized("creditWorkspace_fonds_retenu_au_financement_tnd")}
            <MonetaryInput value={data.workingCapital} min={0} onChange={v => {
              if (v !== data.workingCapital) {
                updateField("workingCapital", v);
                updateField("workingCapitalConfirmed", false);
              }
            }} />
          </label></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={Boolean(data.workingCapitalConfirmed)} onChange={event => updateField("workingCapitalConfirmed", event.target.checked)} /> {localized("creditWorkspace_je_confirme_le_montant_retenu_de")} {tnd(data.workingCapital)}.</label>
          {hasGap && <p>{localized("creditWorkspace_expliquez_dans_la_justification_pourquoi_le_mo")}</p>}
        </div>
      </details>
      {(data.loanJustification || legacyOpen) && <details className="bpg-credit-detail" onToggle={event => setLegacyOpen(event.currentTarget.open)}>
        <summary>{localized("creditWorkspace_justification_du_credit_de_l_ancien_dossier")}</summary>
        <p>{localized("creditWorkspace_ce_texte_reste_modifiable_lors_de_la_relecture")}</p>
        <label className="sr-only" htmlFor="legacy-credit-reason">{localized("creditWorkspace_justification_historique")}</label>
        <Textarea id="legacy-credit-reason" value={data.loanJustification} onChange={event => updateField("loanJustification", event.target.value)} />
      </details>}
    </div>
    <aside className="bpg-credit-aside" aria-label={localized("creditWorkspace_resume_financier")}>
      <section className="bpg-credit-summary"><h3>{localized("creditWorkspace_financement_du_projet")}</h3><dl>
        <div><dt>{localized("hero_cout_du_projet")}</dt><dd>{amountText(cost || undefined)}</dd></div>
        <div><dt>{localized("creditWorkspace_apport_personnel")}</dt><dd>{tnd(data.personalContribution)}</dd></div>
        <div><dt>{localized("hero_credit_demande")}</dt><dd>{amountText(data.loanAmount || undefined)}</dd></div>
      </dl></section>
      <section className="bpg-credit-summary"><h3>{localized("creditWorkspace_fonds_de_roulement")}</h3><dl>
        {hypotheses.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{data[key] != null && key === "workingCapitalPayables" ? "− " : ""}{amountText(data[key])}</dd></div>)}
        <div><dt>{localized("creditWorkspace_besoin_calcule")}</dt><dd>{estimate == null ? localized("creditWorkspace_a_calculer") : tnd(estimate)}</dd></div>
      </dl><p className="bpg-credit-note">{localized("creditWorkspace_fonds_de_roulement_2")} {workingCapitalDisplay(data, tnd, language)}</p>
        <button type="button" onClick={openHypotheses}>{localized("creditWorkspace_modifier_les_hypotheses")}</button>
      </section>
    </aside>
  </div>;
}
