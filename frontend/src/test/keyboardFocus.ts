import { onTestFinished, vi } from "vitest";

/**
 * Makes `:focus-visible` match for the rest of the test, as it does in a browser
 * when focus arrives by keyboard. jsdom 29 answers "no" while the focus event is
 * being handled, which is when MUI asks before it opens a tooltip.
 */
export function keyboardFocusIsVisible(): void {
  const matches = Element.prototype.matches;
  const spy = vi.spyOn(Element.prototype, "matches").mockImplementation(function (
    this: Element,
    selector: string,
  ) {
    return selector === ":focus-visible" || matches.call(this, selector);
  });
  onTestFinished(() => spy.mockRestore());
}
