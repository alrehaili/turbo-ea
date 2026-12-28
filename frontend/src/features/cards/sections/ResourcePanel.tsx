import { useId, useState, type ReactNode } from "react";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";

/**
 * One kind of resource on the Resources tab: a header with its name, how many
 * there are and the action that adds one, over the list. The action is beside
 * the toggle, never inside it, and stays when the list is folded. An empty
 * panel is one line with nothing to unfold.
 */
export default function ResourcePanel({
  icon,
  title,
  count,
  emptyText,
  hint,
  action,
  children,
}: {
  icon: string;
  title: string;
  count: number;
  emptyText?: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const empty = count === 0;
  const heading = (
    <>
      <MaterialSymbol icon={icon} size={20} />
      <Typography component="span" variant="subtitle1" fontWeight={600}>
        {title}
      </Typography>
      <Chip component="span" label={count} size="small" />
    </>
  );
  const headingSx = {
    display: "flex",
    alignItems: "center",
    gap: 1,
    flex: "1 1 auto",
    minWidth: 0,
    minHeight: 40,
    textAlign: "start",
  } as const;
  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label={title}
      sx={{ mb: 1.5, "&:last-of-type": { mb: 0 } }}
    >
      <Box
        sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, px: 2, py: 0.75 }}
      >
        {empty ? (
          <Box sx={headingSx}>{heading}</Box>
        ) : (
          <ButtonBase
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={bodyId}
            sx={{ ...headingSx, justifyContent: "flex-start", borderRadius: 1 }}
          >
            {heading}
            <MaterialSymbol icon={open ? "expand_less" : "expand_more"} size={20} />
          </ButtonBase>
        )}
        {hint}
        {action}
      </Box>
      {empty ? (
        emptyText && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 1.5 }}>
            {emptyText}
          </Typography>
        )
      ) : (
        <Collapse in={open} id={bodyId}>
          <Box sx={{ px: 1, pb: 1 }}>{children}</Box>
        </Collapse>
      )}
    </Paper>
  );
}
