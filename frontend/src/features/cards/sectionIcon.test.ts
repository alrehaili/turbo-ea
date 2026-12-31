import { describe, expect, it } from "vitest";
import { DEFAULT_SECTION_ICON, sectionIcon } from "./sectionIcon";

describe("sectionIcon", () => {
  it.each([
    ["Reference Model Mapping", "schema"],
    ["Cost & Timeline", "payments"],
    ["Capability Assessment", "speed"],
    ["Beneficiaries & Channels", "devices"],
    ["Classification & Handling", "shield"],
    ["Core Information", "info"],
    ["Portfolio Assessment", "speed"],
    ["Lifecycle, Support & Licensing", "settings_suggest"],
    ["Costs, Usage & Supplier", "payments"],
    ["Connection & Exchange", "sync_alt"],
    ["Resilience & Recovery", "restore"],
  ])("tells %s apart", (name, icon) => {
    expect(sectionIcon(name)).toBe(icon);
  });

  it("keeps the general icon for a section it does not know", () => {
    expect(sectionIcon("Ours")).toBe(DEFAULT_SECTION_ICON);
  });
});
