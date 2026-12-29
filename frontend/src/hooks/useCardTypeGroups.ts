/**
 * [FORK] The card types by architecture layer, in layer order: what a picker over
 * several types groups its options by (`CardPicker`'s `typeGroups`). Hidden
 * types are kept, because their cards are still offered.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { useMetamodel } from "@/hooks/useMetamodel";
import { groupCardTypesByCategory, type CardTypeGroup } from "@/lib/cardTypeOrder";

export function useCardTypeGroups(): CardTypeGroup[] {
  const { i18n } = useTranslation();
  const { types } = useMetamodel();
  const { categories } = useCardTypeCategories();
  return useMemo(
    () => groupCardTypesByCategory(types, { locale: i18n.language, includeHidden: true, categories }),
    [types, categories, i18n.language],
  );
}
