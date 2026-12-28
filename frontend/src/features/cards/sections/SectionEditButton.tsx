import { useEffect, useRef, type MutableRefObject } from "react";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";

/** The pencil in a section's header. Its name says which section it edits. */
export default function SectionEditButton({
  section,
  onEdit,
  returnFocus,
}: {
  section: string;
  onEdit: () => void;
  /** Set by the section's Save and Cancel: the pencil, back in place of the
   *  form, takes the focus the form's button had. */
  returnFocus?: MutableRefObject<boolean>;
}) {
  const { t } = useTranslation("cards");
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!returnFocus?.current) return;
    returnFocus.current = false;
    ref.current?.focus({ preventScroll: true });
  }, [returnFocus]);
  const label = t("sections.edit", { section });
  return (
    <Tooltip title={label}>
      <IconButton
        ref={ref}
        size="small"
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
        // The header toggles on Enter and Space; the pencil's are its own.
        onKeyDown={(e) => e.stopPropagation()}
      >
        <MaterialSymbol icon="edit" size={16} />
      </IconButton>
    </Tooltip>
  );
}

/** Save and Cancel of a section stay on screen while a long form scrolls. */
export const SECTION_ACTIONS_SX = {
  position: "sticky",
  bottom: 0,
  zIndex: 2,
  display: "flex",
  gap: 1,
  justifyContent: "flex-end",
  mt: 2,
  py: 1,
  bgcolor: "background.paper",
  borderTop: 1,
  borderColor: "divider",
} as const;
