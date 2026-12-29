/** How an element of a reference model is found and shown in a picker: by its
 * code or its name, best match first. */
import type { HTMLAttributes, Key } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { searchRank } from "@/lib/searchRank";
import type { ReferenceModelItem } from "@/types";

type Item = Pick<ReferenceModelItem, "id" | "code" | "name">;

/** The elements whose code or name contains `query`, best match first. */
export function filterReferenceItems<T extends Item>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items
    .filter((i) => i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
    .map((item, index) => ({
      item,
      index,
      rank: Math.min(searchRank(item.code, q), searchRank(item.name, q)),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.item);
}

export function renderReferenceItem(props: HTMLAttributes<HTMLLIElement> & { key?: Key }, item: Item) {
  // MUI puts a key among the props; the element id is the stable one.
  const rest = { ...props };
  delete rest.key;
  return (
    <li {...rest} key={item.id}>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
        <Typography variant="body2" fontFamily="monospace" dir="ltr">
          {item.code}
        </Typography>
        <Typography dir="auto" variant="body2" color="text.secondary">
          {item.name}
        </Typography>
      </Box>
    </li>
  );
}
