import { useState } from "react";
import { normalizeDecimalDigits } from "@/i18n/language";
import { useMessages } from "@/i18n/languageContext";

export function OptionalAmount({ label, value, onChange, decimals = 3 }: { label: string; value?: number; decimals?: number; onChange: (v?: number) => void }) {
  const localized = useMessages();
  const [editing, setEditing] = useState<string | null>(null);
  const display = value == null ? "" : value.toLocaleString("fr-TN", { maximumFractionDigits: decimals });
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{label}
    <input dir="ltr" inputMode="decimal" placeholder={localized("creditWorkspace_a_renseigner")} className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-right text-sm font-normal"
      value={editing ?? display} onFocus={() => setEditing(value == null ? "" : String(value).replace(".", ","))}
      onChange={event => {
        const next = normalizeDecimalDigits(event.target.value).replace(/\s/g, "");
        if ((decimals ? new RegExp(`^\\d*(?:[.,]\\d{0,${decimals}})?$`) : /^\d*$/).test(next)) setEditing(next);
      }}
      onBlur={() => {
        if (editing === "" || editing !== null && /\d/.test(editing)) {
          const parsed = /\d/.test(editing) ? Number(editing.replace(",", ".")) : undefined;
          if (parsed !== value && (parsed === undefined || Number.isFinite(parsed))) onChange(parsed);
        }
        setEditing(null);
      }}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
    />
  </label>;
}
