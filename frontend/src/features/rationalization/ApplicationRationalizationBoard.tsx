/**
 * Application Rationalization (Governance): the portfolio with its TIME
 * proposals, and the assessments in which people decide. The open tab and the
 * open assessment live in the address, so a link, Back and a refresh keep them.
 */
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasPermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { isGovorg } from "@/lib/semantics";
import { FORK_PALETTE } from "@/theme/tokens";
import AssessmentBoard from "./AssessmentBoard";
import AssessmentList from "./AssessmentList";
import PortfolioTab from "./PortfolioTab";

export default function ApplicationRationalizationBoard() {
  const { t } = useTranslation("reports");
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const assessment = params.get("assessment");
  // Only GovOrg records the fit scores a proposal comes from.
  const portfolio = isGovorg();
  const tab = !portfolio || assessment || params.get("tab") === "assessments" ? "assessments" : "portfolio";
  const rights = {
    canManage: hasPermission(user?.permissions, "rationalization.manage"),
    showCosts: hasPermission(user?.permissions, "costs.view"),
  };

  return (
    <Box sx={{ maxWidth: 1500, mx: "auto", p: { xs: 0, sm: 2 } }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: portfolio ? 1 : 3 }}>
        <MaterialSymbol icon="recycling" size={26} color={FORK_PALETTE.oceanBlue} />
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
          {t("rationalization.title")}
        </Typography>
      </Box>
      {portfolio && (
        <Tabs
          value={tab}
          onChange={(_, next: string) => setParams({ tab: next })}
          sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}
        >
          <Tab value="portfolio" label={t("rationalization.tab.portfolio")} sx={{ textTransform: "none" }} />
          {/* Also the way back to the list, which a click on the open tab would not report. */}
          <Tab
            value="assessments"
            label={t("rationalization.tab.assessments")}
            onClick={() => assessment && setParams({ tab: "assessments" })}
            sx={{ textTransform: "none" }}
          />
        </Tabs>
      )}
      {tab === "portfolio" ? (
        <PortfolioTab canManage={rights.canManage} />
      ) : assessment ? (
        <AssessmentBoard key={assessment} id={assessment} {...rights} />
      ) : (
        <AssessmentList {...rights} />
      )}
    </Box>
  );
}
