import { useLanguage, useMessages } from "@/i18n/languageContext";
import { amortizationDecreeLabel, amortizationGroupLabel, amortizationLabel } from "@/i18n/amortization";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AMORTIZATION_CATEGORIES,
  AMORTIZATION_GROUP_LABELS,
  type AmortizationGroup,
} from "@/data/amortizationCategories";

/** Valeur interne du choix « personnalisé » (aucune catégorie du décret). */
export const CUSTOM_CATEGORY_VALUE = "__custom__";

const SELECTABLE_BY_GROUP = (Object.keys(AMORTIZATION_GROUP_LABELS) as AmortizationGroup[]).map(
  (group) => ({
    group,
    categories: AMORTIZATION_CATEGORIES.filter(
      (category) => category.group === group && !category.repair
    ),
  })
);

interface AmortizationCategorySelectProps {
  value?: string;
  onChange: (categoryId: string | undefined) => void;
  className?: string;
  disabled?: boolean;
}

/**
 * Sélecteur du barème d'amortissement linéaire du Décret n° 2008-492.
 * Le choix est toujours modifiable, y compris après une proposition de l'IA.
 */
export function AmortizationCategorySelect({
  value,
  onChange,
  className,
  disabled,
}: AmortizationCategorySelectProps) {
  const localized = useMessages();
  const { language } = useLanguage();
  return (
    <Select
      value={value || CUSTOM_CATEGORY_VALUE}
      onValueChange={(next) =>
        onChange(next === CUSTOM_CATEGORY_VALUE ? undefined : next)
      }
      disabled={disabled}
    >
      <SelectTrigger className={className ?? "h-8 w-full text-xs"} title={amortizationDecreeLabel(language)}>
        <SelectValue placeholder={localized("amortizationCategorySelect_categorie")} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectItem value={CUSTOM_CATEGORY_VALUE}>
          {localized("amortizationCategorySelect_personnalise_non_classe")}
        </SelectItem>
        <SelectSeparator />
        {SELECTABLE_BY_GROUP.map(({ group, categories }) =>
          categories.length === 0 ? null : (
            <SelectGroup key={group}>
              <SelectLabel>{amortizationGroupLabel(group, language)}</SelectLabel>
              {categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  <bdi>{category.id}</bdi> — {amortizationLabel(category, language)} (<bdi>{category.rate.toLocaleString("fr-TN")} %</bdi>)
                </SelectItem>
              ))}
            </SelectGroup>
          )
        )}
      </SelectContent>
    </Select>
  );
}
