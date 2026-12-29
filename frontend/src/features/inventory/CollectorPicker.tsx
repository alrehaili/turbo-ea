/**
 * What a downloaded workbook covers: whole domains with one click, or single
 * building blocks. Nothing chosen means everything.
 */
import { useTranslation } from "react-i18next";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { type CollectorDomain, toggleDomain } from "./govorgWorkbook";

interface Props {
  domains: CollectorDomain[];
  /** Keys of the chosen building blocks. */
  chosen: string[];
  onChange: (chosen: string[]) => void;
  disabled: boolean;
  /** Texts of another page; the workbook dialog keeps the defaults. */
  title?: string;
  hint?: string;
  placeholder?: string;
}

export default function CollectorPicker({
  domains,
  chosen,
  onChange,
  disabled,
  title,
  hint,
  placeholder,
}: Props) {
  const { t } = useTranslation("inventory");
  const options = domains.flatMap((d) => d.types.map((type) => ({ ...type, domain: d.label })));
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <Typography variant="subtitle2">{title ?? t("workbook.collect.title")}</Typography>
      <Typography variant="body2" color="text.secondary">
        {hint ?? t("workbook.collect.hint")}
      </Typography>
      <Box
        role="group"
        aria-label={t("workbook.collect.domains")}
        sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}
      >
        {domains.map((domain) => {
          const all = domain.types.every((type) => chosen.includes(type.key));
          return (
            <Chip
              key={domain.key}
              label={domain.label}
              color={all ? "primary" : "default"}
              variant={all ? "filled" : "outlined"}
              aria-pressed={all}
              disabled={disabled}
              onClick={() => onChange(toggleDomain(domain, chosen))}
            />
          );
        })}
      </Box>
      <Autocomplete
        multiple
        size="small"
        disableCloseOnSelect
        limitTags={6}
        disabled={disabled}
        options={options}
        groupBy={(o) => o.domain}
        getOptionLabel={(o) => o.label}
        getOptionKey={(o) => o.key}
        isOptionEqualToValue={(a, b) => a.key === b.key}
        value={options.filter((o) => chosen.includes(o.key))}
        onChange={(_, value) => onChange(value.map((o) => o.key))}
        // Room for the label, which sits on the top border.
        sx={{ mt: 1 }}
        renderInput={(params) => (
          <TextField
            {...params}
            label={t("workbook.collect.blocks")}
            placeholder={
              chosen.length === 0 ? (placeholder ?? t("workbook.collect.all")) : undefined
            }
          />
        )}
      />
    </Box>
  );
}
