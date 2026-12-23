/** The label of a stored option, read from the live metamodel. */
import { useCallback, useMemo } from "react";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useOptionLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { FieldOption } from "@/types";

export function useFieldValue() {
  const { types, relationTypes } = useMetamodel();
  const optionLabel = useOptionLabel();
  const typeLabel = useTypeLabel();
  const options = useMemo(() => {
    const found = new Map<string, FieldOption>();
    const add = (field: { key: string; options?: FieldOption[] }) =>
      field.options?.forEach((o) => {
        if (!found.has(`${field.key}|${o.key}`)) found.set(`${field.key}|${o.key}`, o);
      });
    relationTypes.forEach((rt) => rt.attributes_schema?.forEach(add));
    types.forEach((type) => type.fields_schema?.forEach((s) => s.fields.forEach(add)));
    return found;
  }, [types, relationTypes]);
  const option = useCallback((field: string, value: string | null) => options.get(`${field}|${value}`), [options]);
  const text = useCallback(
    (field: string, value: string | null): string => {
      if (!value) return "—";
      const known = option(field, value);
      return known ? optionLabel(known) : value;
    },
    [option, optionLabel],
  );
  const list = useCallback((field: string, values: string[]) => values.map((v) => text(field, v)).join(", "), [text]);
  const typeName = useCallback(
    (key: string): string => {
      const type = types.find((x) => x.key === key);
      return type ? typeLabel(type) : key;
    },
    [types, typeLabel],
  );
  return { text, list, option, typeName };
}
