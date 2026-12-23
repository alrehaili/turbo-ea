import { typeKey } from "@/lib/semantics";

/** The card types the compliance filter offers. */
export const complianceCardTypes = (): string[] => ["Application", typeKey("technologyProduct")];
