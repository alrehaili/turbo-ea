import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import { keyboardFocusIsVisible } from "@/test/keyboardFocus";
import { MoneyPair, MoneyText, useMoneyMetric } from "./MoneyText";

vi.mock("@/hooks/useCurrency", async () => {
  const { moneyCompact, moneyExact } = await import("@/lib/money");
  return {
    useCurrency: () => ({
      currency: "SAR",
      fmt: { format: (v: number) => moneyExact(v, "SAR", "en") },
      fmtShort: (v: number) => moneyCompact(v, "SAR", "en"),
    }),
  };
});

const plain = (text: string | null | undefined) =>
  (text ?? "").replace(/[\u2066-\u2069]/g, "").replace(/\u00a0/g, " ");

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("MoneyText", () => {
  it("shows the short amount, says the full one and offers the exact one by keyboard", async () => {
    keyboardFocusIsVisible();
    const { container } = render(<MoneyText value={-1_250_000} />);
    expect(plain(container.querySelector("[aria-hidden]")?.textContent)).toBe("\u20c1 -1.25 M");
    expect(screen.getByText("-1,250,000 Saudi riyals")).toBeInTheDocument();
    expect(container.querySelector("[data-money]")).toHaveAttribute("data-money", "SAR -1250000");
    await userEvent.tab();
    expect(plain((await screen.findByRole("tooltip")).textContent)).toBe("\u20c1 -1,250,000");
  });

  it("is plain text when nothing was shortened", () => {
    const { container } = render(<MoneyText value={0} />);
    expect(plain(container.textContent)).toBe("\u20c1 0");
    expect(container.childElementCount).toBe(0);
  });

  it("puts its label around the short and the spoken amount alike", () => {
    const label = (amount: string) => `Max: ${amount}`;
    const { container, rerender } = render(<MoneyText value={1_250_000} label={label} />);
    expect(plain(container.querySelector("[aria-hidden]")?.textContent)).toBe("Max: \u20c1 1.25 M");
    expect(screen.getByText("Max: 1,250,000 Saudi riyals")).toBeInTheDocument();
    rerender(<MoneyText value={0} label={label} />);
    expect(plain(container.textContent)).toBe("Max: \u20c1 0");
  });

  it("uses an amount's own currency, and no tab stop inside a control", () => {
    const { container } = render(<MoneyText value={5_000} currency="USD" focusable={false} />);
    expect(container.querySelector("[aria-hidden]")).toHaveTextContent("$5K");
    expect(screen.getByText("5,000 US dollars")).toBeInTheDocument();
    expect(container.querySelector("[tabindex]")).toBeNull();
  });
});

describe("MoneyPair", () => {
  it("reads spend against plan in full, each derived side italic", () => {
    const { container } = render(
      <MoneyPair actual={1_500_000} planned={2_100_000} currency="SAR" derivedPlanned />,
    );
    const pair = container.querySelector("bdi[dir]")!;
    expect(pair).toHaveAttribute("dir", "ltr");
    expect(plain(pair.textContent)).toBe("\u20c1 1.5 / 2.1 M");
    const [actual, planned] = pair.querySelectorAll("bdi");
    expect(actual).not.toHaveStyle({ fontStyle: "italic" });
    expect(planned).toHaveStyle({ fontStyle: "italic" });
    expect(
      screen.getByText("1,500,000 Saudi riyals actual, 2,100,000 Saudi riyals planned"),
    ).toBeInTheDocument();
  });

  it("says that nobody recorded the spending instead of calling it zero", () => {
    const { container } = render(<MoneyPair actual={null} planned={500} currency="USD" />);
    expect(container.querySelector("bdi[dir]")).toHaveTextContent("$— / 500");
    expect(screen.getByText("not recorded actual, 500 US dollars planned")).toBeInTheDocument();
  });

  it("runs right to left in Arabic", async () => {
    await i18n.changeLanguage("ar");
    const { container } = render(<MoneyPair actual={1} planned={2_000_000} currency="SAR" />);
    const pair = container.querySelector("bdi[dir]")!;
    expect(pair).toHaveAttribute("dir", "rtl");
    expect(plain(pair.textContent)).toBe("0 / 2 مليون \u20c1");
  });
});

describe("useMoneyMetric", () => {
  it("pairs the figure with the text a tile is announced by", () => {
    const { result } = renderHook(() => useMoneyMetric());
    expect(result.current(1_200_000).valueText).toBe("1,200,000 Saudi riyals");
  });
});
