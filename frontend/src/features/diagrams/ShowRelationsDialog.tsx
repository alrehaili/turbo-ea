import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { Relation } from "@/types";
import { groupByRelationType } from "./relationsOnCanvas";

interface Props {
  /** Inventory relations that have no line on the canvas yet; `null` = closed. */
  relations: Relation[] | null;
  /** How many cards they were looked up for, and whether those were selected. */
  cardCount: number;
  fromSelection: boolean;
  onClose: () => void;
  onShow: (relations: Relation[]) => void;
}

/** Choose which kinds of existing relations to draw between cards on the canvas. */
export default function ShowRelationsDialog({
  relations,
  cardCount,
  fromSelection,
  onClose,
  onShow,
}: Props) {
  const { t } = useTranslation(["diagrams", "common"]);
  const { types, relationTypes } = useMetamodel();
  const relLabel = useRelationLabel();
  const typeLabel = useTypeLabel();
  const groups = useMemo(() => groupByRelationType(relations ?? []), [relations]);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setOff(new Set()), [relations]);

  const label = (key: string) => {
    const rt = relationTypes.find((x) => x.key === key);
    if (!rt) return key;
    const end = (k: string) => typeLabel(types.find((x) => x.key === k)) || k;
    return t("showRelations.typeLine", {
      source: end(rt.source_type_key),
      verb: relLabel(rt),
      target: end(rt.target_type_key),
    });
  };
  const chosen = groups.filter((g) => !off.has(g.type)).flatMap((g) => g.relations);

  return (
    <Dialog open={relations !== null} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("showRelations.title")}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 1 }}>
          {t(fromSelection ? "showRelations.introSelected" : "showRelations.introAll", {
            count: cardCount,
          })}
        </DialogContentText>
        <Stack>
          {groups.map((g) => (
            <FormControlLabel
              key={g.type}
              control={
                <Checkbox
                  size="small"
                  checked={!off.has(g.type)}
                  onChange={() =>
                    setOff((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(g.type)) next.add(g.type);
                      return next;
                    })
                  }
                />
              }
              label={`${label(g.type)} (${g.relations.length})`}
            />
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
        <Button variant="contained" disabled={chosen.length === 0} onClick={() => onShow(chosen)}>
          {t("showRelations.show", { count: chosen.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
