/**
 * The four ways to start a data model, each saying what it is for. The New
 * data model dialog and the empty landing page both show them.
 */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmModelSummary } from "@/types";
import { MODEL_KIND_ICON, MODEL_KIND_PALETTE, MODEL_KINDS } from "./modelKind";

export type StartPath = DmModelSummary["kind"] | "discover";

const PATHS: StartPath[] = [...MODEL_KINDS, "discover"];

interface Props {
  onPick: (path: StartPath) => void;
  /** Whether this person may open the catalog explorer. */
  canDiscover: boolean;
}

export default function ModelStartPaths({ onPick, canDiscover }: Props) {
  const { t } = useTranslation("diagrams");
  return (
    <Box
      component="ul"
      aria-label={t("dataModels.start.title")}
      sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}
    >
      {PATHS.map((path) => {
        const blocked = path === "discover" && !canDiscover;
        const palette = path === "discover" ? "info" : MODEL_KIND_PALETTE[path];
        return (
          <Card key={path} component="li" variant="outlined" sx={{ "&:hover": { borderColor: blocked ? undefined : "primary.main" } }}>
            <CardActionArea
              disabled={blocked}
              onClick={() => onPick(path)}
              data-testid={`dm-start-${path}`}
              sx={{ height: "100%", p: 2, display: "flex", alignItems: "flex-start", justifyContent: "flex-start", opacity: blocked ? 0.6 : 1 }}
            >
              <Stack direction="row" spacing={1.5} alignItems="flex-start">
                <Box
                  aria-hidden
                  sx={(th) => ({
                    width: 40,
                    height: 40,
                    flexShrink: 0,
                    borderRadius: 1.5,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: th.palette[palette].main,
                    bgcolor: alpha(th.palette[palette].main, 0.12),
                  })}
                >
                  <MaterialSymbol icon={path === "discover" ? "travel_explore" : MODEL_KIND_ICON[path]} size={24} />
                </Box>
                <Box sx={{ textAlign: "start" }}>
                  <Typography variant="subtitle1" component="div" sx={{ fontWeight: 600 }}>
                    {t(`dataModels.start.${path}.name`)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t(blocked ? "dataModels.start.discover.noAccess" : `dataModels.start.${path}.purpose`)}
                  </Typography>
                </Box>
              </Stack>
            </CardActionArea>
          </Card>
        );
      })}
    </Box>
  );
}
