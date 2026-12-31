import { afterEach, describe, expect, it } from "vitest";
import { restingStyle } from "./restingStyle";

function page(css: string, html: string): Element {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
}

afterEach(() => {
  document.head.querySelectorAll("style").forEach((s) => s.remove());
  document.body.innerHTML = "";
});

describe("restingStyle", () => {
  it("reads the app's rule where a browser default has the higher specificity", () => {
    const button = page(".a { text-align: left; }", '<button class="a">x</button>');
    expect(restingStyle(button)).toHaveStyle({ textAlign: "left" });
  });

  it("lets a later rule win and leaves out states and other elements", () => {
    const el = page(
      ".a { color: red; } .a { color: blue; } .a:hover { color: green; } .b { color: black; }",
      '<p class="a">x</p>',
    );
    expect(restingStyle(el).style.color).toBe("blue");
  });

  it("keeps a font size declared after a font shorthand", () => {
    const el = page(".a { font: inherit; font-size: 0.7rem; }", '<a class="a">x</a>');
    expect(restingStyle(el).style.fontSize).toBe("0.7rem");
  });
});
