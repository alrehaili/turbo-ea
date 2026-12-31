/**
 * The style the app's own stylesheets give an element at rest, on a detached
 * element: read it with `toHaveStyle`, or through `.style` where a value may be
 * `inherit` or follow a `font` shorthand, which jsdom computes away.
 *
 * jsdom's `getComputedStyle` is not enough for two questions a test asks:
 * - it ranks its built-in browser rules by specificity among the app's, so one
 *   for `button`, `a` or `tr` can win over a class (jsdom 29); in a browser an
 *   author rule always wins;
 * - an element that was just clicked still matches `:hover`, and shows its hover
 *   colours.
 *
 * Rules for a state (any pseudo-class) and rules in a media query are left out.
 */
export function restingStyle(element: Element): HTMLElement {
  const probe = document.createElement("div");
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof CSSStyleRule) || rule.selectorText.includes(":")) continue;
      if (!element.matches(rule.selectorText)) continue;
      // Backwards: jsdom lists a shorthand after its longhands, and `font: inherit`
      // set last would undo the `font-size` declared after it.
      for (const property of Array.from(rule.style).reverse()) {
        probe.style.setProperty(property, rule.style.getPropertyValue(property));
      }
    }
  }
  return probe;
}
