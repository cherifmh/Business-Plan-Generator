import { useFixedText, useLanguage, useMessages } from "@/i18n/languageContext";
import { BriefcaseBusiness, Calculator, FilePlus2, Folder, FolderOpen, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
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


export function Hero({ draft, onResume }: { draft: DraftOverview | null; onResume: () => void }) {
  const localized = useMessages();
  const fixedText = useFixedText();
  const { language } = useLanguage();
  const s = simplifiedTranslator(language);
  const steps = stepsForModel(draft?.model);
  const index = steps.findIndex(step => step.id === draft?.step);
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
        <p className="bpg-eyebrow">{localized("homeEyebrow")}</p>
        <h1 id="home-title">{localized("homeTitle")} <em>{localized("homeTitleAccent")}</em></h1>
        <p className="bpg-intro">{localized("homeIntro")}</p>
        <div className="bpg-hero-actions">
          <Button asChild size="lg" className="h-auto min-h-11 px-5 py-2.5 text-base">
            <a href="#study-models"><FilePlus2 aria-hidden="true" />{localized("homeCreate")}</a>
          </Button>
          {draft && <Button variant="outline" className="h-auto min-h-11" onClick={onResume}>
            <FolderOpen aria-hidden="true" />{localized(draft.damaged ? "recoverPanel" : "homeResume")}
          </Button>}
        </div>
      </div>
      {draft ? (
        <aside className="bpg-cover bpg-cover-draft" aria-label={localized("hero_dossier_en_cours")}>
          <span className="bpg-cover-art" aria-hidden="true" />
          <div className="bpg-cover-content">
            <span className="bpg-cover-label"><Folder size={16} /> {localized("hero_dossier_en_cours")}</span>
            <h2 dir="auto">{draft.damaged ? localized("index_brouillon_a_recuperer") : draft.title.trim() || localized("draftUntitled")}</h2>
            {draft.damaged ? <p>{localized("hero_lecture_du_brouillon_a_verifier")}</p> : <>
              {savedDate && <p>{localized("homeDraftDate", { date: savedDate })}</p>}
              {step && <p>{localized("homeDraftProgress", { current: index + 1, total: steps.length, step: step.message ? s(step.message) : fixedText(step.title) })}</p>}
              <p>{s(draft.model === "bts_simplified" ? "short" : "detailed")}</p>
              <dl className="bpg-cover-stats"><div><dt>{localized("hero_cout_du_projet")}</dt><dd>{displayAmount(draft.cost)}</dd></div><div><dt>{localized("hero_credit_demande")}</dt><dd>{displayAmount(draft.loan)}</dd></div></dl>
            </>}
          </div>
        </aside>
      ) : (
        <aside className="bpg-cover bpg-cover-first">
          <span className="bpg-cover-art" aria-hidden="true" />
          <h2><img src="/brand/app-icon.svg" alt="" width={36} height={36} />{localized("hero_a_preparer")}</h2>
          <ul>{preparation.map(({ icon: Icon, title, detail }) => <li key={title}><Icon size={22} aria-hidden="true" /><div><strong>{fixedText(title)}</strong><span>{fixedText(detail)}</span></div></li>)}</ul>
        </aside>
      )}
    </section>
  );
}
