import { isGovorg, typeKey } from "@/lib/semantics";

/** Every other card type a finding may be about: servers, network devices, … */
export const OTHER_TYPES = "other";

/** The card types the compliance filter offers. */
export const complianceCardTypes = (): string[] => [
  "Application",
  typeKey("technologyProduct"),
  ...(isGovorg() ? [OTHER_TYPES] : []),
];

/** Whether a finding about this card type passes the chosen ones. */
export const cardTypeShown = (cardType: string, chosen: Set<string>): boolean =>
  chosen.has(complianceCardTypes().includes(cardType) ? cardType : OTHER_TYPES);
