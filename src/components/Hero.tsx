import { ArrowRight, BriefcaseBusiness, Calculator, FileText, Folder, LockKeyhole, UserRound } from "lucide-react";
import { projectSteps } from "@/data/projectSteps";

export interface DraftOverview {
  title: string;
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

const displayAmount = (amount?: number) => amount && Number.isFinite(amount)
  ? `${amount.toLocaleString("fr-TN", { maximumFractionDigits: 3 })} TND` : "À renseigner";

export function Hero({ draft, onStart }: { draft: DraftOverview | null; onStart: () => void }) {
  return (
    <section className="bpg-hero" aria-labelledby="home-title">
      <div className="bpg-hero-copy">
        <p className="bpg-eyebrow">Étude de projet BTS · Modèle détaillé</p>
        <h1 id="home-title">{draft ? <>Votre plan d’affaires,<br /><em>étape par étape.</em></> : <>Préparez votre<br /><em>plan d’affaires.</em></>}</h1>
        <p className="bpg-intro">Préparez votre dossier pour une demande de crédit supérieure à <strong>30 000 TND</strong>.</p>
        <button type="button" className="bpg-primary" onClick={onStart}>{draft ? "Reprendre mon dossier" : "Créer mon dossier"}<ArrowRight size={19} /></button>
        <p className="bpg-meta"><LockKeyhole size={15} aria-hidden="true" />{draft ? (draft.damaged ? "Brouillon à récupérer sur cet appareil" : `Enregistré sur cet appareil${draft.savedAt ? " · " + draft.savedAt : ""}`) : "Vous pouvez enregistrer votre travail et y revenir."}</p>
      </div>
      {draft ? (
        <aside className="bpg-cover bpg-cover-draft" aria-label="Dossier en cours">
          <span className="bpg-cover-art" aria-hidden="true" />
          <div className="bpg-cover-content">
            <span className="bpg-cover-label"><Folder size={16} /> Dossier en cours</span>
            <h2>{draft.title}</h2>
            <p>{draft.damaged ? "Lecture du brouillon à vérifier" : `Reprendre à l’étape ${draft.step} · ${projectSteps[draft.step - 1].title}`}</p>
            <dl className="bpg-cover-stats"><div><dt>Coût du projet</dt><dd>{displayAmount(draft.cost)}</dd></div><div><dt>Crédit demandé</dt><dd>{displayAmount(draft.loan)}</dd></div></dl>
          </div>
        </aside>
      ) : (
        <aside className="bpg-cover bpg-cover-first">
          <span className="bpg-cover-art" aria-hidden="true" />
          <h2><FileText size={22} aria-hidden="true" />À préparer</h2>
          <ul>{preparation.map(({ icon: Icon, title, detail }) => <li key={title}><Icon size={22} aria-hidden="true" /><div><strong>{title}</strong><span>{detail}</span></div></li>)}</ul>
        </aside>
      )}
    </section>
  );
}
