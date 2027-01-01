import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({ api: { get: vi.fn() } }));

import { api } from "@/api/client";
import DiagramThumbnail from "./DiagramThumbnail";
import { diagramPreviewSvg } from "./xmlPreview";

const box = (id: string, label: string, x: number, extra = "") =>
  `<object id="${id}" label="${label}" cardId="k-${id}"><mxCell vertex="1" parent="1" style="rounded=1;fillColor=#0f7eb5;${extra}">` +
  `<mxGeometry x="${x}" y="0" width="180" height="60" as="geometry"/></mxCell></object>`;
const page = (body: string) => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${body}</root></mxGraphModel>`;
const EDGE = '<mxCell id="e" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>';
const parse = (svg: string | null) => new DOMParser().parseFromString(svg!, "image/svg+xml");

describe("diagramPreviewSvg", () => {
  it("draws the boxes, their names and the line between them", () => {
    const doc = parse(diagramPreviewSvg(page(box("a", "CRM", 0) + box("b", "ERP", 300) + EDGE)));
    expect(doc.querySelector("svg")!.getAttribute("viewBox")).toBe("-24 -24 528 108");
    expect(Array.from(doc.querySelectorAll("rect"), (r) => r.getAttribute("fill"))).toEqual(["#0f7eb5", "#0f7eb5"]);
    expect(Array.from(doc.querySelectorAll("text"), (t) => t.textContent)).toEqual(["CRM", "ERP"]);
    const line = doc.querySelector("line")!;
    expect(["x1", "y1", "x2", "y2"].map((k) => line.getAttribute(k))).toEqual(["90", "30", "390", "30"]);
  });

  it("writes a name as text, never as markup", () => {
    const svg = diagramPreviewSvg(page(box("a", "A &amp;lt; B &amp;amp; C", 0)))!;
    expect(parse(svg).querySelector("text")!.textContent).toBe("A < B & C");
    const hostile = diagramPreviewSvg(page(box("a", "x&lt;script&gt;alert(1)&lt;/script&gt;", 0)))!;
    expect(parse(hostile).querySelector("script")).toBeNull();
  });

  it.each([
    ["nothing", ""],
    ["text that is not XML", "<mxGraphModel"],
    ["a compressed page", '<mxfile><diagram id="p">7VpNc9owEP01</diagram></mxfile>'],
    ["an empty page", page("")],
  ])("gives no picture for %s", (_what, xml) => {
    expect(diagramPreviewSvg(xml)).toBeNull();
  });
});

describe("DiagramThumbnail", () => {
  let show: (...seen: boolean[]) => void = () => {};
  const observed = vi.fn();
  const disconnected = vi.fn();
  beforeEach(() => {
    observed.mockReset();
    disconnected.mockReset();
    vi.mocked(api.get).mockReset();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          show = (...seen) => cb((seen.length ? seen : [true]).map((isIntersecting) => ({ isIntersecting })));
        }
        observe = observed;
        disconnect = disconnected;
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  const diagram = { id: "d1", name: "Landscape", thumbnail: undefined, updated_at: "2026-01-01" };

  it("shows the stored thumbnail without reading the file", () => {
    render(<DiagramThumbnail diagram={{ ...diagram, thumbnail: "data:image/svg+xml;base64,AAA" }} />);
    expect(screen.getByRole("img", { name: "Landscape" })).toHaveAttribute("src", "data:image/svg+xml;base64,AAA");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("draws one from the file once the card is in view", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { xml: page(box("a", "CRM", 0)) } } as never);
    render(<DiagramThumbnail diagram={diagram} />);
    expect(api.get).not.toHaveBeenCalled();
    act(() => show());
    expect((await screen.findByRole("img", { name: "Landscape" })).getAttribute("src")).toContain("CRM");
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("/diagrams/d1");
  });

  it("shows a thumbnail stored as plain SVG, whole and on white paper", () => {
    render(<DiagramThumbnail diagram={{ ...diagram, thumbnail: '<svg id="x"/>' }} />);
    const img = screen.getByRole("img", { name: "Landscape" });
    expect(img).toHaveAttribute("src", `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg id="x"/>')}`);
    expect(img).toHaveStyle({ maxWidth: "100%", maxHeight: "100%" });
    expect(img.parentElement).toHaveStyle({
      backgroundColor: "rgb(255, 255, 255)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    });
    expect(observed).not.toHaveBeenCalled();
  });

  it("waits for a card that is out of view, and stops watching once it was seen", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { xml: page(box("a", "CRM", 0)) } } as never);
    render(<DiagramThumbnail diagram={diagram} />);
    act(() => show(false));
    expect(api.get).not.toHaveBeenCalled();
    expect(disconnected).not.toHaveBeenCalled();
    act(() => show(false, true));
    expect(await screen.findByRole("img", { name: "Landscape" })).toBeInTheDocument();
    expect(disconnected).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.get).mock.calls[0][1]).toEqual({ signal: expect.any(AbortSignal) });
  });

  it("stops watching when the card goes away", () => {
    const { unmount } = render(<DiagramThumbnail diagram={diagram} />);
    expect(observed).toHaveBeenCalledTimes(1);
    unmount();
    expect(disconnected).toHaveBeenCalledTimes(1);
  });

  it("starts watching when the stored thumbnail is gone", () => {
    const { rerender } = render(<DiagramThumbnail diagram={{ ...diagram, thumbnail: "data:image/png;base64,AAA" }} />);
    expect(observed).not.toHaveBeenCalled();
    rerender(<DiagramThumbnail diagram={diagram} />);
    expect(observed).toHaveBeenCalledTimes(1);
  });

  it("keeps the icon when the file cannot be read", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("gone"));
    render(<DiagramThumbnail diagram={diagram} />);
    act(() => show());
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.getByText("schema")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Landscape" })).toBeNull();
  });
});
