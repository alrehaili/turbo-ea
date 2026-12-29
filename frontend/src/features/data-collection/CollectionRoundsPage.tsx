/** Data collection: every round, the latest due date first (GovOrg only). */
import { useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CircularProgress from "@mui/material/CircularProgress";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import ActionDialog from "@/features/govorg-reports/ActionDialog";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type { CollectionRound } from "@/types";
import { useRoundFields } from "./dataCollection";

export default function CollectionRoundsPage() {
  const { t } = useTranslation(["admin", "common"]);
  const navigate = useNavigate();
  const { formatDate } = useDateFormat();
  const { data: rounds, error } = useApiQuery<CollectionRound[]>("/data-collection/rounds");
  const [creating, setCreating] = useState(false);
  const fields = useRoundFields();

  return (
    <Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mb: 1 }}>
        <MaterialSymbol icon="move_to_inbox" size={28} />
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700, flex: 1 }}>
          {t("dataCollection.title")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={() => setCreating(true)}
        >
          {t("dataCollection.newRound")}
        </Button>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("dataCollection.intro")}
      </Typography>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!rounds && !error && <CircularProgress />}
      {rounds?.length === 0 && <Alert severity="info">{t("dataCollection.noRounds")}</Alert>}
      {rounds?.map((round) => (
        <Card key={round.id} variant="outlined" sx={{ mb: 1.5 }}>
          <CardActionArea
            sx={{ p: 2 }}
            onClick={() => navigate(`/admin/data-collection/${round.id}`)}
          >
            <Typography sx={{ fontWeight: 600 }}><bdi>{round.name}</bdi></Typography>
            <Typography variant="body2" color="text.secondary">
              {t("dataCollection.due", { date: formatDate(round.due_date) })}
              {" · "}
              {t("dataCollection.assignmentCount", { count: round.assignments })}
              {round.late > 0 && ` · ${t("dataCollection.lateCount", { count: round.late })}`}
            </Typography>
          </CardActionArea>
        </Card>
      ))}
      {creating && (
        <ActionDialog
          action={{
            title: t("dataCollection.newRound"),
            fields: fields(),
            confirm: t("common:actions.create"),
            run: async (values) => {
              const made = await api.post<CollectionRound>("/data-collection/rounds", values);
              navigate(`/admin/data-collection/${made.id}`);
            },
          }}
          onClose={() => setCreating(false)}
          onDone={() => undefined}
        />
      )}
    </Box>
  );
}
