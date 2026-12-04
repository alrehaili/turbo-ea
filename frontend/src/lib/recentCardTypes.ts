/**
 * The card types this browser created cards of most recently, newest first —
 * the Create Card dialog lists them above the layers so a repeat create is one
 * pick. A per-browser convenience only: never sent to the server, and any
 * storage failure (private mode, a full quota, a malformed value) reads as
 * "no recent types".
 */

export const RECENT_CARD_TYPES_KEY = "turboea.recentCardTypes";
export const RECENT_CARD_TYPES_MAX = 4;

export function readRecentCardTypes(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_CARD_TYPES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k): k is string => typeof k === "string" && k.length > 0)
      .slice(0, RECENT_CARD_TYPES_MAX);
  } catch {
    return [];
  }
}

/** Moves `typeKey` to the front, keeping at most `RECENT_CARD_TYPES_MAX`. */
export function rememberRecentCardType(typeKey: string): string[] {
  const next = [typeKey, ...readRecentCardTypes().filter((k) => k !== typeKey)].slice(
    0,
    RECENT_CARD_TYPES_MAX,
  );
  try {
    window.localStorage.setItem(RECENT_CARD_TYPES_KEY, JSON.stringify(next));
  } catch {
    // Not remembered: the picker simply shows no recent group next time.
  }
  return next;
}
