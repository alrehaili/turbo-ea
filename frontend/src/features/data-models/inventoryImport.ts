/**
 * Import from inventory — turns the person's reviewed choices into ONE command.
 *
 * Pure: the dialog owns the choices, this owns the ops. Each picked card
 * becomes an entity (its description as the definition) linked back to the
 * card by a `realizes_concept` trace; each kept attribute card becomes a
 * nullable column of the chosen type. With `addKey`, each entity also gets an
 * identifier column as its primary key. Nothing is matched by name: the
 * inventory is read only when the person asks, and later inventory changes are
 * never copied in.
 */
import type { DmInventoryProposal, DmOp } from "@/types";

export interface ImportAttributeChoice {
  cardId: string;
  name: string;
  description: string | null;
  include: boolean;
  logicalType: string;
}

export interface ImportEntityChoice {
  cardId: string;
  name: string;
  description: string | null;
  attributes: ImportAttributeChoice[];
}

/** The dialog's starting point: every attribute kept, typed as text. */
export function initialChoices(proposal: DmInventoryProposal[]): ImportEntityChoice[] {
  return proposal.map((p) => ({
    cardId: p.card.id,
    name: p.card.name,
    description: p.card.description,
    attributes: p.attributes.map((a) => ({
      cardId: a.card_id,
      name: a.name,
      description: a.description,
      include: true,
      logicalType: "text",
    })),
  }));
}

const fold = (s: string) => s.trim().toLocaleLowerCase();

/**
 * Entity names that would clash: with an entity already in the model, or with
 * another row of the import. Keys are the choice's card id.
 */
export function nameClashes(choices: ImportEntityChoice[], existingNames: string[]): Set<string> {
  const taken = new Set(existingNames.map(fold));
  const counts = new Map<string, number>();
  choices.forEach((c) => counts.set(fold(c.name), (counts.get(fold(c.name)) ?? 0) + 1));
  return new Set(
    choices.filter((c) => taken.has(fold(c.name)) || (counts.get(fold(c.name)) ?? 0) > 1).map((c) => c.cardId),
  );
}

/** A key column name not already used by the entity's kept attributes. */
export function keyColumnName(entity: ImportEntityChoice): string {
  const used = new Set(entity.attributes.filter((a) => a.include).map((a) => fold(a.name)));
  if (!used.has("id")) return "id";
  const base = `${entity.name.trim().toLocaleLowerCase().replace(/\s+/g, "_")}_id`;
  let name = base;
  for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
  return name;
}

export interface ImportPlan {
  ops: DmOp[];
  /** New entity ids, in the order of the choices, for placing them on the canvas. */
  entityIds: string[];
}

export function buildImportOps(
  choices: ImportEntityChoice[],
  opts: { addKey: boolean },
  newId: () => string = () => crypto.randomUUID(),
): ImportPlan {
  const ops: DmOp[] = [];
  const entityIds: string[] = [];
  for (const c of choices) {
    const entityId = newId();
    const name = c.name.trim();
    entityIds.push(entityId);
    ops.push({ op: "entity.create", id: entityId, name, definition: c.description || null });
    if (opts.addKey) {
      const keyColumn = newId();
      ops.push({
        op: "attribute.create",
        id: keyColumn,
        entity_id: entityId,
        name: keyColumnName(c),
        logical_type: "identifier",
        nullable: false,
      });
      ops.push({ op: "key.set", entity_id: entityId, kind: "primary", name: `PK_${name}`, members: [keyColumn] });
    }
    for (const a of c.attributes) {
      if (!a.include) continue;
      ops.push({
        op: "attribute.create",
        id: newId(),
        entity_id: entityId,
        name: a.name.trim(),
        logical_type: a.logicalType,
        nullable: true,
        definition: a.description || null,
      });
    }
    ops.push({
      op: "trace.create",
      id: newId(),
      entity_id: entityId,
      card_id: c.cardId,
      mapping_kind: "realizes_concept",
      rationale: null,
    });
  }
  return { ops, entityIds };
}

/** Where the n-th imported entity goes: a grid of three columns from `origin`. */
export function gridPosition(origin: { x: number; y: number }, n: number, width: number) {
  return { x: origin.x + (n % 3) * (width + 80), y: origin.y + Math.floor(n / 3) * 260 };
}
