/**
 * Validation findings a person can act on: what was found, why it matters, how
 * to resolve it, and the elements it is about, each one click away. The codes
 * stay out of sight. A code with no text of its own shows the server's message.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { paletteInk } from "@/lib/color";
import type { DmContent, DmFinding, DmFindingObject } from "@/types";

const SEVERITIES = ["error", "warning", "info"] as const;
const ICON = { error: "error", warning: "warning", info: "info" } as const;
/** Elements named before "Show all". */
const FIRST = 8;

/** The inspector tab where a finding is resolved. */
export type FindingSection = "overview" | "attributes" | "keys" | "relationships" | "traceability";

const SECTION: Record<string, FindingSection> = {
  DM_PK_MISSING: "keys",
  DM_TABLE_KEY_MISSING: "keys",
  DM_KEY_ORDER_UNVERIFIED: "keys",
  DM_OPTIONALITY_UNKNOWN: "relationships",
  DM_ENTITY_UNREFINED: "traceability",
  DM_ENTITY_UNTRACED: "traceability",
  DM_TABLE_UNIMPLEMENTED: "traceability",
  DM_CARD_ARCHIVED: "traceability",
};

const BY_KIND: Partial<Record<DmFindingObject["kind"], FindingSection>> = {
  attribute: "attributes",
  key: "keys",
  relationship: "relationships",
};

export function findingSection(code: string, object: DmFindingObject): FindingSection {
  return SECTION[code] ?? BY_KIND[object.kind] ?? "overview";
}

/** The elements of a finding; without the server's names, those the loaded content knows. */
function objectsOf(f: DmFinding, content: DmContent): DmFindingObject[] {
  if (f.objects) return f.objects;
  return (f.object_ids ?? []).flatMap((id): DmFindingObject[] => {
    const entity = content.entities.find((e) => e.id === id);
    if (entity) return [{ id, kind: "entity", name: entity.name, entity_id: id, entity_name: entity.name }];
    const attribute = content.attributes.find((a) => a.id === id);
    if (attribute) {
      const owner = content.entities.find((e) => e.id === attribute.entity_id);
      return [{ id, kind: "attribute", name: attribute.name, entity_id: attribute.entity_id, entity_name: owner?.name ?? null }];
    }
    const relationship = content.relationships.find((r) => r.id === id);
    if (relationship) return [{ id, kind: "relationship", name: relationship.name, entity_id: relationship.child_entity_id, entity_name: null }];
    return [];
  });
}

interface Props {
  findings: DmFinding[];
  content: DmContent;
  onOpen?: (object: DmFindingObject, section: FindingSection) => void;
}

function Finding({ finding: f, content, onOpen }: Omit<Props, "findings"> & { finding: DmFinding }) {
  const { t, i18n } = useTranslation("diagrams");
  const [all, setAll] = useState(false);
  const objects = objectsOf(f, content);
  const key = `dataModels.finding.${f.code}`;
  const known = i18n.exists(`${key}.title`, { ns: "diagrams" });
  const n = f.object_ids?.length || objects.length;
  const shown = all ? objects : objects.slice(0, FIRST);
  return (
    <Box component="li" sx={{ display: "flex", gap: 1.25, py: 1.25, borderTop: 1, borderColor: "divider" }}>
      <Box aria-hidden sx={{ display: "flex", color: paletteInk(f.severity), mt: 0.25 }}>
        <MaterialSymbol icon={ICON[f.severity]} size={20} />
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} dir="auto">
          {known ? t(`${key}.title`, { n }) : f.message}
        </Typography>
        {known && (
          <>
            <Typography variant="body2" color="text.secondary">{t(`${key}.why`)}</Typography>
            <Typography variant="body2" sx={{ mt: 0.25 }}>{t(`${key}.fix`)}</Typography>
          </>
        )}
        {objects.length > 0 && (
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mt: 0.75 }}>
            {shown.map((o) => (
              <Chip
                key={o.id}
                size="small"
                variant="outlined"
                label={
                  <bdi>{o.entity_name && o.kind !== "entity" ? `${o.entity_name} · ${o.name}` : o.name}</bdi>
                }
                {...(onOpen && (o.entity_id || o.kind === "group" || o.kind === "concept_relationship")
                  ? { onClick: () => onOpen(o, findingSection(f.code, o)) }
                  : {})}
              />
            ))}
            {!all && objects.length > FIRST && (
              <Button size="small" onClick={() => setAll(true)}>{t("dataModels.findingsUi.showAll", { n: objects.length })}</Button>
            )}
          </Stack>
        )}
      </Box>
    </Box>
  );
}

export default function FindingsList({ findings, content, onOpen }: Props) {
  const { t } = useTranslation("diagrams");
  return (
    <Stack spacing={2}>
      {SEVERITIES.map((severity) => {
        const rows = findings.filter((f) => f.severity === severity);
        if (!rows.length) return null;
        return (
          <Box key={severity} component="section">
            <Typography variant="subtitle2" component="h3">{t(`dataModels.findingsUi.${severity}`)}</Typography>
            <Typography variant="caption" color="text.secondary">{t(`dataModels.findingsUi.${severity}Help`)}</Typography>
            <Box component="ul" sx={{ listStyle: "none", m: 0, mt: 0.5, p: 0 }}>
              {rows.map((f, i) => (
                <Finding key={`${f.code}-${i}`} finding={f} content={content} onOpen={onOpen} />
              ))}
            </Box>
          </Box>
        );
      })}
    </Stack>
  );
}
