import { useState, type ReactNode } from "react";
import { useLanguage } from "@/i18n/languageContext";
import { simplifiedTranslator, type SimplifiedMessage } from "@/i18n/simplifiedMessages";
import type { BusinessPlanData, OperatingResults, RiskSource, SimplifiedStudy } from "@/types/businessPlan";
import { calculateFinancialPlan, equipmentInputsComplete } from "@/utils/financialCalculations";
import { isSimplified, simplifiedThresholdWarnings } from "@/data/projectModel";
import { formatAmount } from "@/utils/documentData";
import { operatingInputs, riskEntries, riskMetrics, simplifiedInvestments, simplifiedOperatingAccount } from "@/utils/simplifiedStudy";
import { Input } from "./ui/input";
import { MonetaryInput } from "./ui/monetary-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

export function StudyThreshold({ data }: { data: BusinessPlanData }) {
  const { language } = useLanguage();
  const t = simplifiedTranslator(language);
  const uses = calculateFinancialPlan(data).uses;
  const warning = simplifiedThresholdWarnings(data.investmentCost || uses, data.bankLoan ?? 0);
  const mismatch = isSimplified(data) && data.investmentCost > 0 && uses > 0 && equipmentInputsComplete(data.equipments)
    && Math.round(data.investmentCost * 1000) !== Math.round(uses * 1000);
  const outside = isSimplified(data) && warning.costOutside;
  if (!outside && !warning.differentSides && !warning.atThreshold && !mismatch) return null;
  return <aside role="status" className="my-3 rounded-md border p-3 text-sm">
    {outside && <p>{t("costOutside")}</p>}
    {warning.atThreshold && <p>{t("atThreshold")}</p>}
    {warning.differentSides && <p>{t("differentSides")}</p>}
    {mismatch && <p>{t("costMismatch")}</p> }
  </aside>;
}

export function OptionalStudyAmount({ label, value, update, min, max }: {
  label: string; value?: number; update: (value?: number) => void; min?: number; max?: number;
}) {
  const { language } = useLanguage();
  const [invalid, setInvalid] = useState(false);
  return <label className="grid gap-1 text-sm">
    {label}
    <MonetaryInput allowEmpty value={value ?? null} aria-invalid={invalid} onChange={next => {
      const outside = next !== null && ((min !== undefined && next < min) || (max !== undefined && next > max));
      setInvalid(outside);
      if (!outside) update(next ?? undefined);
    }} />
    {invalid && <span role="alert" className="text-destructive">{simplifiedTranslator(language)("amountOutside")}</span>}
  </label>;
}

export function OperatingAssumptions({ simplified, children }: { simplified: boolean; children: ReactNode }) {
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  if (!simplified) return children;
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)} className="rounded-lg border p-3">
    <summary className="cursor-pointer font-medium">{simplifiedTranslator(language)("assumptions")}</summary>
    {open && <div className="mt-4 space-y-8">{children}</div>}
  </details>;
}

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm";

export function SimplifiedRisks({ data, update }: {
  data: BusinessPlanData;
  update: (evidence: SimplifiedStudy["riskEvidence"]) => void;
}) {
  const { language } = useLanguage();
  const t = simplifiedTranslator(language);
  const evidence = data.simplified?.riskEvidence ?? {};
  return <section className="grid gap-3">
    <p className="text-sm text-muted-foreground">{t("bankData")}</p>
    {riskEntries.map(key => {
      const metric = riskMetrics.some(entry => entry === key);
      const item = evidence[key];
      const sources: RiskSource[] = metric ? ["bank", "unavailable"] : ["declared", "confirmed", "bank", "unavailable"];
      const change = (entry: typeof item) => update({ ...evidence, [key]: entry });
      return <fieldset key={key} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
        <legend className="px-1 font-medium">{t(key)}</legend>
        <label className="grid gap-1 text-sm">{t("source")}
          <select className={selectClass} value={item?.source ?? ""} onChange={event => {
            const source = sources.find(option => option === event.target.value);
            change(source ? { ...item, source } : undefined);
          }}>
            <option value="">—</option>
            {sources.map(source => <option key={source} value={source}>{t(source)}</option>)}
          </select>
        </label>
        {item && item.source !== "unavailable" && <>
          {metric && item.source === "bank" && <OptionalStudyAmount label={t("rate")} value={item.rate}
            min={0} max={100} update={rate => change({ ...item, rate })} />}
          <label className="grid gap-1 text-sm">{t("period")}<Input value={item.period ?? ""}
            onChange={event => change({ ...item, period: event.target.value })} /></label>
          <label className="grid gap-1 text-sm">{t("reference")}<Input value={item.reference ?? ""}
            onChange={event => change({ ...item, reference: event.target.value })} /></label>
        </>}
      </fieldset>;
    })}
  </section>;
}

type Row = { label: SimplifiedMessage; annual?: number; monthly?: number; total?: boolean };

function StudyAmountTable({ rows, monthly = false, title }: { rows: Row[]; monthly?: boolean; title: SimplifiedMessage }) {
  const { language } = useLanguage();
  const t = simplifiedTranslator(language);
  const format = (amount?: number) => amount === undefined ? "—" : formatAmount(amount, language);
  return <Table className="w-full text-xs sm:text-sm" aria-label={t(title)}>
    <TableHeader><TableRow>
      <TableHead className="px-2 text-start">{t("line")}</TableHead>
      {monthly && <TableHead className="px-2 text-end">{t("monthly")}</TableHead>}
      <TableHead className="px-2 text-end">{t(monthly ? "annual" : "amount")}</TableHead>
    </TableRow></TableHeader>
    <TableBody>{rows.map((row, index) => <TableRow key={`${row.label}-${index}`} className={row.total ? "bg-muted font-semibold" : ""}>
      <TableCell className="px-2">{t(row.label)}</TableCell>
      {monthly && <TableCell className="whitespace-nowrap px-2 text-end tabular-nums"><bdi dir="ltr">{format(row.monthly)}</bdi></TableCell>}
      <TableCell className="whitespace-nowrap px-2 text-end tabular-nums"><bdi dir="ltr">{format(row.annual)}</bdi></TableCell>
    </TableRow>)}</TableBody>
  </Table>;
}

export function SimplifiedInvestmentTables({ data }: { data: BusinessPlanData }) {
  const tables = simplifiedInvestments(data);
  return <div className="grid gap-4 xl:grid-cols-2">
    <StudyAmountTable rows={tables.uses} title="uses" />
    <StudyAmountTable rows={tables.funding} title="resources" />
  </div>;
}

export function SimplifiedOperatingFields({ data, results, update }: {
  data: BusinessPlanData; results: OperatingResults; update: (annual: SimplifiedStudy["annual"]) => void;
}) {
  const { language } = useLanguage();
  const t = simplifiedTranslator(language);
  return <section className="grid gap-3">
    <p className="text-sm text-muted-foreground">{t("periodNote")} {t("amountsNote")}</p>
    <StudyAmountTable rows={simplifiedOperatingAccount(data, results)} monthly title="operating" />
    <fieldset className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
      <legend className="px-1 font-medium">{t("extraInputs")}</legend>
      <p className="text-sm text-muted-foreground sm:col-span-2">{t("extraNote")}</p>
      {operatingInputs.map(key => <OptionalStudyAmount key={key} label={t(key)} value={data.simplified?.annual?.[key]}
        update={value => update({ ...data.simplified?.annual, [key]: value })} />)}
    </fieldset>
  </section>;
}
