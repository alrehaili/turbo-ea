/** One data model on the landing page: what it is, whose it is and where it stands. */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { DmModelSummary } from "@/types";
import { sourceSchema } from "./modelFilters";
import { MODEL_KIND_ICON, MODEL_KIND_PALETTE } from "./modelKind";
import ModelStateChip from "./ModelStateChip";

interface Props {
  model: DmModelSummary;
  onOpen: () => void;
  onMenu: (anchor: HTMLElement) => void;
}

/** One quiet line of facts: an icon that says what it is, then the values. */
function Fact({ icon, label, children }: { icon: string; label: string; children: string }) {
  return (
    <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0, color: "text.secondary" }}>
      <Box component="span" aria-hidden sx={{ display: "flex", flexShrink: 0 }}>
        <MaterialSymbol icon={icon} size={16} />
      </Box>
      <Typography variant="caption" noWrap title={`${label}: ${children}`}>
        {label}: <bdi>{children}</bdi>
      </Typography>
    </Stack>
  );
}

export default function ModelListCard({ model: m, onOpen, onMenu }: Props) {
  const { t } = useTranslation("diagrams");
  const { formatDate } = useDateFormat();
  const names = (cards: DmModelSummary["domains"]) => (cards ?? []).map((c) => c.name).join(t("dataModels.list.separator"));
  const schema = sourceSchema(m.source);
  return (
    <Card
      component="li"
      variant="outlined"
      sx={{ display: "flex", flexDirection: "column", position: "relative", "&:hover": { borderColor: "primary.main" } }}
    >
      <CardActionArea onClick={onOpen} sx={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "stretch", p: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ paddingInlineEnd: 4 }}>
          <Box
            data-testid={`dm-kind-icon-${m.kind}`}
            aria-hidden
            sx={(th) => ({
              width: 36,
              height: 36,
              flexShrink: 0,
              borderRadius: 1.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: th.palette[MODEL_KIND_PALETTE[m.kind]].main,
              bgcolor: alpha(th.palette[MODEL_KIND_PALETTE[m.kind]].main, 0.12),
            })}
          >
            <MaterialSymbol icon={MODEL_KIND_ICON[m.kind]} size={22} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            {/* Two lines, so models that differ at the end of the name can be told apart; the title holds all of it. */}
            <Typography
              variant="subtitle1"
              dir="auto"
              title={m.name}
              // On the page's side, whatever the script of the name: it stands beside the icon.
              sx={{ textAlign: "left", fontWeight: 600, lineHeight: 1.35, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
            >
              {m.name}
            </Typography>
            {m.updated_at && (
              <Typography variant="caption" color="text.secondary" noWrap component="div">
                {t("dataModels.list.updated", { date: formatDate(m.updated_at) })}
              </Typography>
            )}
          </Box>
        </Stack>
        <Typography
          variant="body2"
          color="text.secondary"
          dir="auto"
          sx={{ mt: 1, minHeight: "2.86em", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
        >
          {m.description ?? ""}
        </Typography>
        {/* Whose it is, then where it comes from, then what it is about: the same order on every card. */}
        <Stack spacing={0.25} sx={{ mt: 1, flex: 1 }}>
          <Fact icon="person" label={t("dataModels.list.owner")}>
            {m.owner?.display_name ?? t("dataModels.conceptual.notRecorded")}
          </Fact>
          {m.source && (
            <Fact icon="travel_explore" label={t("dataModels.list.source")}>
              {[m.source.connection, schema].filter(Boolean).join(" · ")}
            </Fact>
          )}
          {!m.source && (m.database_engine || m.database_name) && (
            <Fact icon="database" label={t("dataModels.design.database")}>
              {[m.database_engine, m.database_name].filter(Boolean).join(" · ")}
            </Fact>
          )}
          {!!m.domains?.length && (
            <Fact icon="domain" label={t("dataModels.list.domain")}>
              {names(m.domains)}
            </Fact>
          )}
          {!!m.applications?.length && (
            <Fact icon="apps" label={t("dataModels.list.application")}>
              {names(m.applications)}
            </Fact>
          )}
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap alignItems="center" sx={{ mt: 1.5, flexWrap: "wrap", rowGap: 1 }}>
          <Chip size="small" label={t(`dataModels.kind.${m.kind}`)} />
          <Chip size="small" variant="outlined" color={m.status === "published" ? "success" : "default"} label={t(`dataModels.status.${m.status}`)} />
          {(m.architecture_state === "observed" || (m.standing && m.standing !== "not_stated")) && (
            <ModelStateChip
              model={{ ...m, standing: m.standing ?? "observed" }}
              data-testid={m.architecture_state === "observed" ? "dm-observed" : undefined}
            />
          )}
          {m.access === "restricted" && (
            <Chip size="small" variant="outlined" icon={<MaterialSymbol icon="lock" size={14} />} label={t("dataModels.share.restricted")} />
          )}
          {m.my_access === "view" && <Chip size="small" variant="outlined" label={t("dataModels.share.viewOnly")} />}
        </Stack>
        {/* The model's revision counts working-draft edits: the same words as the workspace header. */}
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
          {t("dataModels.release.draft", { n: m.revision })}
        </Typography>
      </CardActionArea>
      <Tooltip title={t("dataModels.modelOptions", { name: m.name })}>
        <IconButton
          size="small"
          sx={{ position: "absolute", top: 10, insetInlineEnd: 8 }}
          aria-label={t("dataModels.modelOptions", { name: m.name })}
          aria-haspopup="menu"
          onClick={(e) => onMenu(e.currentTarget)}
        >
          <MaterialSymbol icon="more_vert" size={20} />
        </IconButton>
      </Tooltip>
    </Card>
  );
}
