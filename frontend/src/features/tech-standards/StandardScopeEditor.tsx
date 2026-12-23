/**
 * Where a standard applies (GovOrg): a product or a product category, narrowed by
 * version, usage role, environment and dates. A use outside every scope stays
 * "Not assessed".
 */
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import CardPicker from "@/components/CardPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { typeKey } from "@/lib/semantics";
import type { StandardScope, StandardScopeOption } from "@/types";
import { useScopeLabels } from "./useScopeLabels";

const EMPTY: StandardScope = {
  product: null,
  product_category: null,
  version_from: null,
  version_to: null,
  usage_role: null,
  environment: null,
  valid_from: null,
  valid_to: null,
  excluded: false,
};

interface Props {
  scopes: StandardScope[];
  onChange: (scopes: StandardScope[]) => void;
  readOnly?: boolean;
}

export default function StandardScopeEditor({ scopes, onChange, readOnly = false }: Props) {
  const { t } = useTranslation(["reports", "common"]);
  const { options, optionLabel } = useScopeLabels();

  const set = (index: number, change: Partial<StandardScope>) =>
    onChange(scopes.map((s, i) => (i === index ? { ...s, ...change } : s)));

  const choice = (
    index: number,
    key: "product_category" | "usage_role" | "environment",
    list: StandardScopeOption[] | undefined,
    label: string,
    any: string,
    disabled = false,
  ) => (
    <TextField
      select
      size="small"
      label={label}
      value={options ? (scopes[index][key] ?? "") : ""}
      disabled={readOnly || disabled}
      onChange={(e) => set(index, { [key]: e.target.value || null })}
      slotProps={{ select: { displayEmpty: true } }}
      sx={{ flex: "1 1 160px" }}
    >
      <MenuItem value="">{any}</MenuItem>
      {(list ?? []).map((o) => (
        <MenuItem key={o.key} value={o.key}>
          {optionLabel(o)}
        </MenuItem>
      ))}
    </TextField>
  );

  const text = (index: number, key: "version_from" | "version_to", label: string) => (
    <TextField
      size="small"
      label={label}
      value={scopes[index][key] ?? ""}
      disabled={readOnly}
      onChange={(e) => set(index, { [key]: e.target.value || null })}
      sx={{ flex: "1 1 110px" }}
    />
  );

  const day = (index: number, key: "valid_from" | "valid_to", label: string) => (
    <TextField
      type="date"
      size="small"
      label={label}
      value={scopes[index][key] ?? ""}
      disabled={readOnly}
      onChange={(e) => set(index, { [key]: e.target.value || null })}
      sx={{ flex: "1 1 150px" }}
    />
  );

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t("techStandards.scope.title")}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t("techStandards.scope.help")}
      </Typography>
      {scopes.length === 0 && <Alert severity="info">{t("techStandards.scope.none")}</Alert>}
      {scopes.map((scope, index) => (
        <Paper key={index} variant="outlined" sx={{ p: 1.5 }}>
          <Stack spacing={1.5}>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "flex-start" }}>
              <Box sx={{ flex: "2 1 240px" }}>
                <CardPicker
                  types={typeKey("technologyProduct")}
                  value={scope.product}
                  onChange={(v) =>
                    set(index, {
                      product: v ? { id: v.id, name: v.name, type: v.type } : null,
                      ...(v ? { product_category: null } : {}),
                    })
                  }
                  label={t("techStandards.scope.product")}
                  disabled={readOnly || !!scope.product_category}
                  size="small"
                />
              </Box>
              {choice(
                index,
                "product_category",
                options?.categories,
                t("techStandards.scope.category"),
                "—",
                !!scope.product,
              )}
              {!readOnly && (
                <Tooltip title={t("techStandards.scope.remove")}>
                  <IconButton
                    size="small"
                    aria-label={t("techStandards.scope.remove")}
                    onClick={() => onChange(scopes.filter((_, i) => i !== index))}
                  >
                    <MaterialSymbol icon="delete" size={18} />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {text(index, "version_from", t("techStandards.scope.versionFrom"))}
              {text(index, "version_to", t("techStandards.scope.versionTo"))}
              {choice(
                index,
                "usage_role",
                options?.usage_roles,
                t("techStandards.scope.role"),
                t("techStandards.scope.anyRole"),
              )}
              {choice(
                index,
                "environment",
                options?.environments,
                t("techStandards.scope.environment"),
                t("techStandards.scope.anyEnvironment"),
              )}
            </Box>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
              {day(index, "valid_from", t("techStandards.scope.validFrom"))}
              {day(index, "valid_to", t("techStandards.scope.validTo"))}
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={scope.excluded}
                    disabled={readOnly}
                    onChange={(e) => set(index, { excluded: e.target.checked })}
                  />
                }
                label={t("techStandards.scope.excluded")}
              />
            </Box>
          </Stack>
        </Paper>
      ))}
      {!readOnly && (
        <Box>
          <Button
            size="small"
            startIcon={<MaterialSymbol icon="add" size={18} />}
            onClick={() => onChange([...scopes, EMPTY])}
          >
            {t("techStandards.scope.add")}
          </Button>
        </Box>
      )}
    </Stack>
  );
}
