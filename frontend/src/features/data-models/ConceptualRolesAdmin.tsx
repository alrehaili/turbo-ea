import { useState } from "react";
import { Alert, Autocomplete, Box, Button, Stack, TextField, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel, useRelationLabel } from "@/hooks/useResolveLabel";
import { api } from "@/api/client";
import type { DmRoles } from "@/types";

function Editor({ initial }: { initial: DmRoles }) {
  const { t } = useTranslation("diagrams");
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relationLabel = useRelationLabel();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const lists = ["concept_types", "domain_types", "context_types"] as const;
  const allowed = new Set(lists.flatMap((key) => value[key]));
  const save = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { configured: _configured, ...payload } = value;
      void _configured;
      setValue(await api.put<DmRoles>("/data-models/roles", payload));
      setMessage(t("dataModels.setup.rolesSaved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={2}>
      <Typography>{t("dataModels.setup.rolesHelp")}</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      {message && <Alert severity="success">{message}</Alert>}
      {lists.map((key) => (
        <Autocomplete
          key={key}
          multiple
          disabled={busy}
          options={types
            .filter((item) => !item.is_hidden && (!allowed.has(item.key) || value[key].includes(item.key)))
            .map((item) => item.key)}
          value={value[key]}
          getOptionLabel={(key) => {
            const item = types.find((item) => item.key === key);
            return item ? typeLabel(item) : key;
          }}
          onChange={(_, next) =>
            setValue((old) => {
              const updated = { ...old, [key]: next };
              const kept = new Set(lists.flatMap((name) => updated[name]));
              return {
                ...updated,
                eligible_relation_types: old.eligible_relation_types.filter((key) =>
                  relationTypes.some(
                    (item) => item.key === key && kept.has(item.source_type_key) && kept.has(item.target_type_key),
                  ),
                ),
              };
            })
          }
          renderInput={(params) => <TextField {...params} label={t(`dataModels.setup.${key}`)} />}
        />
      ))}
      <Autocomplete
        multiple
        disabled={busy}
        options={relationTypes
          .filter((item) => !item.is_hidden && allowed.has(item.source_type_key) && allowed.has(item.target_type_key))
          .map((item) => item.key)}
        value={value.eligible_relation_types}
        getOptionLabel={(key) => {
          const item = relationTypes.find((item) => item.key === key);
          return item ? `${relationLabel(item)} (${typeLabel(types.find((type) => type.key === item.source_type_key))} → ${typeLabel(types.find((type) => type.key === item.target_type_key))}) [${item.key}]` : key;
        }}
        onChange={(_, next) => setValue({ ...value, eligible_relation_types: next })}
        renderInput={(params) => <TextField {...params} label={t("dataModels.setup.eligible_relation_types")} />}
      />
      <Button variant="contained" disabled={busy} onClick={() => void save()}>
        {t("dataModels.apply")}
      </Button>
    </Stack>
  );
}

export default function ConceptualRolesAdmin() {
  const { user } = useAuthContext();
  const { t } = useTranslation("diagrams");
  const allowed = !!(user?.permissions?.["*"] || user?.permissions?.["admin.metamodel"]);
  const query = useApiQuery<DmRoles>(allowed ? "/data-models/roles" : null);
  return (
    <Box sx={{ p: 3, maxWidth: 800 }}>
      <Typography variant="h5" component="h1" sx={{ mb: 2 }}>
        {t("dataModels.setup.rolesTitle")}
      </Typography>
      {!allowed && <Alert severity="warning">{t("dataModels.setup.rolesDenied")}</Alert>}
      {query.error && <Alert severity="error">{query.error.message}</Alert>}
      {query.data && <Editor initial={query.data} />}
    </Box>
  );
}
