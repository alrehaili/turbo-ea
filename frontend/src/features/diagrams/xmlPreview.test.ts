/** The picture drawn from a diagram's file: what stands where, in which colour, and how a name is broken. */
import { describe, expect, it } from "vitest";
import { diagramPreviewSvg } from "./xmlPreview";

const page = (body: string) =>
  `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${body}</root></mxGraphModel>`;
type Rect = [x: number, y: number, width: number, height: number];
const geometry = ([x, y, w, h]: Rect) => `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>`;
const shape = (id: string, at: Rect, { style = "", value = "", parent = "1" } = {}) =>
  `<mxCell id="${id}" value="${value}" vertex="1" parent="${parent}" style="${style}">${geometry(at)}</mxCell>`;
const edge = (ends: string) => `<mxCell id="e-${ends.length}" edge="1" parent="1" ${ends}/>`;

const picture = (body: string) => {
  const svg = diagramPreviewSvg(page(body));
  expect(svg).not.toBeNull();
  return new DOMParser().parseFromString(svg!, "image/svg+xml");
};
const attrs = (el: Element | null, ...names: string[]) => names.map((n) => el?.getAttribute(n));
/** The lines a name is written on in a box 100 wide, which has room for 12 characters. */
const nameLines = (value: string, width = 100) =>
  Array.from(picture(shape("a", [0, 0, width, 40], { value })).querySelectorAll("tspan"), (t) => t.textContent);

describe("diagramPreviewSvg — shapes", () => {
  it("draws one rounded box in its own colours, with room around it", () => {
    const style = "rounded=1;fillColor=#0f7eb5;strokeColor=#123456;";
    expect(diagramPreviewSvg(page(shape("a", [10, 20, 100, 40], { style })))).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -4 148 88" width="148" height="88">' +
        '<rect x="10" y="20" width="100" height="40" rx="8" fill="#0f7eb5" stroke="#123456" stroke-width="1.5"/></svg>',
    );
  });

  it("joins the middles of two boxes and leaves out a line with a missing end", () => {
    const boxes = shape("a", [0, 0, 100, 40]) + shape("b", [0, 100, 60, 20]);
    const edges =
      edge('source="a" target="b"') + edge('source="b" target="a"') + edge('source="a" target="gone"') + edge('target="b"');
    expect(diagramPreviewSvg(page(boxes + edges))).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -24 148 168" width="148" height="168">' +
        '<line x1="50" y1="20" x2="30" y2="110" stroke="#999999" stroke-width="2"/>' +
        '<line x1="30" y1="110" x2="50" y2="20" stroke="#999999" stroke-width="2"/>' +
        '<rect x="0" y="0" width="100" height="40" rx="0" fill="white" stroke="#999999" stroke-width="1.5"/>' +
        '<rect x="0" y="100" width="60" height="20" rx="0" fill="white" stroke="#999999" stroke-width="1.5"/></svg>',
    );
  });

  it("draws an ellipse as one, and ignores colours that are not colours", () => {
    const doc = picture(shape("a", [10, 20, 100, 40], { style: "ellipse;fillColor=none;strokeColor=default" }));
    expect(doc.querySelector("rect")).toBeNull();
    expect(attrs(doc.querySelector("ellipse"), "cx", "cy", "rx", "ry", "fill", "stroke")).toEqual([
      "60",
      "40",
      "50",
      "20",
      "white",
      "#999999",
    ]);
  });

  it("draws no box around plain text, wherever the style says so", () => {
    for (const style of ["text;fillColor=#0f7eb5", "html=1;text"]) {
      const doc = picture(shape("a", [0, 0, 100, 40], { style, value: "Note" }));
      expect(doc.querySelector("rect, ellipse")).toBeNull();
      expect(doc.documentElement.textContent).toBe("Note");
      expect(doc.querySelector("text")!.getAttribute("fill")).toBe("black");
    }
    expect(picture(shape("a", [0, 0, 100, 40], { style: "textOpacity=50" })).querySelector("rect")).not.toBeNull();
  });

  it("places a shape inside its container", () => {
    const doc = picture(shape("p", [100, 200, 200, 100]) + shape("c", [10, 20, 50, 30], { parent: "p" }));
    expect(attrs(doc.querySelectorAll("rect")[1], "x", "y", "width", "height")).toEqual(["110", "220", "50", "30"]);
  });

  it.each([
    ["a shape without a width", shape("a", [0, 0, 0, 40])],
    ["a shape without a height", shape("a", [0, 0, 40, 0])],
    ["a shape without a place", '<mxCell id="a" vertex="1" parent="1"/>'],
    ["a cell that is no shape", `<mxCell id="a" parent="1">${geometry([0, 0, 40, 40])}</mxCell>`],
    [
      "the label of a line",
      '<mxCell id="a" vertex="1" parent="1"><mxGeometry relative="1" width="40" height="40" as="geometry"/></mxCell>',
    ],
  ])("leaves out %s", (_what, body) => {
    expect(diagramPreviewSvg(page(body))).toBeNull();
  });

  it("draws up to 400 shapes and nothing beyond", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => shape(`s${i}`, [i, 0, 10, 10])).join("");
    expect(picture(many(400)).querySelectorAll("rect")).toHaveLength(400);
    expect(diagramPreviewSvg(page(many(401)))).toBeNull();
  });
});

