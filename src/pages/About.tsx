import { ArrowLeft, FileCheck2, ListTree, PenLine, TrendingUp } from "lucide-react";
import { Link, useOutletContext } from "react-router-dom";
import { useMessages } from "@/i18n/languageContext";

const capabilities = [
  { icon: ListTree, label: "aboutStructure" },
  { icon: TrendingUp, label: "aboutAnalysis" },
  { icon: PenLine, label: "aboutWriting" },
  { icon: FileCheck2, label: "aboutDocuments" },
] as const;

export default function About() {
  const localized = useMessages();
  const hasOpenProject = useOutletContext<boolean>();
  return (
    <article className="bpg-about" aria-labelledby="about-title">
      <header className="bpg-about-intro">
        <img src="/brand/app-icon.svg" alt="" width={56} height={56} />
        <h1 id="about-title">{localized("aboutTitlePrefix")} <bdi className="bpg-about-wordmark" lang="en">{localized("header_business_plan_generator")}</bdi></h1>
        <p className="bpg-about-lead">{localized("aboutLead")}</p>
        <p>{localized("aboutPurpose")}</p>
        <p>{localized("aboutMethod")}</p>
      </header>
      <section aria-labelledby="about-value">
        <h2 id="about-value">{localized("aboutValueTitle")}</h2>
        <p>{localized("aboutValue")}</p>
        <ul className="bpg-about-capabilities">
          {capabilities.map(({ icon: Icon, label }) => <li key={label}>
            <span className="bpg-tile-icon"><Icon size={22} aria-hidden="true" /></span>
            {localized(label)}
          </li>)}
        </ul>
      </section>
      <section aria-labelledby="about-vision">
        <h2 id="about-vision">{localized("aboutVisionTitle")}</h2>
        <p>{localized("aboutVision")}</p>
      </section>
      <section aria-labelledby="about-creator">
        <h2 id="about-creator">{localized("aboutCreatorTitle")}</h2>
        <div className="bpg-about-creator">
          <h3><bdi>{localized("creatorName")}</bdi></h3>
          <p><strong>{localized("aboutCreatorRole")}</strong></p>
          <p>{localized("aboutCreatorFields")}</p>
          <p>{localized("aboutSlogan")}</p>
        </div>
        <p>{localized("aboutCreatorBeforeName")} <strong><bdi>{localized("creatorName")}</bdi></strong>{localized("aboutCreatorAfterName")}</p>
        <p>{localized("aboutCreatorApproach")}</p>
        <p className="bpg-about-note"><em>{localized("aboutIndependence")}</em></p>
      </section>
      <Link className="bpg-back" to="/app"><ArrowLeft data-directional="" size={16} aria-hidden="true" />{localized(hasOpenProject ? "aboutBackToProject" : "index_retour_a_l_accueil")}</Link>
    </article>
  );
}
