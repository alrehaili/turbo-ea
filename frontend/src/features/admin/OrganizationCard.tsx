/** The name of the organization the workspace belongs to, in English and Arabic. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { DEFAULT_ORGANIZATION, setOrganization, type OrganizationName } from "@/i18n";

interface Props {
  value: OrganizationName;
  onSaved: (message: string) => void;
}

export default function OrganizationCard({ value, onSaved }: Props) {
  const { t } = useTranslation(["admin", "common"]);
  const [name, setName] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const saved = await api.patch<OrganizationName>("/settings/organization", name);
      setName(saved);
      setOrganization(saved);
      onSaved(t("settings.organization.updated"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper sx={{ p: 3, mb: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", mb: 2, gap: 1 }}>
        <MaterialSymbol icon="account_balance" size={22} />
        <Typography variant="h6" fontWeight={600}>
          {t("settings.organization.title")}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("settings.organization.description")}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
        {(["en", "ar"] as const).map((lang) => (
          <TextField
            key={lang}
            size="small"
            label={t(`settings.organization.${lang}`)}
            value={name[lang]}
            onChange={(e) => setName({ ...name, [lang]: e.target.value })}
            placeholder={DEFAULT_ORGANIZATION[lang]}
            inputProps={{ maxLength: 120, dir: lang === "ar" ? "rtl" : "ltr" }}
            sx={{ minWidth: 280 }}
          />
        ))}
        <Button
          variant="contained"
          size="small"
          onClick={save}
          disabled={saving}
          startIcon={<MaterialSymbol icon="save" size={18} />}
          sx={{ textTransform: "none" }}
        >
          {saving ? t("common:labels.loading") : t("common:actions.save")}
        </Button>
      </Box>
    </Paper>
  );
}
