import { CircleHelp, Moon, Sun } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage, useMessages } from "@/i18n/languageContext";
import { projectLanguage } from "@/i18n/language";

interface HeaderProps {
  onHomeClick: () => void;
  onGuide: () => void;
  onHelp: () => void;
  home: boolean;
}

export function Header({ onHomeClick, onGuide, onHelp, home }: HeaderProps) {
  const localized = useMessages();
  const { theme, toggleTheme } = useTheme();
  const { language, setLanguage } = useLanguage();
  return (
    <header className="bpg-header">
      <div className="bpg-header-inner">
        <button type="button" className="bpg-brand" onClick={onHomeClick} aria-label={localized("header_business_plan_generator_accueil")}>
          <img className="bpg-brand-mark" src="/brand/app-icon.svg" width={36} height={36} alt="" />
          <span>{localized("header_business_plan_generator")}</span>
        </button>
        <nav aria-label={localized("header_navigation_principale")}>
          <select aria-label={localized("interfaceLanguage")} value={language}
            onChange={event => setLanguage(projectLanguage(event.target.value))}>
            <option value="fr" lang="fr">{localized("header_francais")}</option>
            <option value="ar" lang="ar">العربية</option>
          </select>
          <button type="button" className="bpg-space-link" aria-current={home ? "page" : undefined} onClick={onHomeClick}>{localized("header_mon_espace")}</button>
          <button type="button" onClick={onGuide}>{localized("header_guide_pratique")}</button>
          <NavLink to="/a-propos" end>{localized("navAbout")}</NavLink>
          <button type="button" className="bpg-nav-icon" onClick={onHelp} aria-label={localized("header_aide")}><CircleHelp aria-hidden="true" size={17} /><span className="bpg-help-label">{localized("header_aide")}</span></button>
          <button type="button" className="bpg-nav-icon" onClick={toggleTheme} aria-label={theme === "dark" ? localized("header_activer_le_theme_clair") : localized("header_activer_le_theme_sombre")}>{theme === "dark" ? <Sun aria-hidden="true" size={17} /> : <Moon aria-hidden="true" size={17} />}</button>
        </nav>
      </div>
    </header>
  );
}
