import type { DmContent } from "@/types";

/** Project only the immutable snapshot; live labels are kept solely for drift notes. */
export function capturedContent(content: DmContent): DmContent {
  const labels = content.card_labels ?? {};
  return {
    ...content,
    traces: content.traces.map((row) => ({
      ...row,
      card: labels[row.card_id] ? { id: row.card_id, ...labels[row.card_id] } : row.card,
    })),
    context_refs: content.context_refs?.map((row) => ({
      ...row,
      card: labels[row.card_id]
        ? { id: row.card_id, status: row.card?.status ?? "ACTIVE", ...labels[row.card_id] }
        : row.card,
    })),
    groups: content.groups?.map((row) => ({
      ...row,
      domain_card:
        row.domain_card_id && labels[row.domain_card_id]
          ? { id: row.domain_card_id, status: row.domain_card?.status ?? "ACTIVE", ...labels[row.domain_card_id] }
          : row.domain_card,
    })),
  };
}
