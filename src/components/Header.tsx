import { BarChart3, CircleHelp, Moon, Sun } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";

interface HeaderProps {
  onHomeClick: () => void;
  onGuide: () => void;
  onHelp: () => void;
  home: boolean;
}

export function Header({ onHomeClick, onGuide, onHelp, home }: HeaderProps) {
  const { theme, toggleTheme } = useTheme();
  return (
    <header className="bpg-header">
      <div className="bpg-header-inner">
        <button type="button" className="bpg-brand" onClick={onHomeClick} aria-label="Business Plan Generator, accueil">
          <span className="bpg-brand-mark"><BarChart3 aria-hidden="true" /></span>
          <span>Business Plan Generator</span>
        </button>
        <nav aria-label="Navigation principale">
          <button type="button" className="bpg-space-link" aria-current={home ? "page" : undefined} onClick={onHomeClick}>Mon espace</button>
          <button type="button" onClick={onGuide}>Guide pratique</button>
          <button type="button" onClick={onHelp} aria-label="Aide"><CircleHelp size={17} /><span className="bpg-help-label">Aide</span></button>
          <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre"}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button>
        </nav>
      </div>
    </header>
  );
}
