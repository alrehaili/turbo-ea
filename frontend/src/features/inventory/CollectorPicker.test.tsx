import { useState } from "react";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/render";
import CollectorPicker from "./CollectorPicker";

const DOMAINS = [
  { key: "apps", label: "Apps", types: [{ key: "Application", label: "Application" }, { key: "Interface", label: "Interface" }] },
  { key: "tech", label: "Technology", types: [{ key: "Server", label: "Server" }] },
];
const onChange = vi.fn();
function Picker(props: Partial<Parameters<typeof CollectorPicker>[0]>) {
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    <CollectorPicker
      domains={DOMAINS}
      chosen={chosen}
      disabled={false}
      onChange={(next) => {
        onChange(next);
        setChosen(next);
      }}
      {...props}
    />
  );
}

describe("choosing building blocks", () => {
  it("takes a whole domain with one click, and shows it as chosen", async () => {
    const { user } = renderWithProviders(<Picker />);
    expect(screen.getByRole("group", { name: "Domains" })).toBeInTheDocument();
    const apps = screen.getByRole("button", { name: "Apps" });
    expect(apps).toHaveAttribute("aria-pressed", "false");
    await user.click(apps);
    expect(onChange).toHaveBeenLastCalledWith(["Application", "Interface"]);
    expect(screen.getByRole("button", { name: "Apps" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Technology" })).toHaveAttribute("aria-pressed", "false");
  });

  it("lists the blocks under their domain, and stays open", async () => {
    const { user } = renderWithProviders(<Picker />);
    await user.click(screen.getByRole("combobox", { name: "Building blocks" }));
    expect(screen.getByRole("listbox")).toHaveTextContent("AppsApplicationInterfaceTechnologyServer");
    await user.click(screen.getByRole("option", { name: "Interface" }));
    await user.click(screen.getByRole("option", { name: "Server" }));
    expect(onChange).toHaveBeenLastCalledWith(["Interface", "Server"]);
    expect(screen.getByRole("option", { name: "Server" })).toHaveAttribute("aria-selected", "true");
  });

  it("has its own texts unless another page brings some", () => {
    const { unmount } = renderWithProviders(<Picker />);
    expect(screen.getByText("Data collectors")).toBeInTheDocument();
    expect(screen.getByText(/^Choose domains or building blocks/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("All building blocks")).toBeInTheDocument();
    unmount();
    renderWithProviders(<Picker title="Blocks" hint="Pick some" placeholder="" disabled />);
    expect(screen.getByText("Blocks")).toBeInTheDocument();
    expect(screen.getByText("Pick some")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("All building blocks")).toBeNull();
    expect(screen.getByRole("combobox")).toBeDisabled();
  });
});
