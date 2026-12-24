import { useCallback, useMemo } from "react";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useOptionLabel } from "@/hooks/useResolveLabel";
import type { StandardScope, StandardScopeOption, StandardScopeOptions } from "@/types";

/** What the server stores for a list of scopes. */
export function scopePayload(scopes: StandardScope[]) {
  return {
    scopes: scopes.map(({ product, ...rest }) => ({ ...rest, product_id: product?.id ?? null })),
  };
}

/** The metamodel's categories, usage roles and environments, and their names. */
export function useScopeLabels(enabled = true) {
  const { data } = useApiQuery<StandardScopeOptions>(enabled ? "/tech-standards/scope-options" : null);
  const optionLabel = useOptionLabel();
  const byKey = useMemo(() => {
    const map = (list: StandardScopeOption[] = []) => new Map(list.map((o) => [o.key, o]));
    return {
      categories: map(data?.categories),
      usage_roles: map(data?.usage_roles),
      environments: map(data?.environments),
    };
  }, [data]);
  const label = useCallback(
    (list: keyof StandardScopeOptions, key: string | null): string => {
      const option = key ? byKey[list].get(key) : undefined;
      return option ? optionLabel(option) : (key ?? "");
    },
    [byKey, optionLabel],
  );
  return { options: data, label, optionLabel };
}
