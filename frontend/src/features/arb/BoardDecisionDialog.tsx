/**
 * The decision of the board on one review. `decide` is taken by the person who
 * may decide; `record` enters a documented decision of the committee, which
 * counts only after somebody else has confirmed it.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { DateField } from "@/components/DateField";
import UserMultiSelect, { type UserOption } from "@/components/UserMultiSelect";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useErrorText } from "@/hooks/useErrorText";
import { todayIsoDate } from "@/lib/dates";
import ConditionEditor, { conditionBody, emptyCondition, isComplete, takeOver, type ConditionDraft } from "./ConditionEditor";
import { statesEarlierApproval, type EarlierApproval, type Outcome, type ReviewDetail } from "./types";

/** Mirrors ``MIN_DISPOSITION_REASON`` in ``services/decision_implementation.py``. */
const NO_IMPLEMENTATION_REASON_MIN = 10;

export default function BoardDecisionDialog({
  review,
  mode,
  onClose,
  onDone,
}: {
  review: ReviewDetail;
  mode: "decide" | "record";
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const errorText = useErrorText();
  const recording = mode === "record";
  const { governance, earlier } = review;

  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [reason, setReason] = useState("");
  const [stated, setStated] = useState<EarlierApproval | "">("");
  const [conditions, setConditions] = useState<ConditionDraft[]>([emptyCondition(1)]);
  const [notRequired, setNotRequired] = useState(false);
  const [rationale, setRationale] = useState("");
  const [due, setDue] = useState("");
  const [committee, setCommittee] = useState("");
  const [meeting, setMeeting] = useState("");
  const [participants, setParticipants] = useState("");
  const [minutes, setMinutes] = useState("");
  const [evidence, setEvidence] = useState<string[]>([]);
  const [decidedOn, setDecidedOn] = useState("");
  const [makers, setMakers] = useState<UserOption[]>([]);
  const [otherMakers, setOtherMakers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const approving = outcome === "approved" || outcome === "conditional";
  const asksEarlier = statesEarlierApproval(review);
  const { data: before } = useApiQuery<ReviewDetail>(
    outcome === "conditional" && earlier ? `/arb/${encodeURIComponent(earlier.id)}` : null,
  );
  const openBefore = (before?.conditions ?? []).filter((c) => c.state === "open" || c.state === "awaiting_verification");

  const outcomes: Outcome[] = governance.connected ? ["approved", "conditional", "rejected"] : ["approved", "rejected"];
  const ready =
    outcome !== "" &&
    !!reason.trim() &&
    (!asksEarlier || stated !== "") &&
    (outcome !== "conditional" || (conditions.length > 0 && conditions.every(isComplete))) &&
    !(approving && notRequired && rationale.trim().length < NO_IMPLEMENTATION_REASON_MIN) &&
    (!recording || (!!decidedOn && makers.length + otherMakers.length > 0 && evidence.length > 0));

  const save = async () => {
    setBusy(true);
    setFailure(null);
    const body = {
      outcome,
      reason: reason.trim(),
      ...(asksEarlier ? { earlier_approval: stated } : {}),
      ...(outcome === "conditional" ? { conditions: conditions.map(conditionBody) } : {}),
      ...(approving && notRequired
        ? { implementation_disposition: "not_required", implementation_rationale: rationale.trim() }
        : {}),
      ...(approving && !notRequired && due ? { implementation_due_date: due } : {}),
      ...(committee.trim() ? { committee: committee.trim() } : {}),
      ...(meeting ? { meeting_date: meeting } : {}),
      ...(participants.trim() ? { participants: participants.trim() } : {}),
      ...(minutes.trim() ? { minutes_reference: minutes.trim() } : {}),
      ...(evidence.length ? { evidence: evidence.map((text) => ({ kind: "reference", text })) } : {}),
      ...(recording
        ? {
            decided_on: decidedOn,
            decision_makers: [...makers.map((u) => ({ user_id: u.id })), ...otherMakers.map((name) => ({ name }))],
          }
        : {}),
    };
    try {
      await api.post(`/arb/${review.id}/${mode}`, body);
      onDone();
      onClose();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const several = (label: string, help: string, value: string[], set: (v: string[]) => void, required = false) => (
    <Autocomplete
      multiple
      freeSolo
      autoSelect
      options={[] as string[]}
      value={value}
      onChange={(_, v) => set(v.map((x) => x.trim()).filter(Boolean))}
      renderInput={(params) => <TextField {...params} label={label} helperText={help} required={required && value.length === 0} />}
    />
  );

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" disableRestoreFocus>
      <DialogTitle>{t(recording ? "arb.recordTitle" : "arb.decideTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {recording && <Alert severity="info">{t("arb.recordHelp")}</Alert>}
          {approving && governance.missing.length > 0 && (
            <Alert severity="warning">
              {governance.missing.map((code) => (
                <div key={code}>{t(`govorg.error.${code}`)}</div>
              ))}
            </Alert>
          )}
          <TextField
            select
            required
            label={t("arb.outcome")}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as Outcome)}
          >
            {outcomes.map((o) => (
              <MenuItem key={o} value={o}>
                {t(`arb.status.${o}`)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            required
            multiline
            minRows={2}
            label={t("arb.reason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {asksEarlier && (
            <TextField
              select
              required
              label={t("arb.earlierApproval")}
              helperText={t("arb.earlierApprovalHelp")}
              value={stated}
              onChange={(e) => setStated(e.target.value as EarlierApproval)}
            >
              {(["no_longer_valid", "remains_valid"] as const).map((v) => (
                <MenuItem key={v} value={v}>
                  {t(`arb.earlier.${v}`)}
                </MenuItem>
              ))}
            </TextField>
          )}
          {recording && (
            <>
              <DateField
                required
                label={t("arb.decidedOn")}
                value={decidedOn}
                onChange={setDecidedOn}
                slotProps={{ htmlInput: { max: todayIsoDate() } }}
              />
              <UserMultiSelect label={t("arb.decisionMakers")} value={makers} onChange={setMakers} />
              {several(t("arb.otherMakers"), t("arb.otherMakersHelp"), otherMakers, setOtherMakers)}
            </>
          )}
          {outcome === "conditional" && (
            <>
              <ConditionEditor value={conditions} onChange={setConditions} />
              {openBefore.length > 0 && (
                <Box>
                  <Button
                    size="small"
                    onClick={() => {
                      const kept = conditions.filter((c) => c.text.trim() || c.evidence_required.trim());
                      const from = Math.max(0, ...conditions.map((c) => c.key)) + 1;
                      const known = new Set(kept.map((c) => c.text.trim()));
                      const taken = openBefore.filter((c) => !known.has(c.text.trim()));
                      setConditions([...kept, ...taken.map((c, i) => takeOver(from + i, c))]);
                    }}
                  >
                    {t("arb.takeOverConditions", { n: openBefore.length })}
                  </Button>
                </Box>
              )}
            </>
          )}
          {approving && (
            <>
              <FormControlLabel
                control={<Switch checked={notRequired} onChange={(e) => setNotRequired(e.target.checked)} />}
                label={t("arb.noImplementationNeeded")}
              />
              {notRequired ? (
                <TextField
                  multiline
                  minRows={2}
                  label={t("arb.noImplementationReason")}
                  helperText={t("arb.noImplementationReasonHint")}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                />
              ) : (
                <DateField
                  label={t("arb.implementationDeadline")}
                  helperText={t("arb.approveDeadlineHelp")}
                  value={due}
                  onChange={setDue}
                />
              )}
              <Typography variant="caption" color="text.secondary">
                {t("arb.approveObligation")}
              </Typography>
            </>
          )}
          <Typography variant="subtitle2">{t("arb.boardDetails")}</Typography>
          <TextField label={t("arb.committee")} value={committee} onChange={(e) => setCommittee(e.target.value)} />
          <DateField label={t("arb.meetingDate")} value={meeting} onChange={setMeeting} />
          <TextField multiline label={t("arb.participants")} value={participants} onChange={(e) => setParticipants(e.target.value)} />
          <TextField label={t("arb.minutesReference")} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          {several(t("arb.evidence"), t("arb.evidenceHelp"), evidence, setEvidence, recording)}
          {failure && <Alert severity="error">{failure}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel")}</Button>
        <Button variant="contained" onClick={() => void save()} disabled={busy || !ready}>
          {t(recording ? "arb.recordConfirm" : "arb.decideConfirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
