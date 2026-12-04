import { useMessages } from "@/i18n/languageContext";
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
  const localized = useMessages();
  const choices = [
    { icon: FolderOpen, title: localized("features_ouvrir_un_pdf_ou_un_json"), detail: localized("features_retrouvez_un_dossier_precedemment_exporte"), action: onOpen },
    hasDraft ? { icon: Plus, title: localized("features_creer_un_dossier"), detail: localized("features_commencez_une_nouvelle_etude_de_projet"), action: onCreate }
      : { icon: BookOpen, title: localized("index_explorer_un_exemple"), detail: localized("features_parcourez_un_dossier_fictif_deja_renseigne"), action: onDemo },
  ];
  return <>
    <section className="bpg-choices" aria-labelledby="other-projects">
      <h2 id="other-projects">{hasDraft ? localized("features_autres_dossiers") : localized("features_autres_facons_de_commencer")}</h2>
      <div className="bpg-choice-grid">{choices.map(({ icon: Icon, title, detail, action }) =>
        <button type="button" key={title} onClick={action} className="bpg-choice">
          <span className="bpg-tile-icon"><Icon size={24} aria-hidden="true" /></span><span><strong>{title}</strong><small>{detail}</small></span><ArrowRight data-directional="" size={18} aria-hidden="true" />
        </button>)}</div>
    </section>
    <footer className="bpg-footer">
      <button type="button" onClick={onPrivacy}><LockKeyhole size={15} /> {localized("features_confidentialite_des_donnees")}</button>
      <button type="button" onClick={onHelp}>{localized("features_aide_a_la_reprise_d_un_ancien_dossier")} <ArrowUpRight data-directional="" size={15} /></button>
    </footer>
  </>;
}
