import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/api/client";
import { currencySymbolOverride } from "@/lib/currency";
import { moneyCompact, moneyExact } from "@/lib/money";

/** What `fmt` offers: the exact amount as text (`lib/money.ts`). */
export type CurrencyFormatter = { format: (value: number) => string };

let _cache: string | null = null;
let _inflight: Promise<void> | null = null;
const _listeners = new Set<(c: string) => void>();

function notify(c: string) {
  _cache = c;
  for (const fn of _listeners) fn(c);
}

/**
 * Prime the cache from outside the hook (e.g. /settings/bootstrap on app boot)
 * so first-mount consumers skip their own GET.
 */
export function invalidateCurrency(c: string) {
  notify(c);
}

function _fetchOnce(): Promise<void> {
  if (_cache) return Promise.resolve();
  if (_inflight) return _inflight;
  _inflight = api
    .get<{ currency: string }>("/settings/currency")
    // Keep the "USD" default on a malformed/empty response: an undefined
    // currency makes every Intl.NumberFormat below throw, which would take
    // out every cost display on the page rather than one wrong symbol.
    .then((r) => { if (r?.currency) notify(r.currency); })
    .catch(() => {
      /* keep default */
    })
    .finally(() => {
      _inflight = null;
    });
  return _inflight;
}

export function useCurrency() {
  const [currency, setCurrency] = useState(_cache || "USD");
  const [loading, setLoading] = useState(!_cache);

  useEffect(() => {
    _listeners.add(setCurrency);
    if (!_cache) {
      _fetchOnce().finally(() => setLoading(false));
    }
    return () => {
      _listeners.delete(setCurrency);
    };
  }, []);

  // Amounts read in the application's language, not the browser's.
  const { i18n } = useTranslation();
  const locale = i18n?.language || "en";

  /** Currency symbol — override glyph (e.g. the Saudi Riyal sign) when one
   * applies, otherwise the symbol the formatter emits, e.g. "$", "€". */
  const symbol = useMemo(() => {
    const override = currencySymbolOverride(currency);
    if (override) return override;
    const parts = new Intl.NumberFormat(locale, { style: "currency", currency }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value || currency;
  }, [currency, locale]);

  /** The exact amount: "$1,200,000", "⃁ 1,200,000" (`moneyExact`). */
  const fmt = useMemo<CurrencyFormatter>(
    () => ({ format: (value) => moneyExact(value, currency, locale) }),
    [currency, locale],
  );

  /** The short amount for tight spaces: "$450K", "⃁ 1.2 M" (`moneyCompact`).
   * On a page prefer `<MoneyText>`, which also offers the exact amount. */
  const fmtShort = useCallback(
    (value: number) => moneyCompact(value, currency, locale),
    [currency, locale],
  );

  /** Call after admin changes the currency to update all consumers. */
  const invalidate = useCallback((newCurrency: string) => {
    notify(newCurrency);
  }, []);

  return { currency, loading, fmt, fmtShort, symbol, invalidate };
}
