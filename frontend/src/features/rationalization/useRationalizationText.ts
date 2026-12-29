import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { useCurrency } from "@/hooks/useCurrency";

/** A failed save in the reader's language, when the rule behind it has a text. */
export function useRationalizationError() {
  const { t } = useTranslation("reports");
  return useCallback(
    (error: unknown): string => {
      const message = error instanceof Error ? error.message : String(error);
      const detail = error instanceof ApiError ? (error.detail as { code?: string; cards?: string } | null) : null;
      return detail?.code
        ? t(`rationalization.error.${detail.code}`, { cards: detail.cards ?? "", defaultValue: message })
        : message;
    },
    [t],
  );
}

/** An amount, or why there is none: hidden is said, never shown as 0. */
export function useAmount() {
  const { t } = useTranslation("reports");
  const { fmt } = useCurrency();
  return useCallback(
    (value: number | null, visible = true): string =>
      !visible ? t("govorg.time.costHidden") : value === null ? "—" : fmt.format(value),
    [t, fmt],
  );
}

/** What a typed amount means; `undefined` when it is not one. */
export function parseAmount(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
