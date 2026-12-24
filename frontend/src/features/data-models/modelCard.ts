/** The card type a designer model belongs to, one card to one model. */
export const MODEL_CARD_TYPE = "DataModel";

/** Card types whose page says what the Data Model Designer holds about them. */
export const DESIGNER_CARD_TYPES = [MODEL_CARD_TYPE, "DataObject", "DataVault", "DataAttribute"];

/** The designer's relationships: read-only, derived, never relation rows. */
const VERBS: Record<string, string> = {
  dataModelDescribes: "describes",
  dataModelRefines: "refines",
  dataModelImplements: "implements",
};

type T = (key: string) => string;

/** The verb of a designer relationship as read from one side, or `null`. */
export function modelLinkVerb(type: string, outgoing: boolean, t: T): string | null {
  const verb = VERBS[type];
  return verb ? t(`diagrams:dataModels.cardLink.verbs.${verb}${outgoing ? "" : "Reverse"}`) : null;
}

/** Dependency edges with the designer's own verbs in the reader's language. */
export function withModelVerbs<E extends { type: string; label?: string; reverse_label?: string }>(edges: E[], t: T): E[] {
  return edges.map((e) => {
    const label = modelLinkVerb(e.type, true, t);
    return label ? { ...e, label, reverse_label: modelLinkVerb(e.type, false, t) ?? undefined } : e;
  });
}
