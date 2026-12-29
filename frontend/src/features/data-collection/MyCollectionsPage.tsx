/** What the reader is asked for: download the file, fill it, hand it in. */
import { useState } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";
import { workbookLanguage } from "@/features/inventory/govorgWorkbook";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useErrorText } from "@/hooks/useErrorText";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import type { AskedAssignment } from "@/types";
import { downloadDepartmentFile, downloadReturnedFile, returnFile } from "./dataCollection";
import FileButton from "./FileButton";

export default function MyCollectionsPage() {
  const { t } = useTranslation(["admin", "common"]);
  const { id } = useParams<{ id: string }>();
  const { data: asked, error, refetch } = useApiQuery<AskedAssignment[]>("/data-collection/mine");

  return (
    <Box sx={{ maxWidth: 900, mx: "auto" }}>
      <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 1 }}>
        {t("dataCollection.mine.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("dataCollection.mine.intro")}
      </Typography>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!asked && !error && <CircularProgress />}
      {asked?.length === 0 && <Alert severity="info">{t("dataCollection.mine.none")}</Alert>}
      {asked?.map((a) => (
        <Request key={a.id} asked={a} current={a.id === id} onChanged={refetch} />
      ))}
    </Box>
  );
}

function Request({
  asked,
  current,
  onChanged,
}: {
  asked: AskedAssignment;
  /** The one a to-do or message led to. */
  current: boolean;
  onChanged: () => void;
}) {
  const { t, i18n } = useTranslation(["admin", "common"]);
  const { formatDate } = useDateFormat();
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const department = asked.unit.name;
  const open = asked.status === "sent";
  const changeable = open || asked.status === "returned";

  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const labels = asked.type_keys.map((key) => {
    const type = types.find((candidate) => candidate.key === key);
    return type ? typeLabel(type) : key;
  });

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label={`${asked.round_name}: ${department}`}
      sx={{ p: 2, mb: 2, ...(current && { borderColor: "primary.main" }) }}
    >
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 600, flex: 1, minWidth: 180 }} dir="auto">
          {department}
        </Typography>
        {asked.days_late > 0 && (
          <Chip size="small" color="error" label={t("dataCollection.late", { count: asked.days_late })} />
        )}
        <Chip size="small" label={t(`dataCollection.mine.status.${asked.status}`)} />
      </Box>
      <Typography variant="body2" color="text.secondary">
        <bdi>{asked.round_name}</bdi>
        {" · "}
        {t("dataCollection.due", { date: formatDate(asked.due_date) })}
      </Typography>
      {asked.message && (
        <Typography variant="body2" sx={{ mt: 1, whiteSpace: "pre-wrap" }} dir="auto">
          <LinkifiedText text={asked.message} />
        </Typography>
      )}
      <Typography variant="body2" sx={{ mt: 1 }}>
        {t("dataCollection.mine.blocks", { types: labels.join(", ") })}
      </Typography>
      {open && asked.comment && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          <Typography variant="subtitle2">{t("dataCollection.mine.sentBack")}</Typography>
          <Box sx={{ whiteSpace: "pre-wrap" }} dir="auto">
            <LinkifiedText text={asked.comment} />
          </Box>
        </Alert>
      )}
      {failure && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {failure}
        </Alert>
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 2 }}>
        {changeable && (
          <>
            <Button
              size="small"
              variant="outlined"
              disabled={busy}
              aria-label={`${t("dataCollection.mine.download")}: ${department}`}
              startIcon={<MaterialSymbol icon="download" size={18} />}
              onClick={() =>
                void attempt(() =>
                  downloadDepartmentFile(asked.id, department, workbookLanguage(i18n.language)),
                )
              }
            >
              {t("dataCollection.mine.download")}
            </Button>
            <FileButton
              label={t(open ? "dataCollection.mine.return" : "dataCollection.mine.replace")}
              department={department}
              variant={open ? "contained" : "outlined"}
              disabled={busy}
              onFile={(file) =>
                void attempt(async () => {
                  await returnFile(asked.id, file);
                  onChanged();
                })
              }
            />
          </>
        )}
        {asked.file_name && (
          <Button
            size="small"
            disabled={busy}
            onClick={() => void attempt(() => downloadReturnedFile(asked.id, asked.file_name ?? ""))}
          >
            <bdi>{asked.file_name}</bdi>
          </Button>
        )}
      </Box>
    </Paper>
  );
}
