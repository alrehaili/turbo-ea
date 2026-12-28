/**
 * Reference Model — poster composition (RMPlan Phase 3 / §18).
 *
 * Wraps the capability map with the editable narrative panels (mission,
 * vision, objectives, stakeholders, principles, KPIs, value, …) so the
 * published model reads like the reference-image slide — but every panel is
 * data authored in the management console, not a static image. Panels with
 * placement "header" render above the map; "grid" panels render below in a
 * responsive grid. With no narrative the poster degrades to just the map.
 *
 * [FORK FEATURE] — Reference Models poster.
 */
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import type {
  ReferenceModel,
  ReferenceModelItemWithCounts,
  ReferenceModelNarrativePanel,
} from "@/types";
import { RM_DOMAIN_META } from "./domainMeta";
import ReferenceModelCapabilityMap from "./ReferenceModelCapabilityMap";
import { FORK_PALETTE } from "@/theme/tokens";

interface Props {
  model: ReferenceModel;
  items: ReferenceModelItemWithCounts[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function ReferenceModelPoster({
  model,
  items,
  selectedId,
  onSelect,
}: Props) {
  const color = RM_DOMAIN_META[model.domain].color;

  const panels = model.narrative?.panels ?? [];
  const header = panels.filter((p) => p.placement === "header");
  const grid = panels.filter((p) => p.placement !== "header");

  const renderPanel = (p: ReferenceModelNarrativePanel) => (
    <Paper key={p.id} variant="outlined" sx={{ overflow: "hidden", height: "100%" }}>
      <Box sx={{ bgcolor: color, color: FORK_PALETTE.white, px: 1.25, py: 0.75 }}>
        <Typography dir="auto" variant="subtitle2" fontWeight={700} sx={{ lineHeight: 1.2 }}>
          {p.title}
        </Typography>
      </Box>
      <Box sx={{ p: 1.25 }}>
        {p.kind === "list" ? (
          <Box component="ul" sx={{ m: 0, ps: 2, paddingInlineStart: "18px" }}>
            {p.items.map((it, idx) => (
              // The item keeps the list's direction, so its bullet stays inside
              // the box; only the text sets its own.
              <Typography key={idx} component="li" variant="body2" sx={{ mb: 0.25 }}>
                <bdi>{it}</bdi>
              </Typography>
            ))}
          </Box>
        ) : (
          <Typography dir="auto" variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {p.text}
          </Typography>
        )}
      </Box>
    </Paper>
  );

  return (
    <Box>
      {header.length > 0 && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: `repeat(auto-fit, minmax(200px, 1fr))` },
            gap: 1.5,
            mb: 1.5,
            alignItems: "stretch",
          }}
        >
          {header.map(renderPanel)}
        </Box>
      )}

      <ReferenceModelCapabilityMap
        domain={model.domain}
        items={items}
        selectedId={selectedId}
        onSelect={onSelect}
      />

      {grid.length > 0 && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: `repeat(auto-fit, minmax(220px, 1fr))` },
            gap: 1.5,
            mt: 1.5,
            alignItems: "stretch",
          }}
        >
          {grid.map(renderPanel)}
        </Box>
      )}
    </Box>
  );
}
