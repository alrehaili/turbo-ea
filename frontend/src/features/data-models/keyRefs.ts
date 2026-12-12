import type { DmContent } from "@/types";

/** The relationships whose foreign key references ``keyId``. */
export function relationshipsReferencing(content: DmContent, keyId: string) {
  return content.relationships.filter((r) => r.referenced_key_id === keyId);
}