describe("diagramPreviewSvg — names", () => {
  it("takes the card's name first, then the label, then the cell's value", () => {
    const wrapped = (names: string) =>
      picture(`<object id="a" ${names}><mxCell vertex="1" parent="1" value="Value">${geometry([0, 0, 100, 40])}</mxCell></object>`)
        .documentElement.textContent;
    expect(wrapped('cardName="Name" label="Label"')).toBe("Name");
    expect(wrapped('label="Label"')).toBe("Label");
    expect(wrapped("")).toBe("Value");
  });

  it("reads the first line that has text out of a rich label", () => {
    expect(nameLines("&lt;b&gt;CRM&lt;/b&gt;&lt;br&gt;second")).toEqual(["CRM"]);
    expect(nameLines("&lt;div&gt;  &lt;/div&gt;&lt;div&gt; Real &lt;/div&gt;")).toEqual(["Real"]);
  });

  it("escapes what would be markup", () => {
    const svg = diagramPreviewSvg(page(shape("a", [0, 0, 200, 40], { value: "A &amp;gt; &quot;B&quot;" })));
    expect(svg).toContain(">A &gt; &quot;B&quot;</tspan>");
  });

  it.each([
    ["keeps a name that just fits", "Exactly  12c", ["Exactly  12c"]],
    ["breaks at a word", "Customer Portal", ["Customer", "Portal"]],
    ["takes any number of spaces as one", "Customer   Portal", ["Customer", "Portal"]],
    ["fills a line to its end and stops after two", "Ordering and Billing System of it", ["Ordering and", "Billing…"]],
    ["cuts a long word", "Supercalifragilistic", ["Supercalifra…"]],
    ["lets a word run over by two characters", "Fourteenletter", ["Fourteenletter"]],
  ])("%s", (_what, value, expected) => {
    expect(nameLines(value)).toEqual(expected);
  });

  it("gives a narrow box room for six characters", () => {
    expect(nameLines("Portal", 20)).toEqual(["Portal"]);
  });

  it("centres one line, and two lines around the middle", () => {
    const at = (value: string, style = "") => {
      const spans = picture(shape("a", [10, 50, 100, 40], { value, style })).querySelectorAll("tspan");
      return Array.from(spans, (t) => [Number(t.getAttribute("x")), Number(Number(t.getAttribute("y")).toFixed(3))]);
    };
    expect(at("CRM")).toEqual([[60, 74.9]]);
    expect(at("Customer Portal")).toEqual([
      [60, 66.5],
      [60, 83.3],
    ]);
    // A container is named in its header.
    expect(at("Area", "swimlane;startSize=30")).toEqual([[60, 68]]);
  });

  it("writes in the ink that reads on the fill", () => {
    const ink = (style: string) =>
      picture(shape("a", [0, 0, 100, 40], { value: "CRM", style })).querySelector("text")!.getAttribute("fill");
    expect(ink("fillColor=#0f2035")).toBe("#ffffff");
    expect(ink("fillColor=#ffffff")).toBe("#000000");
    expect(ink("")).toBe("black");
  });

  it("writes every name of a diagram and nothing between them", () => {
    const doc = picture(shape("a", [0, 0, 100, 40], { value: "Customer Portal" }) + shape("b", [200, 0, 100, 40], { value: "ERP" }));
    expect(doc.documentElement.textContent).toBe("CustomerPortalERP");
  });
});
