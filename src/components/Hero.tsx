import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { ArrowRight, BriefcaseBusiness, Calculator, FileText, Folder, LockKeyhole, UserRound } from "lucide-react";
import { simplifiedTranslator } from "@/i18n/simplifiedMessages";
import type { StudyModel } from "@/types/businessPlan";
import { stepsForModel } from "@/data/projectSteps";

export interface DraftOverview {
  title: string;
  model?: StudyModel;
  step: number;
  cost?: number;
  loan?: number;
  savedAt?: string;
  damaged?: boolean;
}

const preparation = [
  { icon: UserRound, title: "Votre parcours", detail: "Qualifications et expérience dans l’activité." },
  { icon: BriefcaseBusiness, title: "Votre projet", detail: "Activité, clientèle et besoins de démarrage." },
  { icon: Calculator, title: "Vos chiffres", detail: "Devis, apport personnel et montant du crédit." },
];


export function Hero({ draft, onStart }: { draft: DraftOverview | null; onStart: () => void }) {
  const localized = useMessages();
  const fixedText = useFixedText();
  const { language } = useLanguage();
  const s = simplifiedTranslator(language);
  const steps = stepsForModel(draft?.model);
  const index = Math.max(0, steps.findIndex(step => step.id === draft?.step));
  const step = steps[index];
  const unit = language === "ar" ? "د.ت" : "TND";
  const savedDate = draft?.savedAt && new Date(draft.savedAt).toLocaleDateString(language === "ar" ? "ar-TN-u-ca-gregory-nu-latn" : "fr-TN", {
    day: "numeric", month: "short", year: "numeric",
  });
  const displayAmount = (amount?: number) => amount && Number.isFinite(amount)
    ? `${amount.toLocaleString("fr-TN", { maximumFractionDigits: 3 })} ${unit}` : localized("creditWorkspace_a_renseigner");
  return (
    <section className="bpg-hero" aria-labelledby="home-title">
      <div className="bpg-hero-copy">
        <p className="bpg-eyebrow">{s("study")}</p>
        <h1 id="home-title">{draft ? <>{localized("hero_votre_plan_d_affaires")}<br /><em>{localized("hero_etape_par_etape")}</em></> : <>{localized("hero_preparez_votre")}<br /><em>{localized("hero_plan_d_affaires")}</em></>}</h1>
        <p className="bpg-intro">{s("choose")}</p>
        {draft ? <button type="button" className="bpg-primary" onClick={onStart}>{localized("hero_reprendre_mon_dossier")}<ArrowRight data-directional="" size={19} /></button> : <a className="bpg-primary" href="#study-models">{s("models")}<ArrowRight data-directional="" size={19} /></a>}
        <p className="bpg-meta"><LockKeyhole size={15} aria-hidden="true" />{draft ? (draft.damaged ? localized("draftRecover") : `${localized("draftSaved")}${savedDate ? " · " + savedDate : ""}`) : localized("hero_vous_pouvez_enregistrer_votre_travail_et_y_rev")}</p>
      </div>
      {draft ? (
        <aside className="bpg-cover bpg-cover-draft" aria-label={localized("hero_dossier_en_cours")}>
          <span className="bpg-cover-art" aria-hidden="true" />
          <div className="bpg-cover-content">
            <span className="bpg-cover-label"><Folder size={16} /> {localized("hero_dossier_en_cours")}</span>
            <h2 dir="auto">{draft.damaged ? localized("index_brouillon_a_recuperer") : draft.title.trim() || localized("draftUntitled")}</h2>
            <p>{draft.damaged ? localized("hero_lecture_du_brouillon_a_verifier") : localized("hero_reprendre_a_l_etape_v1_v2", { v1: index + 1, v2: step.message ? s(step.message) : fixedText(step.title) })}</p>
            {!draft.damaged && <p>{s(draft.model === "bts_simplified" ? "short" : "detailed")}</p>}
            <dl className="bpg-cover-stats"><div><dt>{localized("hero_cout_du_projet")}</dt><dd>{displayAmount(draft.cost)}</dd></div><div><dt>{localized("hero_credit_demande")}</dt><dd>{displayAmount(draft.loan)}</dd></div></dl>
          </div>
        </aside>
      ) : (
        <aside className="bpg-cover bpg-cover-first">
          <span className="bpg-cover-art" aria-hidden="true" />
          <h2><FileText size={22} aria-hidden="true" />{localized("hero_a_preparer")}</h2>
          <ul>{preparation.map(({ icon: Icon, title, detail }) => <li key={title}><Icon size={22} aria-hidden="true" /><div><strong>{fixedText(title)}</strong><span>{fixedText(detail)}</span></div></li>)}</ul>
        </aside>
      )}
    </section>
  );
}
