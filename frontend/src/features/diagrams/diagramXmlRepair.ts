/**
 * Repair the cell ids of a stored diagram, so its lines find their shapes.
 *
 * A DrawIO cell with a user object is written as
 * `<object id="a" …><mxCell …/></object>`: DrawIO reads the id from the
 * **wrapper** and ignores one on the inner `<mxCell>`. The demo seed (and any
 * XML written by hand the same way) put it on the inner cell. DrawIO then gave
 * each card a new id, the lines still named the old one, and a line whose two
 * ends do not exist is not drawn at all — no error, just missing connectors.
 *
 * Done when a diagram is read, never by rewriting stored rows: the diagram the
 * server holds is untouched until the user saves it, and that save then keeps
 * the repaired ids.
 */

const WRAPPER_TAGS = ["object", "UserObject"];

function inner(wrapper: Element): Element | null {
  return wrapper.getElementsByTagName("mxCell")[0] ?? null;
}

/**
 * A diagram with that fault that was opened and saved: the cards carry the
 * ids DrawIO dealt out — "2", "3", … in document order, after the two root
 * cells — while the lines still name the seed's `c0`, `c1`, …. Reconnected
 * only when the whole pattern matches: the named cell is absent, and the cell
 * DrawIO numbered in its place carries a user object, as every card does (a
 * published diagram has lost its `cardId`s, so they cannot be asked for).
 */
function resavedTarget(ref: string, wrapped: Set<string>): string | null {
  const m = /^c(\d+)$/.exec(ref);
  if (!m) return null;
  const id = String(Number(m[1]) + 2);
  return wrapped.has(id) ? id : null;
}

/** Repairs one page's cells in place; ids are unique per page, not per file. */
function repairPage(page: Element): boolean {
  let changed = false;
  const wrappers = WRAPPER_TAGS.flatMap((tag) => Array.from(page.getElementsByTagName(tag)));
  const wrappedIds = new Set<string>();
  for (const wrapper of wrappers) {
    const cell = inner(wrapper);
    const innerId = cell?.getAttribute("id");
    if (cell && innerId && !wrapper.hasAttribute("id")) {
      wrapper.setAttribute("id", innerId);
      cell.removeAttribute("id");
      changed = true;
    }
    const id = wrapper.getAttribute("id");
    if (id) wrappedIds.add(id);
  }
  const cells = Array.from(page.getElementsByTagName("mxCell"));
  const ids = new Set(wrappedIds);
  for (const cell of cells) {
    const id = cell.getAttribute("id");
    if (id) ids.add(id);
  }
  for (const cell of cells) {
    if (cell.getAttribute("edge") !== "1") continue;
    for (const end of ["source", "target"]) {
      const ref = cell.getAttribute(end);
      if (!ref || ids.has(ref)) continue;
      const target = resavedTarget(ref, wrappedIds);
      if (!target) continue;
      cell.setAttribute(end, target);
      changed = true;
    }
  }
  return changed;
}

/**
 * The diagram with its lines reconnected, or the very same string when there
 * is nothing to repair or it cannot be read (a compressed page, bad XML).
 */
export function repairDiagramXml(xml: string): string {
  if (!xml || !/<(object|UserObject)[\s>]/.test(xml)) return xml;
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xml, "text/xml");
  } catch {
    return xml;
  }
  if (doc.getElementsByTagName("parsererror").length > 0) return xml;
  const models = Array.from(doc.getElementsByTagName("mxGraphModel"));
  let changed = false;
  for (const model of models) changed = repairPage(model) || changed;
  return changed ? new XMLSerializer().serializeToString(doc) : xml;
}

/** A diagram's `data` with its XML repaired; the same object when it needs nothing. */
export function withRepairedXml<T extends { data?: { xml?: string } | null }>(diagram: T): T {
  const xml = diagram.data?.xml;
  if (!xml) return diagram;
  const repaired = repairDiagramXml(xml);
  return repaired === xml ? diagram : { ...diagram, data: { ...diagram.data, xml: repaired } };
}
