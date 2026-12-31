/**
 * A text field that issues one command on blur or Enter, never per keystroke,
 * and keeps the draft when the save fails. With ``variant="outlined"`` the
 * label is drawn; inline in a table it is read by assistive technology only.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

interface Props {
  value: string;
  label: string;
  disabled: boolean;
  onCommit: (v: string) => Promise<boolean> | void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Show the whole value on hover, for a narrow column that may cut it. */
  showFullValue?: boolean;
  /** Clearing the field is a value too. Without it an empty draft goes back to what was saved. */
  optional?: boolean;
  /** Several lines: Enter starts a new one, leaving the field saves. */
  multiline?: boolean;
  /** Digits only. */
  numeric?: boolean;
  outlined?: boolean;
  /** The value is a technical name: always left to right. */
  code?: boolean;
  placeholder?: string;
}

export default function CommitField({
  value,
  label,
  disabled,
  onCommit,
  showFullValue = false,
  onDirtyChange,
  optional = false,
  multiline = false,
  numeric = false,
  outlined = false,
  code = false,
  placeholder,
}: Props) {
  const { t } = useTranslation("diagrams");
  const [draft, setDraft] = useState(value);
  const [baseline, setBaseline] = useState(value);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const pending = useRef(false);
  const dirty = draft !== baseline;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const onDirtyRef = useRef(onDirtyChange);
  onDirtyRef.current = onDirtyChange;
  useEffect(() => {
    // Server refreshes must not replace a failed or still-uncommitted draft.
    if (!dirtyRef.current) {
      setDraft(value);
      setBaseline(value);
    }
  }, [value]);
  useEffect(() => {
    onDirtyRef.current?.(dirty);
  }, [dirty]);
  useEffect(() => () => onDirtyRef.current?.(false), []);
  const commit = async () => {
    if (pending.current || disabled) return;
    const next = draft.trim();
    if ((!next && !optional) || next === baseline) {
      setDraft(baseline);
      return;
    }
    pending.current = true;
    setStatus("saving");
    try {
      const saved = await onCommit(next);
      if (saved === false) setStatus("error");
      else {
        setDraft(next);
        setBaseline(next);
        setStatus("saved");
      }
    } catch {
      setStatus("error");
    } finally {
      pending.current = false;
    }
  };
  return (
    <Box sx={{ minWidth: 0, width: "100%" }}>
      <TextField
        size="small"
        variant={outlined ? "outlined" : "standard"}
        label={outlined ? label : undefined}
        placeholder={placeholder}
        value={draft}
        disabled={disabled || status === "saving"}
        error={status === "error"}
        multiline={multiline}
        minRows={multiline ? 2 : undefined}
        maxRows={multiline ? 8 : undefined}
        // Lines up with its column in both directions; the text keeps its own.
        sx={outlined ? undefined : { "& input": { textAlign: "left" } }}
        slotProps={{
          htmlInput: {
            ...(outlined ? {} : { "aria-label": label }),
            ...(numeric ? { inputMode: "numeric" } : {}),
            dir: code || numeric ? "ltr" : "auto",
            title: showFullValue ? draft : undefined,
          },
        }}
        onChange={(e) => {
          setDraft(numeric ? e.target.value.replace(/\D/g, "") : e.target.value);
          setStatus("idle");
        }}
        onBlur={() => {
          if (status !== "error") void commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !multiline) {
            e.preventDefault();
            void commit();
          }
          if (e.key === "Escape") {
            setDraft(value);
            setBaseline(value);
            setStatus("idle");
          }
        }}
        fullWidth
      />
      <Box role="status" aria-live="polite" sx={{ minHeight: dirty || status !== "idle" ? 18 : 0 }}>
        {(dirty || status !== "idle") && (
          <Typography variant="caption" color={status === "error" ? "error" : "text.secondary"}>
            {t(`dataModels.erdEditing.${status === "idle" ? "editing" : status}`)}
          </Typography>
        )}
        {status === "error" && (
          <Button size="small" onMouseDown={(e) => e.preventDefault()} onClick={() => void commit()}>
            {t("dataModels.retry")}
          </Button>
        )}
      </Box>
    </Box>
  );
}
