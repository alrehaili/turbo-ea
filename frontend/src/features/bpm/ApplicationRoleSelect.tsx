import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { useTranslation } from "react-i18next";
import type { ProcessElement } from "@/types";

interface Props {
  value: ProcessElement["application_role"];
  onChange: (role: "" | "supports" | "automates") => void;
}

/**
 * GovOrg: what the linked application does for a step. Supporting a step and
 * performing it are different facts, so the person says which; until then no
 * relationship is recorded between the application and the process.
 */
export default function ApplicationRoleSelect({ value, onChange }: Props) {
  const { t } = useTranslation("bpm");
  return (
    <TextField
      select
      size="small"
      variant="standard"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value as "" | "supports" | "automates")}
      helperText={value ? undefined : t("flowTab.applicationRole.noneHint")}
      slotProps={{
        select: { displayEmpty: true },
        htmlInput: { "aria-label": t("flowTab.applicationRole.label") },
      }}
      sx={{ minWidth: 160 }}
    >
      <MenuItem value="">{t("flowTab.applicationRole.none")}</MenuItem>
      <MenuItem value="supports">{t("flowTab.applicationRole.supports")}</MenuItem>
      <MenuItem value="automates">{t("flowTab.applicationRole.automates")}</MenuItem>
    </TextField>
  );
}
