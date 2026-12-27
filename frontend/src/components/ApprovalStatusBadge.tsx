import { useState } from "react";
import Chip from "@mui/material/Chip";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListSubheader from "@mui/material/ListSubheader";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "./MaterialSymbol";
import { STATUS_COLORS } from "@/theme/tokens";

export type ApprovalAction = "submit" | "approve" | "reject" | "reset";

/** One thing standing between the card and its approval (#1494), shown in
 * the menu under the Approve item. `onClick` takes the user to where it is
 * fixed; the menu closes either way. */
export interface ApprovalBlockedReason {
  key: string;
  label: string;
  onClick?: () => void;
}

/** How many reasons the menu lists before it says "N more". */
export const MAX_MENU_REASONS = 6;

interface Props {
  status: string;
  size?: "small" | "medium";
  canChange?: boolean;
  onAction?: (action: ApprovalAction) => void;
  /** Called every time the menu opens (to re-check what blocks approval). */
  onMenuOpen?: () => void;
  /** Disables Approve, on top of its being disabled for an approved card. */
  approveDisabled?: boolean;
  /** Review mode: the waiting step belongs to somebody else. */
  decideDisabled?: boolean;
  /** Why Approve is disabled; listed as menu items so they are reachable by
   * keyboard and touch (a hover tooltip on a disabled item is neither). */
  blockedReasons?: ApprovalBlockedReason[];
  /** Runs when the "N more" item is chosen (show the full list elsewhere). */
  onMoreReasons?: () => void;
  /** Multi-step review mode (NORA stage gates — [FORK] WP2.2): drafts are
   * submitted for review instead of approved directly; approve/reject decide
   * the current chain step. */
  governanceEnabled?: boolean;
}

const STATUS_CONFIG: Record<
  string,
  { color: "default" | "success" | "warning" | "error" | "info"; icon: string }
> = {
  DRAFT: { color: "default", icon: "edit_note" },
  IN_REVIEW: { color: "info", icon: "hourglass_top" },
  APPROVED: { color: "success", icon: "verified" },
  BROKEN: { color: "warning", icon: "warning" },
  REJECTED: { color: "error", icon: "cancel" },
};

export default function ApprovalStatusBadge({
  status,
  size = "small",
  canChange,
  onAction,
  governanceEnabled,
  onMenuOpen,
  approveDisabled = false,
  decideDisabled = false,
  blockedReasons,
  onMoreReasons,
}: Props) {
  // Stryker disable next-line ArrayDeclaration,StringLiteral: equivalent, "common" is the default namespace and every cards key here is written "cards:…"; all namespaces are bundled at init
  const { t } = useTranslation(["common", "cards"]);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const cfg = STATUS_CONFIG[status];
  if (!cfg) return null;

  const interactive = canChange && onAction;
  const openMenu = (el: HTMLElement | null) => {
    setAnchorEl(el);
    onMenuOpen?.();
  };
  const reasons = blockedReasons ?? [];
  const shown = reasons.slice(0, MAX_MENU_REASONS);
  const hiddenCount = reasons.length - shown.length;

  const item = (
    action: ApprovalAction,
    icon: string,
    color: string,
    label: string,
    disabled: boolean,
  ) => (
    <MenuItem
      key={action}
      onClick={() => {
        onAction?.(action);
        setAnchorEl(null);
      }}
      disabled={disabled}
    >
      <MaterialSymbol icon={icon} size={18} color={color} />
      <Typography sx={{ ml: 1 }}>{label}</Typography>
    </MenuItem>
  );

  // What blocks approval (#1494), listed under the Approve item. An array,
  // not a Fragment: MUI's Menu does not accept a Fragment child.
  const reasonItems = [
    ...(shown.length > 0
      ? [
          // Stryker disable next-line ObjectLiteral,StringLiteral: presentation only
          <ListSubheader key="reasons-title" sx={{ lineHeight: 2, bgcolor: "transparent" }}>
            {t("cards:approval.reasonsTitle")}
          </ListSubheader>,
        ]
      : []),
    ...shown.map((r) => (
      <MenuItem
        key={`reason-${r.key}`}
        dense
        onClick={() => {
          setAnchorEl(null);
          r.onClick?.();
        }}
        // Stryker disable next-line ObjectLiteral,StringLiteral: presentation only
        sx={{ pl: 3, whiteSpace: "normal", maxWidth: 360 }}
      >
        <MaterialSymbol icon="error_outline" size={16} color={STATUS_COLORS.warning} />
        <Typography
          variant="body2"
          // Stryker disable next-line ObjectLiteral: presentation only
          sx={{ ml: 1 }}
        >
          {r.label}
        </Typography>
      </MenuItem>
    )),
    ...(hiddenCount > 0
      ? [
          <MenuItem
            key="reasons-more"
            dense
            onClick={() => {
              setAnchorEl(null);
              onMoreReasons?.();
            }}
            // Stryker disable next-line ObjectLiteral: presentation only
            sx={{ pl: 3 }}
          >
            <Typography
              variant="body2"
              color="text.secondary"
              // Stryker disable next-line ObjectLiteral: presentation only
              sx={{ ml: 3 }}
            >
              {t("cards:approval.moreReasons", { count: hiddenCount })}
            </Typography>
          </MenuItem>,
        ]
      : []),
    ...(shown.length > 0 ? [<Divider key="reasons-divider" />] : []),
  ];

  const menuItems = governanceEnabled
    ? [
        item(
          "submit",
          "send",
          STATUS_COLORS.info ?? STATUS_COLORS.neutral,
          t("actions.submitForReview"),
          status === "IN_REVIEW" || status === "APPROVED",
        ),
        item(
          "approve",
          "verified",
          STATUS_COLORS.success,
          t("actions.approveStep"),
          status !== "IN_REVIEW" || approveDisabled || decideDisabled,
        ),
        ...reasonItems,
        item(
          "reject",
          "cancel",
          STATUS_COLORS.error,
          t("actions.returnForCorrection"),
          status !== "IN_REVIEW" || decideDisabled,
        ),
        item(
          "reset",
          "restart_alt",
          STATUS_COLORS.neutral,
          t("actions.resetToDraft"),
          status === "DRAFT",
        ),
      ]
    : [
        item(
          "approve",
          "verified",
          STATUS_COLORS.success,
          t("actions.approve"),
          status === "APPROVED" || approveDisabled,
        ),
        ...reasonItems,
        item("reject", "cancel", STATUS_COLORS.error, t("actions.reject"), status === "REJECTED"),
        item(
          "reset",
          "restart_alt",
          STATUS_COLORS.neutral,
          t("actions.resetToDraft"),
          status === "DRAFT",
        ),
      ];

  return (
    <>
      <Chip
        size={size}
        label={t(`status.${status.toLowerCase()}`)}
        color={cfg.color}
        variant="outlined"
        icon={<MaterialSymbol icon={cfg.icon} size={16} />}
        deleteIcon={
          interactive ? (
            <MaterialSymbol icon="arrow_drop_down" size={18} />
          ) : undefined
        }
        onDelete={
          interactive
            ? (e) => openMenu(e.currentTarget.closest(".MuiChip-root") as HTMLElement | null)
            : undefined
        }
        onClick={interactive ? (e) => openMenu(e.currentTarget) : undefined}
        sx={interactive ? { cursor: "pointer" } : undefined}
      />
      {interactive && (
        <Menu anchorEl={anchorEl} open={!!anchorEl} onClose={() => setAnchorEl(null)}>
          {menuItems}
        </Menu>
      )}
    </>
  );
}
