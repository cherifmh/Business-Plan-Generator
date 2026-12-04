import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { normalizeDecimalDigits } from "@/i18n/language";

type MonetaryInputProps = {
  placeholder?: string;
  className?: string;
  /** If true, show 3-decimal monetary display; if false (e.g. quantities) use 0 decimals */
  monetary?: boolean;
  /** Overrides the number of decimals (e.g. 2 for a rate or a duration). */
  decimals?: number;
  /** Minimum allowed value */
  min?: number;
  /** Maximum allowed value */
  max?: number;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
} & (
  { allowEmpty?: false; value: number; onChange: (value: number) => void } |
  { allowEmpty: true; value: number | null; onChange: (value: number | null) => void }
);

/**
 * Numeric input that:
 *  - Accepts both "," and "." as decimal separator during editing
 *  - Never resets to 0 when the user types a trailing comma/dot
 *  - Formats to 3 decimal places (monetary) or 0 (integer) on blur
 *  - Calls onChange only with a valid, committed number
 */
export function MonetaryInput(props: MonetaryInputProps) {
  const {
    value,
    placeholder,
    className,
    monetary = true,
    decimals: decimalsOverride,
    min,
    max,
    disabled,
    id,
    "aria-label": ariaLabel,
    "aria-invalid": ariaInvalid,
    "aria-describedby": ariaDescribedBy,
    allowEmpty,
  } = props;
  const decimals = decimalsOverride ?? (monetary ? 3 : 0);

  // Format a number for display (at rest / on blur)
  const fmt = (n: number | null) =>
    n === null || !Number.isFinite(n) || (!allowEmpty && n === 0)
      ? ""
      : n.toLocaleString("fr-TN", {
          minimumFractionDigits: allowEmpty && !monetary ? 0 : decimals,
          maximumFractionDigits: decimals,
        });

  // Raw editable string (while focused)
  const [raw, setRaw] = useState<string>("");
  const [focused, setFocused] = useState(false);
  const edited = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Displayed value: raw while editing, formatted at rest
  const displayValue = focused ? raw : fmt(value);

  const handleFocus = () => {
    edited.current = false;
    // On focus: show the plain numeric string (no thousand separators)
    setRaw(value === null || !Number.isFinite(value) || (!allowEmpty && value === 0) ? "" : String(value).replace(".", ","));
    setFocused(true);
  };

  const parseRaw = (s: string): number | null => {
    if (!s || s.trim() === "") return allowEmpty ? null : 0;
    // Replace comma decimal separator with dot
    const normalized = s.replace(/\s/g, "").replace(",", ".");
    const parsed = parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : allowEmpty ? null : 0;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = normalizeDecimalDigits(e.target.value);
    // Allow: digits, one comma OR one dot, leading minus
    // Block multiple separators
    const separators = (v.match(/[.,]/g) || []).length;
    if (separators > 1) return;
    // Allow only: 0-9, comma, dot, minus at start
    if (/^-?[\d]*[,.]?[\d]*$/.test(v) || v === "" || v === "-") {
      edited.current = true;
      setRaw(v);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (raw && !/\d/.test(raw)) {
      setRaw("");
      return;
    }
    const parsed = parseRaw(raw);
    const clamped =
      parsed !== null && min !== undefined && parsed < min ? min
      : parsed !== null && max !== undefined && parsed > max ? max
      : parsed;
    if (edited.current) {
      if (props.allowEmpty) props.onChange(clamped);
      else props.onChange(clamped ?? 0);
    }
    setRaw("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      inputRef.current?.blur();
    }
  };

  return (
    <input
      ref={inputRef}
      id={id}
      inputMode="decimal"
      dir="ltr"
      value={displayValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      placeholder={placeholder ?? (monetary ? "0,000" : decimals > 0 ? `0,${"0".repeat(decimals)}` : "0")}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      className={cn(
        "h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm",
        "ring-offset-background placeholder:text-muted-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "text-right tabular-nums",
        className
      )}
    />
  );
}
