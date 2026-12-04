import { useLanguage, useMessages } from "@/i18n/languageContext";
import { createTranslator, translateFixedText } from "@/i18n/messages";
import { projectLanguage, type Language } from "@/i18n/language";
import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BusinessPlanData } from "@/types/businessPlan";
import { calculateFinancialPlan, calculateOperatingResults } from "@/utils/financialCalculations";
import { reviewProject, tnd } from "@/utils/projectReview";
import { toast } from "sonner";

interface AuditDialogProps {
  businessPlanData: BusinessPlanData;
}

function buildReview(data: BusinessPlanData, language: Language) {
  const t = createTranslator(language);
  const amount = (value: number) => language === "ar" ? tnd(value).replace(/TND$/u, "د.ت") : tnd(value);
  const plan = calculateFinancialPlan(data);
  const results = calculateOperatingResults(data);
  const firstYear = results.years[data.includeYearZero ? 1 : 0];
  const debt = results.loanRepayment[0];
  const issues = reviewProject(data);
  return [
    t("auditTitle", { project: data.projectTitle || t("draftUntitled") }),
    t("auditReference", { year: data.referenceYear ?? new Date().getFullYear() }),
    t("auditFunding", { uses: amount(plan.uses), resources: amount(plan.resources), gap: amount(plan.gap) }),
    t("auditResults", { sales: amount(firstYear.turnover), net: amount(firstYear.netResult) }),
    t("auditDebt", { amount: amount(debt?.total ?? 0) }),
    ...(debt?.total > 0 ? [t("auditCoverage", { ratio: ((firstYear.cashFlow + debt.interest) / debt.total).toFixed(2) })] : []),
    t("auditNpv", { rate: data.discountRate, amount: amount(results.summary.van) }),
    "", t("auditChecks"),
    ...issues.map(issue => t("auditCheck", { step: issue.step, text: translateFixedText(issue.text, language) })),
    ...(issues.length ? [] : [t("auditPassed")]),
    "", t("auditBank"),
  ].join("\n");
}

export function AuditDialog({ businessPlanData }: AuditDialogProps) {
  const localized = useMessages();
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const report = open ? buildReview(businessPlanData, language) : "";
  const download = async () => {
    const [{ jsPDF }, { setupUnicodePdf }] = await Promise.all([import("jspdf"), import("@/utils/documentUnicode")]);
    const documentLanguage = projectLanguage(businessPlanData.documentLanguage);
    const text = buildReview(businessPlanData, documentLanguage);
    const pdf = new jsPDF({ compress: true });
    await setupUnicodePdf(pdf, jsPDF, text);
    pdf.setFontSize(11);
    let y = 18;
    for (const paragraph of text.split("\n")) {
      for (const line of pdf.splitTextToSize(paragraph, 174)) {
        if (y > 280) { pdf.addPage(); y = 18; }
        pdf.text(line, documentLanguage === "ar" ? 192 : 18, y, { align: documentLanguage === "ar" ? "right" : "left" });
        y += 5;
      }
    }
    pdf.save("Relecture-financiere.pdf");
  };
  return <>
    <Button type="button" variant="outline" onClick={() => setOpen(true)}><ClipboardCheck className="mr-2 h-4 w-4" />{localized("auditDialog_relire_les_chiffres")}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{localized("auditDialog_relecture_financiere")}</DialogTitle><DialogDescription>{localized("auditDialog_controles_calcules_sur_cet_appareil_a_partir_d")}</DialogDescription></DialogHeader>
      <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{report}</pre>
      <div><Button variant="outline" onClick={() => void download().catch(() => toast.error(localized("auditDownloadError")))}>{localized("auditDialog_telecharger_la_relecture_en_pdf")}</Button></div>
    </DialogContent></Dialog>
  </>;
}
