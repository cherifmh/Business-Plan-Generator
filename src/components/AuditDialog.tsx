import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateFinancialPlan, calculateOperatingResults } from "@/utils/financialCalculations";
import { reviewProject, tnd } from "@/utils/projectReview";

interface AuditDialogProps {
  businessPlanData: BusinessPlanData;
  reportContent?: string | null;
  onReportGenerated?: (report: string) => void;
}

function buildReview(data: BusinessPlanData) {
  const plan = calculateFinancialPlan(data);
  const results = calculateOperatingResults(data);
  const firstYear = results.years[data.includeYearZero ? 1 : 0];
  const debt = results.loanRepayment[0];
  const issues = reviewProject(data);
  return [
    "Relecture financière · " + (data.projectTitle || "Dossier sans titre"),
    "Hypothèses du dossier · année de référence " + (data.referenceYear ?? new Date().getFullYear()),
    "Besoins " + tnd(plan.uses) + " · Ressources " + tnd(plan.resources) + " · Écart " + tnd(plan.gap),
    "Année 1 · ventes " + tnd(firstYear.turnover) + " · résultat net " + tnd(firstYear.netResult),
    "Année 1 · annuité du crédit " + tnd(debt?.total ?? 0) + " (capital et intérêts)",
    ...(debt?.total > 0 ? ["Couverture indicative de l’annuité en année 1 · " +
      ((firstYear.cashFlow + debt.interest) / debt.total).toFixed(2) +
      " fois (cash-flow après impôt, augmenté des intérêts, divisé par l’annuité)."] : []),
    "VAN des flux du dossier au taux de " + data.discountRate + " % · " + tnd(results.summary.van),
    "", "Points à vérifier avant remise",
    ...issues.map(issue => "Étape " + issue.step + " · " + issue.text),
    ...(issues.length ? [] : ["Les contrôles automatiques du dossier sont satisfaits."]),
    "", "L’appréciation du risque et la décision de crédit relèvent de la banque.",
  ].join("\n");
}

export function AuditDialog({ businessPlanData, reportContent, onReportGenerated }: AuditDialogProps) {
  const [open, setOpen] = useState(false);
  const report = open ? buildReview(businessPlanData) : "";
  const download = async (text: string, name: string) => {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ compress: true });
    pdf.setFontSize(11);
    let y = 18;
    for (const line of pdf.splitTextToSize(text, 174)) {
      if (y > 280) { pdf.addPage(); y = 18; }
      pdf.text(line, 18, y);
      y += 5;
    }
    pdf.save(name + ".pdf");
  };
  return <>
    <Button type="button" variant="outline" onClick={() => setOpen(true)}><ClipboardCheck className="mr-2 h-4 w-4" />Relire les chiffres</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Relecture financière</DialogTitle><DialogDescription>Contrôles calculés sur cet appareil à partir des données actuelles.</DialogDescription></DialogHeader>
      <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{report}</pre>
      {reportContent && reportContent !== report && <details><summary className="cursor-pointer">Consulter le rapport déjà enregistré</summary><pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm">{reportContent}</pre><Button variant="outline" onClick={() => void download(reportContent, "Rapport-enregistre")}>Télécharger le rapport enregistré</Button></details>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => void download(report, "Relecture-financiere")}>Télécharger la relecture en PDF</Button>
        <Button disabled={reportContent === report} onClick={() => onReportGenerated?.(report)}>{reportContent === report ? "Relecture enregistrée" : reportContent ? "Remplacer le rapport enregistré" : "Enregistrer dans le dossier"}</Button>
      </div>
    </DialogContent></Dialog>
  </>;
}
