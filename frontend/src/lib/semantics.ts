/**
 * Which card type or field plays a role in this workspace. The client half of
 * `backend/app/services/semantics.py`: the standard metamodel and the GovOrg
 * metamodel give some roles to different types (delivery is Initiative in one
 * and Project in the other), so a screen asks for the role instead of naming
 * the type. A type both share under one key is named directly.
 *
 * The profile is set from `/settings/bootstrap`, before the first page renders,
 * and cannot change while the app is open. Ask inside a component or function,
 * never in a module constant: that would run before the profile is known.
 */
export type TypeRole =
  | "delivery"
  | "organization"
  | "technologyProduct"
  | "journey"
  | "securityControl"
  | "securityFunction"
  | "activity"
  | "businessRole";
export type FieldRole =
  | "deliveryBudget"
  | "deliveryActual"
  | "deliveryEnd"
  | "deliveryStatus"
  | "annualCost"
  | "criticality"
  | "kpiActual"
  | "kpiUnit"
  | "kpiDirection"
  | "informationClassification";

/** role → [standard metamodel, GovOrg metamodel] */
const TYPES: Record<TypeRole, readonly [string, string]> = {
  delivery: ["Initiative", "Project"],
  organization: ["Organization", "OrganizationalUnit"],
  technologyProduct: ["ITComponent", "TechnologyProduct"],
  journey: ["Journey", "BeneficiaryJourney"],
  // GovOrg has no such cards; "" is a type no card has.
  securityControl: ["SecurityControl", ""],
  securityFunction: ["SecurityFunction", ""],
  // Building blocks only GovOrg has: a step of a process, and who performs one.
  activity: ["", "Activity"],
  businessRole: ["", "Role"],
};

const FIELDS: Record<FieldRole, readonly [string, string]> = {
  deliveryBudget: ["costBudget", "budget"],
  // GovOrg has no actual cost field: the amount is read from the cost lines.
  deliveryActual: ["costActual", ""],
  deliveryEnd: ["endDate", "completionEndDate"],
  deliveryStatus: ["initiativeStatus", "projectStatus"],
  annualCost: ["costTotalAnnual", "annualOperatingCost"],
  criticality: ["businessCriticality", "criticality"],
  kpiActual: ["currentValue", "actualValue"],
  kpiUnit: ["unit", "measurementUnit"],
  kpiDirection: ["direction", "polarity"],
  // The official classification of the information; never a sensitivity.
  informationClassification: ["dataClassification", "informationClassification"],
};

/** Relation types a screen asks the server for by key; "" when there is none. */
const LINKS = {
  applicationData: ["relAppToDataObj", "govorgRel119"],
  providerProduct: ["relProviderToITC", "govorgRel808"],
  productCategory: ["relITCToTechCat", ""],
  personaApplication: ["relAppToPersona", ""],
  applicationProduct: ["relAppToITC", "govorgRel233"],
  // GovOrg says provides and consumes as two relationships, not as a flow direction.
  applicationInterface: ["relAppToInterface", ""],
} as const;

/**
 * How an application is recorded against data. `creates` are the types whose
 * own definition says the application creates it; the others name no operation.
 */
export function applicationDataLinks(): { all: readonly string[]; creates: readonly string[] } {
  return govorg
    ? { all: ["govorgRel119", "govorgRel128", "govorgRel133"], creates: ["govorgRel128"] }
    : { all: ["relAppToDataObj"], creates: [] };
}

/** Building blocks a standard viewpoint names by a type the NORA profile hides. */
export const HIDDEN_BLOCK_REPLACEMENT: Record<string, string> = {
  Organization: "OrganizationalUnit",
  BeneficiaryPersona: "Persona",
};

let govorg = false;

/** Takes the framework profile; called when the bootstrap settings arrive. */
export function setSemanticProfile(profile: string): void {
  govorg = profile === "govorg";
}

export function isGovorg(): boolean {
  return govorg;
}

/** The card type of a technology category; GovOrg keeps the category on the product. */
export function categoryTypeKey(): string {
  return govorg ? "" : "TechCategory";
}

export function typeKey(role: TypeRole): string {
  return TYPES[role][govorg ? 1 : 0];
}

/** Work that delivers changes, on either metamodel; not part of the architecture it changes. */
export function isDeliveryWork(type: string): boolean {
  return type === "Initiative" || type === "Project";
}

/** The card types a workspace may keep its organization in, first choice first. */
export function organizationTypeKeys(): readonly string[] {
  return govorg ? ["OrganizationalUnit"] : ["OrganizationalUnit", "Organization"];
}

/** The card types behind a card's vendor field, first choice first. */
export function providerTypeKeys(): readonly string[] {
  return govorg ? ["ServiceProvider"] : ["Provider", "ServiceProvider"];
}

/** Value streams exist in the standard metamodel only. */
export const VALUE_STREAM_TYPE = "BusinessContext";

export function linkKey(role: keyof typeof LINKS): string {
  return LINKS[role][govorg ? 1 : 0];
}

/** The field of a role; "", which no card has, when the metamodel has none. */
export function fieldKey(role: FieldRole): string {
  return FIELDS[role][govorg ? 1 : 0];
}
