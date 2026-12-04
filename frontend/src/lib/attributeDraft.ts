/**
 * A field section's draft while it is being edited, and how it lands on the
 * card's attributes. A save applies only the section's own fields to the
 * card's CURRENT attributes, so another section's save in the meantime is
 * kept; "Edit all" applies every open section's draft in one PATCH.
 */

/** One section's drafted fields. */
export interface AttributeDraft {
  /** The section's fields that hold a value. */
  values: Record<string, unknown>;
  /** The section's fields the draft has emptied: the save removes them. */
  cleared: string[];
  valid: boolean;
}

/** `base` with a section's draft applied: its values set, its cleared keys gone. */
export function applyAttributeDraft(
  base: Record<string, unknown>,
  draft: Pick<AttributeDraft, "values" | "cleared">,
): Record<string, unknown> {
  const out = { ...base, ...draft.values };
  for (const k of draft.cleared) delete out[k];
  return out;
}
