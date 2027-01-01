import { describe, expect, it } from "vitest";
import { repairDiagramXml, withRepairedXml } from "./diagramXmlRepair";

const ROOT = '<mxCell id="0"/><mxCell id="1" parent="0"/>';
const page = (body: string) => `<mxGraphModel><root>${ROOT}${body}</root></mxGraphModel>`;
const parse = (xml: string) => new DOMParser().parseFromString(xml, "text/xml");

const seededCard = (id: string, n: number) =>
  `<object label="App ${n}" cardId="card-${n}"><mxCell id="${id}" vertex="1" parent="1"><mxGeometry x="${n}" y="0" width="180" height="60" as="geometry"/></mxCell></object>`;
const savedCard = (id: string, n: number) =>
  `<object label="App ${n}" cardId="card-${n}" id="${id}"><mxCell vertex="1" parent="1"/></object>`;
const line = (source: string, target: string) =>
  `<mxCell id="e1" value="feeds" edge="1" parent="1" source="${source}" target="${target}"/>`;

/** The names of the shapes a line joins, resolved the way DrawIO resolves them. */
function ends(xml: string): (string | null)[] {
  const doc = parse(xml);
  const edge = doc.querySelector('mxCell[edge="1"]')!;
  const byId = (id: string | null) =>
    Array.from(doc.querySelectorAll("object")).find((o) => o.getAttribute("id") === id);
  return ["source", "target"].map((e) => byId(edge.getAttribute(e))?.getAttribute("label") ?? null);
}

describe("repairDiagramXml", () => {
  it("moves a card's id to the element DrawIO reads it from, so the line finds both cards", () => {
    const xml = page(seededCard("c0", 0) + seededCard("c1", 1) + line("c1", "c0"));
    expect(ends(xml)).toEqual([null, null]);
    const fixed = repairDiagramXml(xml);
    expect(ends(fixed)).toEqual(["App 1", "App 0"]);
    expect(parse(fixed).querySelector("object > mxCell")!.hasAttribute("id")).toBe(false);
    // Everything else on the shapes and the line is kept.
    expect(fixed).toContain('value="feeds"');
    expect(parse(fixed).querySelector("mxGeometry")!.getAttribute("width")).toBe("180");
  });

  it("reconnects the lines of a diagram saved after DrawIO had renumbered its cards", () => {
    const xml = page(savedCard("2", 0) + savedCard("3", 1) + line("c1", "c0"));
    expect(ends(repairDiagramXml(xml))).toEqual(["App 1", "App 0"]);
  });

  it("counts past nine when it looks for a renumbered card, and reads only the seed's own ids", () => {
    const cards = savedCard("2", 0) + savedCard("12", 10);
    expect(ends(repairDiagramXml(page(cards + line("c10", "c0"))))).toEqual(["App 10", "App 0"]);
    for (const other of ["xc0", "c0x"]) {
      const xml = page(cards + line(other, "2"));
      expect(repairDiagramXml(xml)).toBe(xml);
    }
  });

  it("leaves a line end alone when the renumbered cell is missing or is a plain shape", () => {
    const shape = '<mxCell id="3" value="Note" vertex="1" parent="1"/>';
    for (const xml of [
      page(savedCard("2", 0) + line("c9", "c8")),
      page(savedCard("2", 0) + shape + line("c1", "c1")),
      page(savedCard("2", 0) + line("other", "x-2")),
    ]) {
      expect(repairDiagramXml(xml)).toBe(xml);
    }
  });

  it("returns a sound diagram unchanged, including one that really has a cell called c0", () => {
    const sound = page(savedCard("c0", 0) + savedCard("2", 1) + line("c0", "2"));
    expect(repairDiagramXml(sound)).toBe(sound);
    const plain = page('<mxCell id="a" vertex="1" parent="1"/>');
    expect(repairDiagramXml(plain)).toBe(plain);
  });

  it("repairs each page of a file by itself", () => {
    const file = `<mxfile><diagram name="A">${page(seededCard("c0", 0) + seededCard("c1", 1) + line("c0", "c1"))}</diagram><diagram name="B">${page(savedCard("2", 2) + savedCard("3", 3) + line("c0", "c1"))}</diagram></mxfile>`;
    const pages = Array.from(parse(repairDiagramXml(file)).querySelectorAll("mxGraphModel"));
    expect(ends(pages[0].outerHTML)).toEqual(["App 0", "App 1"]);
    expect(ends(pages[1].outerHTML)).toEqual(["App 2", "App 3"]);
  });

  it("returns what it cannot read as it is", () => {
    for (const xml of ["", "<object", "<object><mxCell"]) expect(repairDiagramXml(xml)).toBe(xml);
  });
});

describe("withRepairedXml", () => {
  it("replaces only the XML, and keeps the object when there is nothing to repair", () => {
    const xml = page(seededCard("c0", 0) + seededCard("c1", 1) + line("c0", "c1"));
    const broken = { id: "d1", data: { xml, notation: "standard" } };
    const fixed = withRepairedXml(broken);
    expect(fixed).toMatchObject({ id: "d1", data: { notation: "standard" } });
    expect(ends(fixed.data.xml)).toEqual(["App 0", "App 1"]);
    expect(broken.data.xml).toBe(xml);
    expect(withRepairedXml(fixed)).toBe(fixed);
    const empty = { data: {} };
    expect(withRepairedXml(empty)).toBe(empty);
  });
});
