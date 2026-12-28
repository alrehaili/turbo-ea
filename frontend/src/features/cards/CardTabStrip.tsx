import { useCallback, useEffect, useState, type ReactNode } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { cardTabId, cardTabPanelId } from "@/features/cards/cardTabs";

export interface CardTabItem {
  value: string;
  /** The tab's name, with its count. */
  text: string;
  /** What the strip shows, when that is more than the name (an activity dot). */
  label?: ReactNode;
}

/**
 * The card's tabs. When they do not all fit, a labelled "All tabs" button sits
 * beside the strip and lists every one of them, so a tab is never reachable
 * only by scrolling sideways. The strip itself still scrolls and keeps the
 * selected tab in view.
 */
export default function CardTabStrip({
  items,
  value,
  onSelect,
  idPrefix,
}: {
  items: CardTabItem[];
  value: string;
  onSelect: (value: string) => void;
  idPrefix: string;
}) {
  const { t } = useTranslation("cards");
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [overflows, setOverflows] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  // Measured against the whole row, not the strip: the strip shrinks when the
  // button appears, and measuring it would make the button come and go.
  const measure = useCallback(() => {
    if (!root) return;
    const list = root.querySelector('[role="tablist"]');
    if (!list) return;
    const needed = Array.from(list.children).reduce(
      (width, tab) => width + (tab as HTMLElement).offsetWidth,
      0,
    );
    setOverflows(needed > root.clientWidth + 1);
  }, [root]);

  const names = items.map((i) => i.text).join("|");
  useEffect(() => {
    measure();
    if (!root || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [root, measure, names]);

  // The strip scrolls to the selected tab on its own, but before the button
  // has taken its room: a deep link would leave that tab half behind it.
  useEffect(() => {
    if (!root || !overflows) return;
    const scroller = root.querySelector<HTMLElement>(".MuiTabs-scroller");
    const tab = root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!scroller || !tab) return;
    const view = scroller.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    if (box.right > view.right) scroller.scrollLeft += box.right - view.right;
    else if (box.left < view.left) scroller.scrollLeft -= view.left - box.left;
  }, [root, overflows]);

  return (
    <Box
      ref={setRoot}
      sx={{ display: "flex", alignItems: "center", borderBottom: 1, borderColor: "divider", mb: 2 }}
    >
      <Tabs
        value={value}
        onChange={(_, v: string) => onSelect(v)}
        variant="scrollable"
        scrollButtons={false}
        aria-label={t("tabs.label")}
        sx={{ flex: 1, minWidth: 0 }}
      >
        {items.map((item) => (
          <Tab
            key={item.value}
            value={item.value}
            label={item.label ?? item.text}
            id={cardTabId(idPrefix, item.value)}
            aria-controls={item.value === value ? cardTabPanelId(idPrefix) : undefined}
          />
        ))}
      </Tabs>
      {overflows && (
        <>
          <Button
            size="small"
            color="inherit"
            aria-haspopup="menu"
            aria-expanded={!!anchor}
            onClick={(e) => setAnchor(e.currentTarget)}
            endIcon={<MaterialSymbol icon="arrow_drop_down" size={18} />}
            sx={{ flexShrink: 0, ml: 1, textTransform: "none", whiteSpace: "nowrap" }}
          >
            {t("tabs.all")}
          </Button>
          <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
            {items.map((item) => (
              <MenuItem
                key={item.value}
                selected={item.value === value}
                aria-current={item.value === value ? "page" : undefined}
                onClick={() => {
                  setAnchor(null);
                  onSelect(item.value);
                }}
              >
                {item.text}
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
    </Box>
  );
}
