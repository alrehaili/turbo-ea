/**
 * Which inventory cards may already be what a concept describes, by name only.
 * It decides what is shown to a person before a card is made; it never links.
 */
import { searchRank } from "@/lib/searchRank";

export interface NamedCard {
  id: string;
  name: string;
  type: string;
}

export const MAX_SIMILAR = 5;

const fold = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** The same name, whatever its spacing and letter case. */
export const sameName = (a: string, b: string) => fold(a) === fold(b);

/** The words that carry meaning, without a plural "s": "Customer Orders" → customer, order. */
export function keyWords(name: string): string[] {
  return fold(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2)
    .map((w) => (/^[a-z]{4,}s$/.test(w) && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/** The longest word of a name of several words, or its singular: a second search, wider than the whole name. */
export function widerSearch(name: string): string | null {
  const word = keyWords(name).reduce((best, w) => (w.length > best.length ? w : best), "");
  return word && word !== fold(name) ? word : null;
}

/** Same name first, then one name within the other, then a shared word. */
export function similarCards<T extends NamedCard>(name: string, cards: T[]): T[] {
  const words = keyWords(name);
  const closeness = (c: T) => {
    if (sameName(c.name, name)) return 0;
    if (searchRank(c.name, name) >= 0 || searchRank(name, c.name) >= 0) return 1;
    const theirs = keyWords(c.name);
    const common = words.filter((w) => theirs.includes(w)).length;
    return common && common >= Math.min(words.length, theirs.length) ? 2 : -1;
  };
  const unique = [...new Map(cards.map((c) => [c.id, c])).values()];
  return unique
    .map((card) => ({ card, rank: closeness(card) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.card.name.localeCompare(b.card.name))
    .slice(0, MAX_SIMILAR)
    .map((x) => x.card);
}
