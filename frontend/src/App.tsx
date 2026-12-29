import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate, useParams } from "react-router";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { CacheProvider } from "@emotion/react";
import CircularProgress from "@mui/material/CircularProgress";
import Box from "@mui/material/Box";
import i18n, { dirForLocale } from "@/i18n";
import { useAuth } from "@/hooks/useAuth";
import { AuthProvider } from "@/hooks/AuthContext";
import { ThemeModeContext, useThemeModeState } from "@/hooks/useThemeMode";
import DocumentTitle from "@/components/DocumentTitle";
import { buildTheme } from "@/theme";
import { ltrCache, rtlCache } from "@/theme/emotionCache";
import AppLayout from "@/layouts/AppLayout";
import LoginPage from "@/features/auth/LoginPage";
import ModuleGate from "@/components/ModuleGate";
import RouteGuard from "@/components/RouteGuard";
import { isGovorg } from "@/lib/semantics";

const SsoCallback = lazy(() => import("@/features/auth/SsoCallback"));
const SetPasswordPage = lazy(() => import("@/features/auth/SetPasswordPage"));
const ForgotPasswordPage = lazy(() => import("@/features/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/features/auth/ResetPasswordPage"));

// --- Lazy-loaded page components (route-level code splitting) ---
const Dashboard = lazy(() => import("@/features/dashboard/Dashboard"));
const InventoryPage = lazy(() => import("@/features/inventory/InventoryPage"));
const CardDetail = lazy(() => import("@/features/cards/CardDetail"));
const ErrorBoundary = lazy(() => import("@/components/ErrorBoundary"));
const PortfolioReport = lazy(() => import("@/features/reports/PortfolioReport"));
const ReportCatalogPage = lazy(() => import("@/features/reports/ReportCatalogPage"));
const ViewLibraryPage = lazy(() => import("@/features/view-library/ViewLibraryPage"));
const LayerSwimlaneOverview = lazy(() => import("@/features/layers/LayerSwimlaneOverview"));
const LayersDashboard = lazy(() => import("@/features/layers/LayersDashboard"));
const TraceabilityView = lazy(() => import("@/features/layers/TraceabilityView"));
const ApplicationSummaryReport = lazy(
  () => import("@/features/reports/ApplicationSummaryReport"),
);
const FlexiblePortfolioReport = lazy(() => import("@/features/reports/FlexiblePortfolioReport"));
const CapabilityMapReport = lazy(() => import("@/features/reports/CapabilityMapReport"));
const LifecycleReport = lazy(() => import("@/features/reports/LifecycleReport"));
const TransformationRoadmap = lazy(() => import("@/features/reports/TransformationRoadmap"));
const DependencyReport = lazy(() => import("@/features/reports/DependencyReport"));
const GapAnalysisReport = lazy(() => import("@/features/reports/GapAnalysisReport"));
const ProjectAlignmentReport = lazy(() => import("@/features/govorg-reports/ProjectAlignmentReport"));
const MandateCoverageReport = lazy(() => import("@/features/govorg-reports/MandateCoverageReport"));
const ServiceDigitizationReport = lazy(() => import("@/features/govorg-reports/ServiceDigitizationReport"));
const ApplicationOverlapReport = lazy(() => import("@/features/govorg-reports/ApplicationOverlapReport"));
const OpenSourceReport = lazy(() => import("@/features/govorg-reports/OpenSourceReport"));
const InfrastructureConcentrationReport = lazy(() => import("@/features/govorg-reports/InfrastructureConcentrationReport"));
const SecurityAlignmentReport = lazy(() => import("@/features/govorg-reports/SecurityAlignmentReport"));
const AiReadinessReport = lazy(() => import("@/features/govorg-reports/AiReadinessReport"));
const DataOwnershipGovorgReport = lazy(() => import("@/features/govorg-reports/DataOwnershipGovorgReport"));
const StructureViewReport = lazy(() => import("@/features/govorg-reports/StructureViewReport"));
const DataModelTraceReport = lazy(() => import("@/features/govorg-reports/DataModelTraceReport"));
const InventoryReadinessReport = lazy(() => import("@/features/govorg-reports/InventoryReadinessReport"));
const DgaEvidenceReport = lazy(() => import("@/features/govorg-reports/DgaEvidenceReport"));
const ExecutiveValueReport = lazy(() => import("@/features/govorg-reports/ExecutiveValueReport"));
const CapabilityCoverageReport = lazy(() => import("@/features/govorg-reports/CapabilityCoverageReport"));
const CapabilityGapsReport = lazy(() => import("@/features/govorg-reports/CapabilityGapsReport"));
const NoraProgramPage = lazy(() => import("@/features/nora/NoraProgramPage"));
const MaturityPage = lazy(() => import("@/features/maturity/MaturityPage"));
const ReferenceModelsPage = lazy(() => import("@/features/reference-models/ReferenceModelsPage"));
const ReferenceModelsLanding = lazy(
  () => import("@/features/reference-models/browse/ReferenceModelsLanding"),
);
const ReferenceModelBrowsePage = lazy(
  () => import("@/features/reference-models/browse/ReferenceModelBrowsePage"),
);
const OrgChartReport = lazy(() => import("@/features/reports/OrgChartReport"));
const ServiceTraceabilityReport = lazy(
  () => import("@/features/reports/ServiceTraceabilityReport"),
);
const KpiScorecardReport = lazy(() => import("@/features/reports/KpiScorecardReport"));
const ServiceCatalogueReport = lazy(() => import("@/features/reports/ServiceCatalogueReport"));
const LayerSummaryReport = lazy(() => import("@/features/reports/LayerSummaryReport"));
const SecurityOverviewReport = lazy(() => import("@/features/reports/SecurityOverviewReport"));
const ReferenceModelsReport = lazy(
  () => import("@/features/reports/ReferenceModelsReport"),
);
const ProcessMapReport = lazy(() => import("@/features/reports/ProcessMapReport"));
const InteroperabilityReport = lazy(() => import("@/features/reports/InteroperabilityReport"));
const TechnologyLandscapeReport = lazy(
  () => import("@/features/reports/TechnologyLandscapeReport"),
);
const StrategicHouseReport = lazy(() => import("@/features/reports/StrategicHouseReport"));
const StrategyCascadeReport = lazy(() => import("@/features/reports/StrategyCascadeReport"));
// Phase 4: Specialized NORA Renderers
const StrategicHouseSpecReport = lazy(() => import("@/features/reports/specialized/StrategicHouseReport"));
const BeneficiaryJourneyMapReport = lazy(() => import("@/features/reports/specialized/BeneficiaryJourneyMapReport"));
const DatacenterDistributionReport = lazy(() => import("@/features/reports/specialized/DatacenterDistributionReport"));
const NetworkTopologyReport = lazy(() => import("@/features/reports/specialized/NetworkTopologyReport"));
const SecurityDeploymentReport = lazy(() => import("@/features/reports/specialized/SecurityDeploymentReport"));
const ValueChainReport = lazy(() => import("@/features/reports/ValueChainReport"));
const AppModulesReport = lazy(() => import("@/features/reports/AppModulesReport"));
const ChangeImpactWorkbench = lazy(() => import("@/features/reports/ChangeImpactWorkbench"));
const ExecutiveStrategyMap = lazy(() => import("@/features/reports/ExecutiveStrategyMap"));
const ApplicationRationalizationBoard = lazy(
  () => import("@/features/rationalization/ApplicationRationalizationBoard"),
);
const BenefitsRegisterPage = lazy(() => import("@/features/benefits/BenefitsRegisterPage"));
const RepositoryFreshnessView = lazy(() => import("@/features/reports/RepositoryFreshnessView"));
const TechnologyStandardsRadar = lazy(
  () => import("@/features/tech-standards/TechnologyStandardsRadar"),
);
const ResilienceView = lazy(() => import("@/features/reports/ResilienceView"));
const ArchitectureReviewBoard = lazy(() => import("@/features/arb/ArchitectureReviewBoard"));
const ScenarioPlanning = lazy(() => import("@/features/scenarios/ScenarioPlanning"));
const DataFlowMap = lazy(() => import("@/features/reports/DataFlowMap"));
const DataOwnershipReport = lazy(() => import("@/features/reports/DataOwnershipReport"));
const DataDomainLandscape = lazy(() => import("@/features/reports/DataDomainLandscape"));
const DataClassificationReport = lazy(() => import("@/features/reports/DataClassificationReport"));
const ApplicationDataCrudMatrix = lazy(() => import("@/features/reports/ApplicationDataCrudMatrix"));
const DataObjectRelationshipModel = lazy(() => import("@/features/reports/DataObjectRelationshipModel"));
const CurrentVsTargetComparison = lazy(() => import("@/features/reports/CurrentVsTargetComparison"));
const GapSummaryReport = lazy(() => import("@/features/reports/GapSummaryReport"));
const TargetArchitectureLandscape = lazy(() => import("@/features/reports/TargetArchitectureLandscape"));
const TransitionRoadmap = lazy(() => import("@/features/reports/TransitionRoadmap"));
const InitiativeGapTraceability = lazy(() => import("@/features/reports/InitiativeGapTraceability"));
const IntegrationStatusView = lazy(() => import("@/features/reports/IntegrationStatusView"));
// Phase 7: Technology Deployment & Cloud Views
const TechnologyPortfolioReport = lazy(() => import("@/features/reports/TechnologyPortfolioReport"));
const CloudAdoptionView = lazy(() => import("@/features/reports/CloudAdoptionView"));
const TechnologyStackView = lazy(() => import("@/features/reports/TechnologyStackView"));
// Phase 8: Standards & Security Traceability
const SecurityControlsCoverage = lazy(() => import("@/features/reports/SecurityControlsCoverage"));
const StandardsComplianceMatrix = lazy(() => import("@/features/reports/StandardsComplianceMatrix"));
const PrinciplesTraceability = lazy(() => import("@/features/reports/PrinciplesTraceability"));
const ExceptionWaiverMatrix = lazy(() => import("@/features/reports/ExceptionWaiverMatrix"));
// Phase 9: Beneficiary Experience Views
const PersonaCatalog = lazy(() => import("@/features/reports/PersonaCatalog"));
const JourneyMap = lazy(() => import("@/features/reports/JourneyMap"));
const TouchpointMatrix = lazy(() => import("@/features/reports/TouchpointMatrix"));
const ExperienceHeatmap = lazy(() => import("@/features/reports/ExperienceHeatmap"));
const BeneficiaryLandscape = lazy(() => import("@/features/reports/BeneficiaryLandscape"));
const ServiceTouchpointTraceability = lazy(() => import("@/features/reports/ServiceTouchpointTraceability"));
const PersonaBeneficiaryMapping = lazy(() => import("@/features/reports/PersonaBeneficiaryMapping"));
const CostReport = lazy(() => import("@/features/reports/CostReport"));
const MatrixReport = lazy(() => import("@/features/reports/MatrixReport"));
const DataQualityReport = lazy(() => import("@/features/reports/DataQualityReport"));
const EolReport = lazy(() => import("@/features/reports/EolReport"));
const SavedReportsPage = lazy(() => import("@/features/reports/SavedReportsPage"));
const DiagramsPage = lazy(() => import("@/features/diagrams/DiagramsPage"));
const DiagramViewer = lazy(() => import("@/features/diagrams/DiagramViewer"));
const DiagramEditor = lazy(() => import("@/features/diagrams/DiagramEditor"));
const ConceptualRolesAdmin = lazy(() => import("@/features/data-models/ConceptualRolesAdmin"));
const ConceptualRevision = lazy(() => import("@/features/data-models/conceptual/ConceptualRevision"));
const DataModelsPage = lazy(() => import("@/features/data-models/DataModelsPage"));
const DataModelWorkspace = lazy(() => import("@/features/data-models/DataModelWorkspace"));
const CatalogExplorerPage = lazy(() => import("@/features/data-models/catalog/CatalogExplorerPage"));
const TodosPage = lazy(() => import("@/features/todos/TodosPage"));
const EaDeliveryReport = lazy(() => import("@/features/reports/EaDeliveryReport"));
const SoAWEditor = lazy(() => import("@/features/ea-delivery/SoAWEditor"));
const SoAWPreview = lazy(() => import("@/features/ea-delivery/SoAWPreview"));
const ADREditor = lazy(() => import("@/features/ea-delivery/ADREditor"));
const ADRPreview = lazy(() => import("@/features/ea-delivery/ADRPreview"));
const AdmWorkspaceListPage = lazy(() => import("@/features/adm/AdmWorkspaceListPage"));
const AdmWorkspacePage = lazy(() => import("@/features/adm/AdmWorkspacePage"));
const RiskDetailPage = lazy(
  () => import("@/features/grc/risk/RiskDetailPage"),
);
const GrcPage = lazy(() => import("@/features/grc/GrcPage"));
const MetamodelAdmin = lazy(() => import("@/features/admin/MetamodelAdmin"));
const UsersAdmin = lazy(() => import("@/features/admin/UsersAdmin"));
const SettingsAdmin = lazy(() => import("@/features/admin/SettingsAdmin"));
const CollectionRoundsPage = lazy(() => import("@/features/data-collection/CollectionRoundsPage"));
const MyCollectionsPage = lazy(() => import("@/features/data-collection/MyCollectionsPage"));
const CollectionRoundPage = lazy(() => import("@/features/data-collection/CollectionRoundPage"));
const SurveysAdmin = lazy(() => import("@/features/admin/SurveysAdmin"));
const ExtensionsAdmin = lazy(() => import("@/features/admin/ExtensionsAdmin"));
const ExtensionRoutesOutlet = lazy(() => import("@/lib/ExtensionRoutesOutlet"));
const SurveyBuilder = lazy(() => import("@/features/admin/SurveyBuilder"));
const SurveyResults = lazy(() => import("@/features/admin/SurveyResults"));
const SurveyRespond = lazy(() => import("@/features/surveys/SurveyRespond"));
const PortalViewer = lazy(() => import("@/features/web-portals/PortalViewer"));
const PublicDiagramPage = lazy(() => import("@/features/diagrams/PublicDiagramPage"));
const BpmDashboard = lazy(() => import("@/features/bpm/BpmDashboard"));
const ProcessFlowEditorPage = lazy(() => import("@/features/bpm/ProcessFlowEditorPage"));
const PpmHome = lazy(() => import("@/features/ppm/PpmHome"));
const PpmProjectDetail = lazy(() => import("@/features/ppm/PpmProjectDetail"));
const PpmProjectReport = lazy(() => import("@/features/ppm/PpmProjectReport"));
const TurboLensPage = lazy(() => import("@/features/turbolens/TurboLensPage"));
const AssessmentViewer = lazy(() => import("@/features/turbolens/AssessmentViewer"));
const CapabilityCataloguePage = lazy(
  () => import("@/features/capability-catalogue/CapabilityCataloguePage"),
);
const ProcessCataloguePage = lazy(
  () => import("@/features/process-catalogue/ProcessCataloguePage"),
);
const ValueStreamCataloguePage = lazy(
  () => import("@/features/value-stream-catalogue/ValueStreamCataloguePage"),
);
const PrinciplesCataloguePage = lazy(
  () => import("@/features/principles-catalogue/PrinciplesCataloguePage"),
);

