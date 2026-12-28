import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResourcePanel from "./ResourcePanel";

const add = vi.fn();
const panel = (count: number) => (
  <ResourcePanel
    icon="link"
    title="Document Links"
    count={count}
    emptyText="No document links."
    action={<button onClick={add}>Add Link</button>}
  >
    <p>first link</p>
  </ResourcePanel>
);

describe("ResourcePanel", () => {
  it("folds its list and keeps the action, which does not fold it", async () => {
    const user = userEvent.setup();
    render(panel(1));
    const toggle = screen.getByRole("button", { name: /Document Links/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: "Add Link" }));
    expect(add).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Add Link" })).toBeInTheDocument();
  });

  it("is one line with its action and no toggle when there is nothing", () => {
    render(panel(0));
    expect(screen.getByText("No document links.")).toBeInTheDocument();
    expect(screen.queryByText("first link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Document Links/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Link" })).toBeInTheDocument();
  });
});
