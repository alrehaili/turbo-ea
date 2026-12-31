import Button from "@mui/material/Button";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { OptionalFields } from "@/features/cards/fieldVisibility";

/** "Show optional fields (3)" under a section's fields. Draws nothing when no
 * empty optional field is there to show. */
export default function OptionalFieldsToggle({
  section,
  optional: { optionalCount, showOptional, toggleOptional },
}: {
  /** The section's title, so the control's name says which one it opens. */
  section: string;
  optional: OptionalFields;
}) {
  const { t } = useTranslation("cards");
  if (optionalCount === 0) return null;
  const label = showOptional
    ? t("attributes.hideOptional")
    : t("attributes.showOptional", { count: optionalCount });
  return (
    <Button
      size="small"
      color="inherit"
      aria-expanded={showOptional}
      aria-label={`${label}: ${section}`}
      onClick={toggleOptional}
      startIcon={<MaterialSymbol icon={showOptional ? "expand_less" : "expand_more"} size={16} />}
      sx={{ color: "text.secondary", textTransform: "none", fontWeight: 400, py: 0, minHeight: 24 }}
    >
      {label}
    </Button>
  );
}