/** A page whose standard version reads card types the GovOrg metamodel does not have. */
function ByMetamodel({ govorg, standard }: { govorg: ReactNode; standard: ReactNode }) {
  return isGovorg() ? govorg : standard;
}

/** Preserve the :id when redirecting /ea-delivery/risks/:id → /grc/risks/:id. */
function LegacyRiskDetailRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/grc/risks/${id ?? ""}`} replace />;
}

/** Centered spinner shown while lazy components are loading. */
function PageLoader() {
  return (
    <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "60vh" }}>
      <CircularProgress />
    </Box>
  );
}

/** Inner component that handles authenticated vs public routes. */
function AppRoutes() {
  const {
    user,
    loading,
    login,
    ssoCallback,
    setPassword,
    logout,
    refreshUser,
    proxySession,
  } = useAuth();

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh" }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!user) {
    return (
      <Routes>
        {/* Public portal route — accessible without login */}
        <Route path="/portal/:slug" element={<Suspense fallback={<PageLoader />}><PortalViewer /></Suspense>} />
        <Route path="/embed/diagram/:slug" element={<Suspense fallback={<PageLoader />}><PublicDiagramPage /></Suspense>} />
        {/* SSO callback route — shared by user login and SSO-gated portals */}
        <Route
          path="/auth/callback"
          element={<Suspense fallback={<PageLoader />}><SsoCallback onSsoCallback={ssoCallback} /></Suspense>}
        />
        {/* Password setup route (for invited users) */}
        <Route
          path="/auth/set-password"
          element={<Suspense fallback={<PageLoader />}><SetPasswordPage onSetPassword={setPassword} /></Suspense>}
        />
        {/* Forgot / reset password routes */}
        <Route
          path="/auth/forgot-password"
          element={<Suspense fallback={<PageLoader />}><ForgotPasswordPage /></Suspense>}
        />
        <Route
          path="/auth/reset-password"
          element={<Suspense fallback={<PageLoader />}><ResetPasswordPage /></Suspense>}
        />
        {/* Everything else redirects to login */}
        <Route
          path="*"
          element={
            <LoginPage onLogin={login} onProxySession={proxySession} />
          }
        />
      </Routes>
    );
  }

  return (
    <Routes>
      {/* Public portal route — also accessible when logged in */}
      <Route path="/portal/:slug" element={<Suspense fallback={<PageLoader />}><PortalViewer /></Suspense>} />
        <Route path="/embed/diagram/:slug" element={<Suspense fallback={<PageLoader />}><PublicDiagramPage /></Suspense>} />
      {/* SSO callback — reachable while logged in too, so an admin previewing an
          SSO portal completes the portal sign-in on the same shared route. */}
      <Route
        path="/auth/callback"
        element={<Suspense fallback={<PageLoader />}><SsoCallback onSsoCallback={ssoCallback} /></Suspense>}
      />
      {/* Authenticated routes */}
      <Route
        path="*"
        element={
          <AuthProvider user={user} refreshUser={refreshUser}>
          <AppLayout user={user} onLogout={logout}>
            <Suspense fallback={<PageLoader />}>
              {/* One guard for the whole table: every route is gated on the
                  permission ROUTE_PERMISSIONS declares for it, so a typed URL
                  is checked exactly like the nav item that leads to it. */}
              <RouteGuard>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/cards/:id" element={<ErrorBoundary label="Card Detail"><CardDetail /></ErrorBoundary>} />
                <Route path="/view-library" element={<ViewLibraryPage />} />
                <Route path="/reports/view-library" element={<Navigate to="/view-library" replace />} />
                {/* Layers tab — rich per-layer swim-lane overviews (moved off /reports/). */}
                <Route path="/layers/overview" element={<LayersDashboard />} />
                <Route path="/layers/traceability" element={<TraceabilityView />} />
                <Route path="/layers/strategy" element={<LayerSwimlaneOverview layer="Strategy" />} />
                <Route path="/layers/business" element={<LayerSwimlaneOverview layer="Business" />} />
                <Route path="/layers/beneficiary" element={<LayerSwimlaneOverview layer="Beneficiary Experience" />} />
                <Route path="/layers/application" element={<LayerSwimlaneOverview layer="Application" />} />
                <Route path="/layers/data" element={<LayerSwimlaneOverview layer="Data" />} />
                <Route path="/layers/technology" element={<LayerSwimlaneOverview layer="Technology" />} />
                <Route path="/layers/security" element={<SecurityOverviewReport />} />
                <Route path="/layers/ai" element={<LayerSwimlaneOverview layer="AI" />} />
                <Route path="/layers/ai-summary" element={<LayerSummaryReport layer="AI" />} />
                <Route path="/layers/strategy-summary" element={<LayerSummaryReport layer="Strategy" />} />
                <Route path="/layers/business-summary" element={<LayerSummaryReport layer="Business" />} />
                <Route path="/layers/beneficiary-summary" element={<LayerSummaryReport layer="Beneficiary Experience" />} />
                <Route path="/layers/application-summary" element={<ApplicationSummaryReport />} />
                <Route path="/layers/data-summary" element={<LayerSummaryReport layer="Data" />} />
                <Route path="/layers/technology-summary" element={<LayerSummaryReport layer="Technology" />} />
                <Route path="/layers/security-summary" element={<LayerSummaryReport layer="Security" />} />
                {/* Back-compat redirects — pre-six-layer slugs + old /reports/*-layer paths. */}
                <Route path="/layers/technical" element={<Navigate to="/layers/technology" replace />} />
                <Route path="/layers/technical-summary" element={<Navigate to="/layers/technology-summary" replace />} />
                <Route path="/reports/application-layer" element={<Navigate to="/layers/application" replace />} />
                <Route path="/reports/strategy-layer" element={<Navigate to="/layers/strategy" replace />} />
                <Route path="/reports/business-layer" element={<Navigate to="/layers/business" replace />} />
                <Route path="/reports/technology-layer" element={<Navigate to="/layers/technology" replace />} />
                <Route path="/reports/security-layer" element={<Navigate to="/layers/security" replace />} />
                <Route path="/reports/application-summary" element={<Navigate to="/layers/application-summary" replace />} />
                <Route path="/reports/strategy-summary" element={<Navigate to="/layers/strategy-summary" replace />} />
                <Route path="/reports/business-summary" element={<Navigate to="/layers/business-summary" replace />} />
                <Route path="/reports/technology-summary" element={<Navigate to="/layers/technology-summary" replace />} />
                <Route path="/reports/catalog" element={<ReportCatalogPage />} />
                <Route path="/reports/portfolio" element={<PortfolioReport />} />
                <Route path="/reports/flexible-portfolio" element={<FlexiblePortfolioReport />} />
                <Route path="/reports/capability-map" element={<CapabilityMapReport />} />
                <Route path="/reports/lifecycle" element={<LifecycleReport />} />
                <Route path="/reports/transformation-roadmap" element={<TransformationRoadmap />} />
                <Route path="/reports/dependencies" element={<DependencyReport />} />
                <Route path="/reports/gap-analysis" element={<GapAnalysisReport />} />
                <Route path="/reports/project-alignment" element={<ProjectAlignmentReport />} />
                <Route path="/reports/mandate-coverage" element={<MandateCoverageReport />} />
                <Route path="/reports/digitization" element={<ServiceDigitizationReport />} />
                <Route path="/reports/application-overlap" element={<ApplicationOverlapReport />} />
                <Route path="/reports/open-source" element={<OpenSourceReport />} />
                <Route path="/reports/infrastructure-concentration" element={<InfrastructureConcentrationReport />} />
                <Route path="/reports/security-alignment" element={<SecurityAlignmentReport />} />
                <Route path="/reports/ai-readiness" element={<AiReadinessReport />} />
                <Route path="/reports/mandate-positions" element={<StructureViewReport view="mandates" />} />
                <Route path="/reports/data-model-trace" element={<DataModelTraceReport />} />
                <Route path="/reports/inventory-readiness" element={<InventoryReadinessReport />} />
                <Route path="/reports/dga-evidence" element={<DgaEvidenceReport />} />
                <Route path="/reports/executive-value" element={<ExecutiveValueReport />} />
                <Route path="/reports/capability-coverage" element={<CapabilityCoverageReport />} />
                <Route path="/reports/capability-gaps" element={<CapabilityGapsReport />} />
                <Route path="/reports/time-rationalization" element={<Navigate to="/rationalization?tab=portfolio" replace />} />
                <Route path="/nora-program" element={<NoraProgramPage />} />
                <Route path="/maturity" element={<MaturityPage />} />
                <Route path="/reference-models" element={<ReferenceModelsLanding />} />
                <Route path="/reference-models/manage" element={<ReferenceModelsPage />} />
                <Route path="/reference-models/:domain" element={<ReferenceModelBrowsePage />} />
                <Route path="/reports/org-chart" element={<OrgChartReport />} />
                <Route path="/reports/service-traceability" element={<ServiceTraceabilityReport />} />
                <Route path="/reports/kpi-scorecard" element={<KpiScorecardReport />} />
                <Route path="/reports/service-catalogue" element={<ServiceCatalogueReport />} />
                <Route
                  path="/reports/reference-models"
                  element={<ReferenceModelsReport />}
                />
                <Route path="/reports/process-map" element={<ModuleGate module="bpm"><ProcessMapReport /></ModuleGate>} />
                <Route path="/reports/interoperability" element={<InteroperabilityReport />} />
                <Route
                  path="/reports/technology-landscape"
                  element={<TechnologyLandscapeReport />}
                />
                <Route path="/reports/strategic-house" element={<StrategicHouseReport />} />
                <Route path="/reports/strategy-cascade" element={<StrategyCascadeReport />} />
                <Route path="/reports/value-chain" element={<ValueChainReport />} />
                <Route path="/reports/application-modules" element={<ByMetamodel govorg={<StructureViewReport view="modules" />} standard={<AppModulesReport />} />} />
                <Route path="/reports/impact" element={<ChangeImpactWorkbench />} />
                <Route path="/reports/strategy-map" element={<ExecutiveStrategyMap />} />
                <Route path="/rationalization" element={<ApplicationRationalizationBoard />} />
                <Route path="/benefits" element={<BenefitsRegisterPage />} />
                <Route path="/reports/freshness" element={<RepositoryFreshnessView />} />
                <Route path="/tech-standards" element={<TechnologyStandardsRadar />} />
                <Route path="/reports/resilience" element={<ResilienceView />} />
                <Route path="/arb" element={<ArchitectureReviewBoard />} />
                <Route path="/scenarios" element={<ScenarioPlanning />} />
                <Route path="/reports/data-flow" element={<DataFlowMap />} />
                <Route path="/reports/data-ownership" element={<DataOwnershipReport />} />
                <Route path="/reports/data-domain" element={<ByMetamodel govorg={<DataOwnershipGovorgReport />} standard={<DataDomainLandscape />} />} />
                <Route path="/reports/data-classification" element={<ByMetamodel govorg={<DataOwnershipGovorgReport />} standard={<DataClassificationReport />} />} />
                <Route path="/reports/app-data-crud" element={<ApplicationDataCrudMatrix />} />
                <Route path="/reports/data-relationships" element={<DataObjectRelationshipModel />} />
                <Route path="/reports/current-vs-target" element={<CurrentVsTargetComparison />} />
                <Route path="/reports/gap-summary" element={<GapSummaryReport />} />
                <Route path="/reports/target-landscape" element={<TargetArchitectureLandscape />} />
                <Route path="/reports/transition-roadmap" element={<TransitionRoadmap />} />
                <Route path="/reports/initiative-gap-traceability" element={<InitiativeGapTraceability />} />
                <Route path="/reports/integration-status" element={<IntegrationStatusView />} />
                {/* Phase 7: Technology Deployment & Cloud Views */}
                <Route path="/reports/tech-portfolio" element={<TechnologyPortfolioReport />} />
                <Route path="/reports/cloud-adoption" element={<CloudAdoptionView />} />
                <Route path="/reports/tech-stack" element={<TechnologyStackView />} />
                {/* Phase 8: Standards & Security Traceability */}
                <Route path="/reports/security-controls" element={<ByMetamodel govorg={<StructureViewReport view="security" />} standard={<SecurityControlsCoverage />} />} />
                <Route path="/reports/standards-matrix" element={<StandardsComplianceMatrix />} />
                <Route path="/reports/principles-traceability" element={<PrinciplesTraceability />} />
                <Route path="/reports/exceptions-waivers" element={<ExceptionWaiverMatrix />} />
                {/* Phase 9: Beneficiary Experience Views */}
                <Route path="/reports/personas" element={<ByMetamodel govorg={<Navigate to="/inventory?type=Persona" replace />} standard={<PersonaCatalog />} />} />
                <Route path="/reports/journey-map" element={<ByMetamodel govorg={<StructureViewReport view="journeys" />} standard={<JourneyMap />} />} />
                <Route path="/reports/touchpoint-matrix" element={<ByMetamodel govorg={<StructureViewReport view="journeys" />} standard={<TouchpointMatrix />} />} />
                <Route path="/reports/experience-heatmap" element={<ByMetamodel govorg={<StructureViewReport view="journeys" />} standard={<ExperienceHeatmap />} />} />
                <Route path="/reports/beneficiary-landscape" element={<ByMetamodel govorg={<Navigate to="/reports/matrix?row_type=Persona&col_type=Beneficiary" replace />} standard={<BeneficiaryLandscape />} />} />
                <Route path="/reports/service-touchpoints" element={<ByMetamodel govorg={<StructureViewReport view="journeys" />} standard={<ServiceTouchpointTraceability />} />} />
                <Route path="/reports/persona-beneficiary-mapping" element={<ByMetamodel govorg={<Navigate to="/reports/matrix?row_type=Persona&col_type=Beneficiary" replace />} standard={<PersonaBeneficiaryMapping />} />} />
                <Route path="/reports/nea-viewpoints" element={<Navigate to="/view-library" replace />} />
                {/* Phase 4: NORA Specialized Renderers */}
                <Route path="/reports/strategic-house-nora" element={<StrategicHouseSpecReport />} />
                <Route path="/reports/journey-map-nora" element={<ByMetamodel govorg={<StructureViewReport view="journeys" />} standard={<BeneficiaryJourneyMapReport />} />} />
                <Route path="/reports/datacenter-distribution" element={<ByMetamodel govorg={<StructureViewReport view="hosting" />} standard={<DatacenterDistributionReport />} />} />
                <Route path="/reports/network-topology" element={<ByMetamodel govorg={<StructureViewReport view="circuits" />} standard={<NetworkTopologyReport />} />} />
                <Route path="/reports/security-deployment" element={<ByMetamodel govorg={<StructureViewReport view="security" />} standard={<SecurityDeploymentReport />} />} />
                <Route path="/reports/cost" element={<CostReport />} />
                <Route path="/reports/matrix" element={<MatrixReport />} />
                <Route path="/reports/data-quality" element={<DataQualityReport />} />
                <Route path="/reports/eol" element={<EolReport />} />
                <Route path="/reports/saved" element={<SavedReportsPage />} />
                <Route path="/bpm" element={<ModuleGate module="bpm"><BpmDashboard /></ModuleGate>} />
                <Route path="/bpm/processes/:id/flow" element={<ModuleGate module="bpm"><ProcessFlowEditorPage /></ModuleGate>} />
                <Route path="/ppm" element={<ModuleGate module="ppm"><PpmHome /></ModuleGate>} />
                <Route path="/ppm/:id" element={<ModuleGate module="ppm"><PpmProjectDetail /></ModuleGate>} />
                <Route path="/ppm/:id/report" element={<ModuleGate module="ppm"><PpmProjectReport /></ModuleGate>} />
                <Route path="/diagrams" element={<DiagramsPage />} />
                <Route path="/diagrams/:id" element={<DiagramViewer />} />
                <Route path="/diagrams/:id/edit" element={<DiagramEditor />} />
                <Route path="/data-models" element={<DataModelsPage />} />
                <Route path="/data-models/explore" element={<CatalogExplorerPage />} />
                <Route path="/data-models/:id/revisions/:number" element={<ConceptualRevision />} />
                <Route path="/admin/conceptual-roles" element={<ConceptualRolesAdmin />} />
                <Route path="/data-models/:id" element={<DataModelWorkspace />} />
                {/* EA Delivery: page dissolved in 1.10.0. Initiatives workspace
                    moved to /reports/ea-delivery; risks moved to /grc?tab=risk.
                    Editor routes for SoAW and ADR keep their /ea-delivery/ paths
                    so existing bookmarks survive. */}
                <Route path="/ea-delivery" element={<Navigate to="/reports/ea-delivery" replace />} />
                <Route path="/reports/ea-delivery" element={<EaDeliveryReport />} />
                <Route path="/ea-delivery/soaw/new" element={<SoAWEditor />} />
                <Route path="/ea-delivery/soaw/:id/preview" element={<SoAWPreview />} />
                <Route path="/ea-delivery/soaw/:id" element={<SoAWEditor />} />
                <Route path="/ea-delivery/adr/new" element={<ADREditor />} />
                <Route path="/ea-delivery/adr/:id/preview" element={<ADRPreview />} />
                <Route path="/ea-delivery/adr/:id" element={<ADREditor />} />
                <Route path="/ea-delivery/adm" element={<AdmWorkspaceListPage />} />
                <Route path="/ea-delivery/adm/:workspaceId" element={<AdmWorkspacePage />} />
                <Route path="/ea-delivery/risks" element={<Navigate to="/grc?tab=risk" replace />} />
                <Route path="/ea-delivery/risks/:id" element={<LegacyRiskDetailRedirect />} />
                <Route path="/grc" element={<ModuleGate module="grc"><GrcPage /></ModuleGate>} />
                <Route path="/grc/risks/:id" element={<ModuleGate module="grc"><RiskDetailPage /></ModuleGate>} />
                <Route path="/todos" element={<TodosPage />} />
                <Route path="/surveys" element={<Navigate to="/todos?tab=surveys" />} />
                <Route path="/surveys/:surveyId/respond/:cardId" element={<SurveyRespond />} />
                <Route path="/admin/metamodel" element={<MetamodelAdmin />} />
                <Route path="/admin/users" element={<UsersAdmin />} />
                <Route path="/admin/settings" element={<SettingsAdmin />} />
                <Route path="/admin/eol" element={<Navigate to="/admin/settings?tab=eol" />} />
                <Route path="/admin/web-portals" element={<Navigate to="/admin/settings?tab=web-portals" />} />
                <Route path="/admin/servicenow" element={<Navigate to="/admin/settings?tab=servicenow" />} />
                <Route path="/admin/extensions" element={<ExtensionsAdmin />} />
                <Route path="/ext/*" element={<ExtensionRoutesOutlet />} />
                <Route path="/data-collection" element={<MyCollectionsPage />} />
                <Route path="/data-collection/:id" element={<MyCollectionsPage />} />
                <Route path="/admin/data-collection" element={<CollectionRoundsPage />} />
                <Route path="/admin/data-collection/:id" element={<CollectionRoundPage />} />
                <Route path="/admin/surveys" element={<SurveysAdmin />} />
                <Route path="/admin/surveys/new" element={<SurveyBuilder />} />
                <Route path="/admin/surveys/:id/results" element={<SurveyResults />} />
                <Route path="/admin/surveys/:id" element={<SurveyBuilder />} />
                <Route path="/turbolens" element={<ModuleGate module="turbolens"><TurboLensPage /></ModuleGate>} />
                <Route path="/turbolens/assessments/:id" element={<ModuleGate module="turbolens"><AssessmentViewer /></ModuleGate>} />
                <Route path="/admin/turbolens" element={<Navigate to="/admin/settings?tab=turbolens" />} />
                <Route path="/capability-catalogue" element={<CapabilityCataloguePage />} />
                <Route path="/process-catalogue" element={<ProcessCataloguePage />} />
                <Route path="/value-stream-catalogue" element={<ValueStreamCataloguePage />} />
                <Route path="/principles-catalogue" element={<PrinciplesCataloguePage />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
              </RouteGuard>
            </Suspense>
          </AppLayout>
          </AuthProvider>
        }
      />
    </Routes>
  );
}

export default function App() {
  const themeModeState = useThemeModeState();

  // Track the active language reactively so direction (and the emotion cache)
  // updates whenever the locale changes — covers initial load, login
  // (useAuth) and the in-app language picker (AppLayout).
  // The direction is its own state, read on every language event: a custom
  // language's right-to-left flag can change while it stays the active
  // language (the admin edits it, `refreshCustomLocale` re-emits the event).
  const [language, setLanguage] = useState(i18n.language);
  const [dir, setDir] = useState(() => dirForLocale(i18n.language));
  useEffect(() => {
    const onChange = (lng: string) => {
      setLanguage(lng);
      setDir(dirForLocale(lng));
    };
    i18n.on("languageChanged", onChange);
    return () => {
      i18n.off("languageChanged", onChange);
    };
  }, []);

  // Keep the document direction/lang in sync for native RTL behaviour
  // (scrollbars, text alignment, screen readers).
  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = language || "en";
  }, [dir, language]);

  const theme = useMemo(() => buildTheme(themeModeState.mode, dir), [themeModeState.mode, dir]);

  return (
    <ThemeModeContext.Provider value={themeModeState}>
      <CacheProvider value={dir === "rtl" ? rtlCache : ltrCache}>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <BrowserRouter>
            {/* Sole writer of `document.title`, for every route — authenticated
                and public alike — so public pages (Web Portal, set-password,
                forgot/reset, SSO callback) inherit the admin-configured
                Application Title instead of the static «Turbo EA» default baked
                into index.html (#590), and every other page names itself in
                front of it (#1085). */}
            <DocumentTitle />
            <AppRoutes />
          </BrowserRouter>
        </ThemeProvider>
      </CacheProvider>
    </ThemeModeContext.Provider>
  );
}
