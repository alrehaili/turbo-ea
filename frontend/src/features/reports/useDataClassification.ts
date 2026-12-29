import { useMemo } from "react";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useOptionLabel } from "@/hooks/useResolveLabel";
import { fieldKey } from "@/lib/semantics";

type Attributes = Record<string, unknown> | null | undefined;

const ELEVATED = new Set([
  ...["secret", "topSecret", "strictlyConfidential"],
  ...["restricted", "confidential"],
]);
const text = (value: unknown) =>
  typeof value === "string" && value && value !== "notAssessed" ? value : undefined;

/**
 * What a data object says about its classification. The official classification
 * and the older sensitivity are two values on two scales: a report shows each as
 * itself, and a sensitivity never stands in for a missing classification.
 */
export function useDataClassification() {
  const { getType } = useMetamodel();
  const optionLabel = useOptionLabel();
  return useMemo(() => {
    const field = fieldKey("informationClassification");
    const label = (key: string, value: string | undefined) => {
      if (!value) return undefined;
      const option = getType("DataObject")
        ?.fields_schema.flatMap((s) => s.fields)
        .find((f) => f.key === key)
        ?.options?.find((o) => o.key === value);
      return option ? optionLabel(option) : value;
    };
    return {
      classification: (a: Attributes) => label(field, text(a?.[field])),
      sensitivity: (a: Attributes) => label("dataSensitivity", text(a?.dataSensitivity)),
      /** Personal data, or a raised level on either scale. */
      isSensitive: (a: Attributes) =>
        a?.isPersonalData === true ||
        a?.piiFlag === true ||
        ELEVATED.has(text(a?.[field]) ?? "") ||
        ELEVATED.has(text(a?.dataSensitivity) ?? ""),
    };
  }, [getType, optionLabel]);
}
