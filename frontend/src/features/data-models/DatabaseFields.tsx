/** The database engine and database a physical design is meant for: free text, with the usual engines offered. */
import { useTranslation } from "react-i18next";
import Autocomplete from "@mui/material/Autocomplete";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";

/** Product names, the same in every language; any other engine can be typed. */
export const DATABASE_ENGINES = [
  "PostgreSQL",
  "Oracle Database",
  "Microsoft SQL Server",
  "MySQL",
  "MariaDB",
  "IBM Db2",
  "SAP HANA",
  "Snowflake",
  "SQLite",
];

interface Props {
  engine: string;
  database: string;
  onEngine: (value: string) => void;
  onDatabase: (value: string) => void;
  /** Leaving a field, for a form that saves as you go. */
  onCommit?: () => void;
  disabled?: boolean;
  size?: "small" | "medium";
}

export default function DatabaseFields({ engine, database, onEngine, onDatabase, onCommit, disabled, size }: Props) {
  const { t } = useTranslation("diagrams");
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <Autocomplete
        freeSolo
        sx={{ flex: 1 }}
        size={size}
        disabled={disabled}
        options={DATABASE_ENGINES}
        inputValue={engine}
        onInputChange={(_, value) => onEngine(value.slice(0, 100))}
        onBlur={onCommit}
        renderInput={(params) => <TextField {...params} label={t("dataModels.design.engine")} />}
      />
      <TextField
        sx={{ flex: 1 }}
        size={size}
        disabled={disabled}
        label={t("dataModels.design.database")}
        value={database}
        onChange={(e) => onDatabase(e.target.value)}
        onBlur={onCommit}
        slotProps={{ htmlInput: { dir: "auto", maxLength: 200 } }}
      />
    </Stack>
  );
}
