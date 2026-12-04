import { useMessages } from "@/i18n/languageContext";
import { ArrowRight, BookOpen, CircleHelp, FolderOpen } from "lucide-react";

interface FeaturesProps {
  onOpen: () => void;
  onDemo: () => void;
  onGuide: () => void;
}

export function Features({ onOpen, onDemo, onGuide }: FeaturesProps) {
  const localized = useMessages();
  const choices = [
    { icon: FolderOpen, title: localized("homeImport"), detail: localized("features_retrouvez_un_dossier_precedemment_exporte"), action: onOpen },
    { icon: BookOpen, title: localized("index_explorer_un_exemple"), detail: localized("features_parcourez_un_dossier_fictif_deja_renseigne"), action: onDemo },
    { icon: CircleHelp, title: localized("header_guide_pratique"), detail: localized("index_du_projet_au_dossier_de_financement_bts"), action: onGuide },
  ];
  return (
    <section className="bpg-choices" aria-labelledby="other-projects">
      <h2 id="other-projects">{localized("features_autres_facons_de_commencer")}</h2>
      <div className="bpg-choice-grid bpg-choice-grid-alternatives">{choices.map(({ icon: Icon, title, detail, action }) =>
        <button type="button" key={title} onClick={action} className="bpg-choice">
          <span className="bpg-tile-icon"><Icon size={24} aria-hidden="true" /></span><span><strong>{title}</strong><small>{detail}</small></span><ArrowRight data-directional="" size={18} aria-hidden="true" />
        </button>)}</div>
    </section>
  );
}
