import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import { useCurrency } from "@/hooks/useCurrency";
import {
  MONEY_EXPORT_ATTR,
  moneyCompact,
  moneyExact,
  moneyMachine,
  moneyPair,
  moneySpoken,
} from "@/lib/money";

/** For screen readers only. */
const VISUALLY_HIDDEN_SX = {
  position: "absolute",
  width: 1,
  height: 1,
  p: 0,
  m: -1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
} as const;

/** Says a workspace amount in full: "1,200,000 Saudi riyals". */
export function useMoneySpoken(): (value: number) => string {
  const { i18n } = useTranslation();
  const { currency } = useCurrency();
  const locale = i18n?.language || "en";
  return (value) => moneySpoken(value, currency, locale);
}

/** What a `MetricCard` needs for an amount: the short figure and its full text. */
export function useMoneyMetric() {
  const spoken = useMoneySpoken();
  return (value: number) => ({ value: <MoneyText value={value} />, valueText: spoken(value) });
}

/**
 * A shortened amount. Pointing at it or tabbing to it shows the exact amount,
 * and a screen reader hears that one. An amount too small to shorten is text
 * alone. `currency` is for amounts that carry their own (benefits); the rest
 * use the workspace currency.
 */
export function MoneyText({
  value,
  currency,
  focusable = true,
  label = (amount) => amount,
}: {
  value: number;
  currency?: string;
  /** Off inside a button or link, which must not hold a second tab stop. */
  focusable?: boolean;
  /** Words around the amount, for the short and the spoken one: "Max: ⃁ 1.2 M". */
  label?: (amount: string) => string;
}) {
  const { i18n } = useTranslation();
  const workspace = useCurrency();
  const locale = i18n?.language || "en";
  const short = currency ? moneyCompact(value, currency, locale) : workspace.fmtShort(value);
  const exact = currency ? moneyExact(value, currency, locale) : workspace.fmt.format(value);
  if (short === exact) return <>{label(short)}</>;
  return (
    <Tooltip title={exact} placement="top" describeChild>
      <Box
        component="span"
        tabIndex={focusable ? 0 : undefined}
        sx={{ whiteSpace: "nowrap", position: "relative" }}
        {...{ [MONEY_EXPORT_ATTR]: moneyMachine(value, currency ?? workspace.currency) }}
      >
        <span aria-hidden="true">{label(short)}</span>
        <Box component="span" sx={VISUALLY_HIDDEN_SX}>
          {label(moneySpoken(value, currency ?? workspace.currency, locale))}
        </Box>
      </Box>
    </Tooltip>
  );
}

/**
 * Spend against plan in one unit, `⃁ 1.5 / 2.1 M`, with both exact amounts in
 * the tooltip. `actual` is null when nobody recorded one.
 */
export function MoneyPair({
  actual,
  planned,
  currency,
  derivedActual = false,
  derivedPlanned = false,
}: {
  actual: number | null;
  planned: number;
  currency: string;
  /** The figure is the total of the initiatives beneath: italic. */
  derivedActual?: boolean;
  derivedPlanned?: boolean;
}) {
  const { t, i18n } = useTranslation("common");
  const locale = i18n?.language || "en";
  const pair = moneyPair(actual, planned, currency, locale);
  const both = (format: typeof moneyExact) =>
    t("money.actualOfPlanned", {
      actual: actual === null ? t("money.notRecorded") : format(actual, currency, locale),
      planned: format(planned, currency, locale),
    });
  const figure = (text: string, derived: boolean) => (
    <Box component="bdi" sx={derived ? { fontStyle: "italic" } : undefined}>
      {text}
    </Box>
  );
  return (
    <Tooltip title={both(moneyExact)} placement="top" describeChild>
      <Box component="span" tabIndex={0} sx={{ whiteSpace: "nowrap", position: "relative" }}>
        <Box component="bdi" dir={pair.rtl ? "rtl" : "ltr"} aria-hidden="true">
          {pair.before}
          {figure(pair.actual, derivedActual)}
          {" / "}
          {figure(pair.planned, derivedPlanned)}
          {pair.after}
        </Box>
        <Box component="span" sx={VISUALLY_HIDDEN_SX}>
          {both(moneySpoken)}
        </Box>
      </Box>
    </Tooltip>
  );
}
