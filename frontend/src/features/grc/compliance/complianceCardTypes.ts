import { isGovorg, typeKey } from "@/lib/semantics";

/** Every other card type a finding may be about: servers, network devices, … */
export const OTHER_TYPES = "other";

/** Building blocks that are AI by definition; the scan reads them on GovOrg. */
const AI_TYPES = ["AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase"];

/** The card types the compliance filter offers. */
export const complianceCardTypes = (): string[] => [
  "Application",
  typeKey("technologyProduct"),
  ...(isGovorg() ? [...AI_TYPES, OTHER_TYPES] : []),
];

/** Whether a finding about this card type passes the chosen ones. */
export const cardTypeShown = (cardType: string, chosen: Set<string>): boolean =>
  chosen.has(complianceCardTypes().includes(cardType) ? cardType : OTHER_TYPES);
