/**
 * Pure formatting helpers for the PPM portfolio board.
 *
 * Extracted from `PpmPortfolio.tsx` so they can be unit-tested and shared by the
 * authenticated board and the account-less portal board, which render the same
 * component. Nothing here touches React, the API client, or i18n.
 */

import { toLocalDate } from "@/lib/dates";
import {
  RAG_COLORS,
  STATUS_CHIP_COLORS,
  UNSET_VALUE_COLOR,
  WARNING_STRONG_COLOR,
  brand,
} from "@/theme/tokens";

export const RAG: Record<string, string> = {
  onTrack: RAG_COLORS.green,
  atRisk: WARNING_STRONG_COLOR,
  offTrack: RAG_COLORS.red,
};

/** A health dot with no report behind it, or a value the board does not know. */
export const RAG_NONE = UNSET_VALUE_COLOR;

export const RAG_LABEL: Record<string, string> = {
  onTrack: "health_onTrack",
  atRisk: "health_atRisk",
  offTrack: "health_offTrack",
};

/** Format a date string as "Q3'25" */
export function fmtQuarter(dateStr: string | null | undefined): string {
  const d = toLocalDate(dateStr);
  if (!d) return "\u2014";
  const q = Math.floor(d.getMonth() / 3) + 1;
  const y = String(d.getFullYear()).slice(2);
  return `Q${q}'${y}`;
}

/** Format a date as "Feb-26" style */
export function fmtMonthYear(dateStr: string): string {
  const d = toLocalDate(dateStr);
  if (!d) return "\u2014";
  const m = d.toLocaleString("en", { month: "short" });
  const y = String(d.getFullYear()).slice(2);
  return `${m}-${y}`;
}

export function getQuarters(startMonth: Date, months: number) {
  const qs: { label: string; start: Date; end: Date }[] = [];
  const cur = new Date(startMonth);
  const endDate = new Date(startMonth.getTime() + months * 30.44 * 86400000);
  while (cur < endDate) {
    const q = Math.floor(cur.getMonth() / 3) + 1;
    const qStart = new Date(cur.getFullYear(), (q - 1) * 3, 1);
    const qEnd = new Date(cur.getFullYear(), q * 3, 0);
    const label = `Q${q}'${String(cur.getFullYear()).slice(2)}`;
    if (!qs.length || qs[qs.length - 1].label !== label) {
      qs.push({ label, start: qStart, end: qEnd });
    }
    cur.setMonth(cur.getMonth() + 1);
  }
  return qs;
}

/**
 * The board's content width and page gutter.
 *
 * Shared by the authenticated page, the portal board and the portal banner above
 * it, so the portal name sits directly over the first column instead of floating
 * inset from it. The gutter deliberately matches `AppLayout`'s content padding —
 * a portal has no AppLayout, so without this the board runs to the viewport edge
 * and the filter row's floating labels collide with the banner.
 */
export const BOARD_MAX_WIDTH = 1800;
export const BOARD_GUTTER = { xs: 1.5, sm: 3 } as const;

// The brand blue for spend within budget, the error hue's dark step (red 800) for an overrun.
export const COST_BAR_COLOR = brand.primary;
export const COST_BAR_OVER = STATUS_CHIP_COLORS.error.text;
