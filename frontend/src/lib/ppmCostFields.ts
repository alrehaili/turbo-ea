/**
 * The delivery card's cost fields the PPM module feeds: **Budget** from the
 * PPM budget lines and **Actual Cost** from the PPM cost lines' actuals. The
 * backend's twin is `ppm_cost_fields` in `app/services/ppm_fiscal_costs.py`
 * (the cost sync writes these fields, calculations leave them alone, and the
 * Cost report counts their current fiscal year's lines).
 */
import { fieldKey as roleFieldKey, typeKey as roleTypeKey } from "@/lib/semantics";

/** Whether `fieldKey` on a card of `typeKey` is fed by PPM lines. */
export function isPpmCostField(typeKey: string | null | undefined, fieldKey: string): boolean {
  return (
    typeKey === roleTypeKey("delivery") &&
    !!fieldKey &&
    [roleFieldKey("deliveryBudget"), roleFieldKey("deliveryActual")].includes(fieldKey)
  );
}
