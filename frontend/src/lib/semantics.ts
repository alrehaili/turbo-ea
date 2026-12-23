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
export type TypeRole = "delivery" | "organization" | "technologyProduct";
export type FieldRole =
  | "deliveryBudget"
  | "deliveryActual"
  | "deliveryEnd"
  | "deliveryStatus"
  | "annualCost";

/** role → [standard metamodel, GovOrg metamodel] */
const TYPES: Record<TypeRole, readonly [string, string]> = {
  delivery: ["Initiative", "Project"],
  organization: ["Organization", "OrganizationalUnit"],
  technologyProduct: ["ITComponent", "TechnologyProduct"],
};

const FIELDS: Record<FieldRole, readonly [string, string]> = {
  deliveryBudget: ["costBudget", "budget"],
  // GovOrg has no actual cost field: the amount is read from the cost lines.
  deliveryActual: ["costActual", ""],
  deliveryEnd: ["endDate", "completionEndDate"],
  deliveryStatus: ["initiativeStatus", "projectStatus"],
  annualCost: ["costTotalAnnual", "annualOperatingCost"],
};

/** Relation types a screen asks the server for by key; "" when there is none. */
const LINKS = {
  applicationData: ["relAppToDataObj", "govorgRel119"],
  providerProduct: ["relProviderToITC", "govorgRel808"],
  productCategory: ["relITCToTechCat", ""],
} as const;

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

export function linkKey(role: keyof typeof LINKS): string {
  return LINKS[role][govorg ? 1 : 0];
}

/** The field of a role; "", which no card has, when the metamodel has none. */
export function fieldKey(role: FieldRole): string {
  return FIELDS[role][govorg ? 1 : 0];
}
