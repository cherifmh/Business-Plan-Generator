import { ArrowUpRight, ArrowRight, BookOpen, FolderOpen, LockKeyhole, Plus } from "lucide-react";

interface FeaturesProps {
  hasDraft: boolean;
  onOpen: () => void;
  onCreate: () => void;
  onDemo: () => void;
  onPrivacy: () => void;
  onHelp: () => void;
}

export function Features({ hasDraft, onOpen, onCreate, onDemo, onPrivacy, onHelp }: FeaturesProps) {
  const choices = [
    { icon: FolderOpen, title: "Ouvrir un PDF ou un JSON", detail: "Retrouvez un dossier précédemment exporté.", action: onOpen },
    hasDraft ? { icon: Plus, title: "Créer un dossier", detail: "Commencez une nouvelle étude de projet.", action: onCreate }
      : { icon: BookOpen, title: "Explorer un exemple", detail: "Parcourez un dossier fictif déjà renseigné.", action: onDemo },
  ];
  return <>
    <section className="bpg-choices" aria-labelledby="other-projects">
      <h2 id="other-projects">{hasDraft ? "Autres dossiers" : "Autres façons de commencer"}</h2>
      <div className="bpg-choice-grid">{choices.map(({ icon: Icon, title, detail, action }) =>
        <button type="button" key={title} onClick={action} className="bpg-choice">
          <span className="bpg-tile-icon"><Icon size={24} aria-hidden="true" /></span><span><strong>{title}</strong><small>{detail}</small></span><ArrowRight size={18} aria-hidden="true" />
        </button>)}</div>
    </section>
    <footer className="bpg-footer">
      <button type="button" onClick={onPrivacy}><LockKeyhole size={15} /> Confidentialité des données</button>
      <button type="button" onClick={onHelp}>Aide à la reprise d’un ancien dossier <ArrowUpRight size={15} /></button>
    </footer>
  </>;
}
