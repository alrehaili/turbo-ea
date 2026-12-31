/**
 * A small picture of a diagram drawn straight from its stored XML, for the
 * gallery card of a diagram that has no thumbnail yet: DrawIO writes one on
 * save, so a diagram that was imported, seeded or created through the API has
 * none until someone saves it in the editor.
 *
 * It shows the first page's boxes, their names and the lines between them. It
 * is not a DrawIO renderer: every shape is a box or an ellipse and every line
 * runs straight. A file it cannot read (a compressed page) gives null.
 */
import { DEFAULT_LAYER_COLOR } from "@/theme/tokens";
import { isHexColor, readableTextColor } from "@/lib/color";

interface Shape {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  style: string;
}

const PADDING = 24;
/** Above this the picture is noise at gallery size and slow to build. */
const MAX_SHAPES = 400;

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const styleValue = (style: string, key: string): string | undefined =>
  style
    .split(";")
    .find((part) => part.startsWith(`${key}=`))
    ?.slice(key.length + 1);

/** A label is HTML in DrawIO; only its first line of text is shown. */
function plainText(label: string): string {
  const doc = new DOMParser().parseFromString(label.replace(/<(br|div|p)\b/gi, "\n<$1"), "text/html");
  return (
    (doc.body.textContent ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? ""
  );
}

/** Break a name over at most two lines of the box it stands in. */
function wrap(text: string, perLine: number): string[] {
  if (text.length <= perLine) return [text];
  const lines = [""];
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (!last || last.length + word.length + 1 <= perLine) {
      lines[lines.length - 1] = last ? `${last} ${word}` : word;
    } else if (lines.length < 2) {
      lines.push(word);
    } else {
      lines[1] = `${last}…`;
      break;
    }
  }
  return lines.map((l) => (l.length > perLine + 2 ? `${l.slice(0, perLine)}…` : l));
}

export function diagramPreviewSvg(xml: string | null | undefined): string | null {
  if (!xml) return null;
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.querySelector("parsererror")) return null;
  const root = doc.querySelector("mxGraphModel > root");
  if (!root) return null;

  const shapes = new Map<string, Shape>();
  const lines: { source: string; target: string }[] = [];
  for (const cell of Array.from(root.querySelectorAll("mxCell"))) {
    const wrapper = cell.parentElement !== root ? cell.parentElement : null;
    const id = wrapper?.getAttribute("id") || cell.getAttribute("id") || "";
    if (cell.getAttribute("edge") === "1") {
      lines.push({ source: cell.getAttribute("source") ?? "", target: cell.getAttribute("target") ?? "" });
      continue;
    }
    const geometry = cell.querySelector("mxGeometry");
    if (cell.getAttribute("vertex") !== "1" || !geometry || geometry.getAttribute("relative") === "1") continue;
    const num = (name: string) => Number(geometry.getAttribute(name)) || 0;
    const parent = shapes.get(cell.getAttribute("parent") ?? "");
    const width = num("width");
    const height = num("height");
    if (width <= 0 || height <= 0) continue;
    shapes.set(id, {
      id,
      x: num("x") + (parent?.x ?? 0),
      y: num("y") + (parent?.y ?? 0),
      width,
      height,
      label: plainText(
        wrapper?.getAttribute("cardName") || wrapper?.getAttribute("label") || cell.getAttribute("value") || "",
      ),
      style: cell.getAttribute("style") ?? "",
    });
  }
  if (shapes.size === 0 || shapes.size > MAX_SHAPES) return null;

  const all = Array.from(shapes.values());
  const left = Math.min(...all.map((s) => s.x)) - PADDING;
  const top = Math.min(...all.map((s) => s.y)) - PADDING;
  const width = Math.max(...all.map((s) => s.x + s.width)) + PADDING - left;
  const height = Math.max(...all.map((s) => s.y + s.height)) + PADDING - top;

  const linePart = lines
    .map(({ source, target }) => {
      const a = shapes.get(source);
      const b = shapes.get(target);
      if (!a || !b) return "";
      return (
        `<line x1="${a.x + a.width / 2}" y1="${a.y + a.height / 2}" ` +
        `x2="${b.x + b.width / 2}" y2="${b.y + b.height / 2}" stroke="${DEFAULT_LAYER_COLOR}" stroke-width="2"/>`
      );
    })
    .join("");

  const shapePart = all
    .map((s) => {
      const fillValue = styleValue(s.style, "fillColor");
      const fill = fillValue && isHexColor(fillValue) ? fillValue : null;
      const isText = /(^|;)text(;|$)/.test(s.style);
      const strokeValue = styleValue(s.style, "strokeColor");
      const stroke = strokeValue && isHexColor(strokeValue) ? strokeValue : DEFAULT_LAYER_COLOR;
      const paint = `fill="${fill ?? "white"}" stroke="${stroke}" stroke-width="1.5"`;
      const cx = s.x + s.width / 2;
      const cy = s.y + s.height / 2;
      const box = isText
        ? ""
        : /(^|;)ellipse/.test(s.style)
          ? `<ellipse cx="${cx}" cy="${cy}" rx="${s.width / 2}" ry="${s.height / 2}" ${paint}/>`
          : `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" ` +
            `rx="${styleValue(s.style, "rounded") === "1" ? 8 : 0}" ${paint}/>`;
      if (!s.label) return box;
      // A container is named in its header, everything else in its middle.
      const isContainer = /(^|;)swimlane/.test(s.style);
      const size = 14;
      const text = wrap(s.label, Math.max(6, Math.floor(s.width / (size * 0.58))));
      const firstY = isContainer ? s.y + 18 : cy - ((text.length - 1) * size * 1.2) / 2 + size * 0.35;
      const tspans = text
        .map((line, i) => `<tspan x="${cx}" y="${firstY + i * size * 1.2}">${escapeXml(line)}</tspan>`)
        .join("");
      return (
        `${box}<text text-anchor="middle" font-family="sans-serif" font-size="${size}" font-weight="600" ` +
        `fill="${fill && !isText ? readableTextColor(fill) : "black"}">${tspans}</text>`
      );
    })
    .join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${width} ${height}" ` +
    `width="${width}" height="${height}">${linePart}${shapePart}</svg>`
  );
}
