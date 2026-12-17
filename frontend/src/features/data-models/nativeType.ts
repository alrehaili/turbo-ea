import type { DmAttribute } from "@/types";

/** A missing source type stays unknown; a logical mapping is never a native type. */
export function reportedNativeType(attribute: DmAttribute): string | null {
  const native = attribute.native_type?.trim();
  if (!native || native === "NOT REPORTED" || attribute.physical?.native_type_reported === false) return null;
  return native;
}
