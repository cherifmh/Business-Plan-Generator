import { BarChart3, CircleHelp, Moon, Sun } from "lucide-react";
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
          <span className="bpg-brand-mark"><BarChart3 aria-hidden="true" /></span>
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
          <button type="button" onClick={onHelp} aria-label={localized("header_aide")}><CircleHelp size={17} /><span className="bpg-help-label">{localized("header_aide")}</span></button>
          <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? localized("header_activer_le_theme_clair") : localized("header_activer_le_theme_sombre")}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button>
        </nav>
      </div>
    </header>
  );
}
