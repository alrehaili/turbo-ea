import { describe, expect, it } from "vitest";
import type { DmContent } from "@/types";
import { capturedContent } from "./revisionSnapshot";

describe("published conceptual labels", () => {
  it("uses captured names without changing the live response or saved topology", () => {
    const content = {
      entities: [],
      traces: [{ card_id: "c", card: { id: "c", name: "Renamed", type: "DataObject" } }],
      context_refs: [
        { card_id: "p", card: { id: "p", name: "New process", type: "BusinessProcess", status: "ACTIVE" } },
      ],
      groups: [],
      concept_relationships: [{ id: "saved", label: "supplies" }],
      card_labels: { c: { name: "Customer", type: "DataObject" }, p: { name: "Process", type: "BusinessProcess" } },
    } as unknown as DmContent;
    const frozen = capturedContent(content);
    expect(frozen.traces[0].card?.name).toBe("Customer");
    expect(frozen.context_refs?.[0].card?.name).toBe("Process");
    expect(frozen.concept_relationships).toBe(content.concept_relationships);
    expect(content.traces[0].card?.name).toBe("Renamed");
  });
});
