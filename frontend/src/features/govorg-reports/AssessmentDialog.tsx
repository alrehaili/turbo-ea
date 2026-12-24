/** The assessment of a report row: a button with its state, and the dialog behind it. */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import AlignmentAssessment from "./AlignmentAssessment";
import { useErrorText, type Column } from "./parts";
import type { AssessmentRights, AssessmentSubject, LatestAssessment, StoredAssessment } from "./types";

function AssessmentDialog({
  subject,
  rights,
  onClose,
  onChanged,
}: {
  subject: AssessmentSubject;
  rights: AssessmentRights;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const { formatDate } = useDateFormat();
  const errorText = useErrorText();
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const query = new URLSearchParams({ kind: subject.kind, subject_card_id: subject.card.id });
  if (subject.related) query.set("related_card_id", subject.related.id);
  const options = { refetchKey: version, keepPreviousData: false };
  const list = useApiQuery<StoredAssessment[]>(`/architecture-assessments?${query}`, options);
  const current = list.data?.find((a) => a.id === chosen)?.id ?? list.data?.[0]?.id ?? null;
  const stored = useApiQuery<StoredAssessment>(current ? `/architecture-assessments/${current}` : null, options);
  const error = list.error ?? stored.error;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle dir="auto">
        {subject.related ? `${subject.card.name} / ${subject.related.name}` : subject.card.name}
      </DialogTitle>
      <DialogContent>
        {(list.loading || stored.loading) && <LinearProgress sx={{ mb: 2 }} />}
        {error && <Alert severity="error">{errorText(error)}</Alert>}
        {(list.data?.length ?? 0) > 1 && (
          <TextField
            select
            size="small"
            label={t("govorg.align.version")}
            value={current ?? ""}
            onChange={(e) => setChosen(e.target.value)}
            sx={{ my: 1, minWidth: 280 }}
          >
            {list.data?.map((a) => (
              <MenuItem key={a.id} value={a.id}>
                {formatDate(a.as_of)} · {t(`govorg.assessmentStatus.${a.status}`)} · {a.title}
              </MenuItem>
            ))}
          </TextField>
        )}
        {!error && list.data && !stored.loading && (
          <AlignmentAssessment
            nested
            subject={subject}
            rights={rights}
            stored={stored.data ?? null}
            onChanged={(id) => {
              setChosen(id);
              setVersion((v) => v + 1);
              onChanged();
            }}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** The assessment column of a report, its dialog, and the key that reloads the
 *  report after a step. */
export function useRowAssessment<T extends { assessment: LatestAssessment | null }>(
  kind: AssessmentSubject["kind"],
  subjectOf: (row: T) => Pick<AssessmentSubject, "card" | "related"> | null,
) {
  const { t } = useTranslation("reports");
  const [open, setOpen] = useState<Pick<AssessmentSubject, "card" | "related"> | null>(null);
  const [version, setVersion] = useState(0);
  const column = useMemo((): Column<T> => {
    const text = (row: T): string => {
      if (!row.assessment) return t("govorg.notAssessed");
      const { status, recommendation } = row.assessment;
      const said = recommendation ? ` · ${t(`govorg.recommendationOf.${recommendation}`)}` : "";
      return t(`govorg.assessmentStatus.${status}`) + said;
    };
    return {
      label: t("govorg.align.version"),
      text: (row) => (subjectOf(row) ? text(row) : null),
      cell: (row) => {
        const subject = subjectOf(row);
        return subject ? (
          <Button size="small" onClick={() => setOpen(subject)}>
            {text(row)}
          </Button>
        ) : (
          "—"
        );
      },
    };
  }, [t, subjectOf]);
  const dialog = (data: AssessmentRights & { criteria: string[] }) =>
    open && (
      <AssessmentDialog
        subject={{ kind, criteria: data.criteria, ...open }}
        rights={data}
        onClose={() => setOpen(null)}
        onChanged={() => setVersion((v) => v + 1)}
      />
    );
  return { column, dialog, version };
}
