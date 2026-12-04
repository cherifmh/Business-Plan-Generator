import { ArrowUpRight, LockKeyhole } from "lucide-react";
import { Link } from "react-router-dom";
import { useMessages } from "@/i18n/languageContext";

export function SiteFooter({ onPrivacy, onHelp }: { onPrivacy: () => void; onHelp: () => void }) {
  const localized = useMessages();
  return (
    <footer className="bpg-footer bpg-home">
      <div className="bpg-footer-links">
        <Link to="/a-propos">{localized("navAbout")}</Link>
        <Link to="/guide">{localized("navGuide")}</Link>
        <button type="button" onClick={onPrivacy}><LockKeyhole size={15} aria-hidden="true" />{localized("features_confidentialite_des_donnees")}</button>
        <button type="button" onClick={onHelp}>{localized("features_aide_a_la_reprise_d_un_ancien_dossier")}<ArrowUpRight data-directional="" size={15} aria-hidden="true" /></button>
      </div>
      <p>{localized("footerCredit")} <bdi>{localized("creatorName")}</bdi></p>
    </footer>
  );
}
