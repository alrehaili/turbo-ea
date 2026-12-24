import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { hasTypePermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { groupCardTypesByCategory } from "@/lib/cardTypeOrder";
import type { CollectorDomain } from "./govorgWorkbook";

/** The domains and building blocks this person may collect. */
export function useCollectorDomains(): CollectorDomain[] {
  const { t, i18n } = useTranslation("inventory");
  const { user } = useAuthContext();
  const { types } = useMetamodel();
  const { categories } = useCardTypeCategories();
  const typeLabel = useTypeLabel();
  return useMemo(
    () =>
      groupCardTypesByCategory(
        types.filter((type) => hasTypePermission(user, "inventory.view", type.key)),
        { locale: i18n.language, categories },
      ).map((group) => ({
        key: group.key,
        label: group.label ?? t("filter.typesUncategorized"),
        types: group.types.map((type) => ({ key: type.key, label: typeLabel(type) })),
      })),
    [types, categories, user, i18n.language, t, typeLabel],
  );
}
