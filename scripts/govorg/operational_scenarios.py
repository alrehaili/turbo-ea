"""What the operational UAT data set adds to its 89 base cards.

Everything here is invented. Every record says so in its name or description,
and no figure describes a real organization. `operational_data.py` reads this file and
loads it through the public API, as the people below.

Days are counted from the day of loading, so the set stays current whenever it
is recreated: ``-30`` is thirty days ago. A figure nobody would have is left
out on purpose: the reports have to show "not assessed", not a zero.
"""

from __future__ import annotations

SYNTHETIC = "Synthetic UAT example, not official information."

# key: (display name, role, what the person does)
PEOPLE = {
    "architect": (
        "UAT Architect",
        "ea_working_team",
        "creates cards, prepares assessments, submits",
    ),
    "reviewer": ("UAT Chief Architect", "chief_architect", "reviews, or returns for correction"),
    "committee": ("UAT Committee Chair", "ea_governance_committee", "gives the final approval"),
    "owner": ("UAT Business Owner", "member", "owns capabilities, KPIs and services"),
    "manager": ("UAT Project Manager", "member", "reports on projects"),
    "analyst": ("UAT Performance Analyst", "uat_performance", "records KPI values"),
    "verifier": ("UAT Performance Verifier", "uat_performance", "verifies KPI values"),
    "finance": ("UAT Finance Officer", "uat_finance", "confirms benefits"),
    "executive": ("UAT Executive", "uat_executive", "reads the executive dashboard"),
}

# Rights given by name to the shipped roles, on top of what they have.
ROLE_ADDITIONS = {
    "ea_working_team": ["inventory.approval_status"],
    "chief_architect": [
        *("assessments.review", "governance.assess_applicability"),
        *("governance.verify_implementation", "reports.executive_dashboard"),
    ],
    "ea_governance_committee": [
        *("adr.sign", "arb.manage", "tech_standards.approve_exception", "kpis.ratify_targets"),
        *("reports.executive_dashboard", "costs.view", "benefits.view"),
    ],
    "member": ["benefits.view", "benefits.manage"],
}
_READ = [
    *("inventory.view", "reports.ea_dashboard", "reports.portfolio", "reports.ppm_dashboard"),
    *("reports.executive_dashboard", "benefits.view", "documents.view", "stakeholders.view"),
    *("assessments.view", "grc.view", "ppm.view", "adr.view", "arb.view", "risks.view"),
    *("tech_standards.view", "nora.view", "maturity.view", "comments.view", "relations.view"),
    *("bpm.view", "diagrams.view"),
]
NEW_ROLES = {
    "uat_performance": ("UAT Performance Office", [*_READ, "kpis.measure", "kpis.verify"]),
    "uat_finance": (
        "UAT Finance",
        [*_READ, "costs.view", "benefits.validate", "benefits.confirm"],
    ),
    "uat_executive": ("UAT Executive", [*_READ, "costs.view"]),
}

OU_TOP, OU_DT, OU_EA = "OrganizationalUnit-4", "OrganizationalUnit-2", "OrganizationalUnit-3"

# (key, type, name, Arabic name, attributes, owning unit)
CARDS = [
    ("pil_digital", "Pillar", "[UAT] Digital excellence", "[اختبار] التميز الرقمي", {}, OU_TOP),
    (
        "obj_services",
        "Objective",
        "[UAT] Raise the maturity of digital services",
        "[اختبار] رفع نضج الخدمات الرقمية",
        {"objectiveType": "strategic"},
        OU_TOP,
    ),
    (
        "obj_auto",
        "Objective",
        "[UAT] Automate the core processes",
        "[اختبار] أتمتة العمليات الأساسية",
        {"objectiveType": "strategic"},
        OU_TOP,
    ),
    (
        "obj_ea",
        "Objective",
        "[UAT] Govern every digital project through architecture",
        "[اختبار] حوكمة جميع المشاريع الرقمية معماريًا",
        {"objectiveType": "strategic"},
        OU_EA,
    ),
    (
        "ini_services",
        "Initiative",
        "[UAT] Digital Services Program",
        "[اختبار] برنامج الخدمات الرقمية",
        {
            "initiativeType": "strategic",
            "initiativeLifecycle": "inProgress",
            "startDate": -330,
            "completionEndDate": 400,
            "costBudget": 5200000,
        },
        OU_DT,
    ),
    # Capabilities: core ones are recorded as operational in GovOrg.
    (
        "cap_collect",
        "BusinessCapability",
        "[UAT] Data Collection and Validation",
        "[اختبار] جمع البيانات والتحقق منها",
        {"capabilityType": "operational", "strategicImportance": "critical"},
        OU_TOP,
    ),
    (
        "cap_service",
        "BusinessCapability",
        "[UAT] Beneficiary Service Delivery",
        "[اختبار] تقديم الخدمات للمستفيدين",
        {"capabilityType": "operational", "strategicImportance": "critical"},
        OU_TOP,
    ),
    (
        "cap_permit",
        "BusinessCapability",
        "[UAT] Permit Management",
        "[اختبار] إدارة التصاريح",
        {"capabilityType": "operational", "strategicImportance": "high"},
        OU_TOP,
    ),
    (
        "cap_inspect",
        "BusinessCapability",
        "[UAT] Field Inspection",
        "[اختبار] التفتيش الميداني",
        {"capabilityType": "operational", "strategicImportance": "high"},
        OU_TOP,
    ),
    (
        "cap_strategy",
        "BusinessCapability",
        "[UAT] Strategy and Performance Management",
        "[اختبار] إدارة الاستراتيجية والأداء",
        {"capabilityType": "strategic", "strategicImportance": "high"},
        OU_TOP,
    ),
    (
        "cap_it",
        "BusinessCapability",
        "[UAT] Information Technology Management",
        "[اختبار] إدارة تقنية المعلومات",
        {"capabilityType": "supporting", "strategicImportance": "medium"},
        OU_DT,
    ),
    (
        "cap_finance",
        "BusinessCapability",
        "[UAT] Financial Management",
        "[اختبار] الإدارة المالية",
        {"capabilityType": "supporting", "strategicImportance": "medium"},
        OU_TOP,
    ),
    # Services and processes: different levels, one of them not assessed.
    (
        "svc_permit",
        "GovService",
        "[UAT] Issue a Permit",
        "[اختبار] إصدار تصريح",
        {
            "serviceType": "core",
            "serviceStatus": "active",
            "serviceAudience": "external",
            "serviceMaturity": "transactional",
            "automationLevel": "3",
            "slaDays": 3,
            "slaCalendar": "businessDays",
            "beneficiaryType": ["businessSector", "individuals"],
            "deliveryChannel": ["webBrowser", "mobileApplication"],
        },
        OU_TOP,
    ),
    (
        "svc_renew",
        "GovService",
        "[UAT] Renew a Permit",
        "[اختبار] تجديد تصريح",
        {
            "serviceType": "core",
            "serviceStatus": "active",
            "serviceAudience": "external",
            "serviceMaturity": "proactive",
            "automationLevel": "4",
            "slaDays": 1,
            "slaCalendar": "businessDays",
            "beneficiaryType": ["businessSector"],
            "deliveryChannel": ["webBrowser", "mobileApplication"],
        },
        OU_TOP,
    ),
    (
        "svc_complaint",
        "GovService",
        "[UAT] Submit a Complaint",
        "[اختبار] تقديم شكوى",
        {
            "serviceType": "core",
            "serviceStatus": "active",
            "serviceAudience": "external",
            "serviceMaturity": "informational",
            "automationLevel": "1",
            "beneficiaryType": ["individuals"],
            "deliveryChannel": ["callCenter", "email"],
        },
        OU_TOP,
    ),
    (
        "svc_data",
        "GovService",
        "[UAT] Request Open Data",
        "[اختبار] طلب البيانات المفتوحة",
        {
            "serviceType": "supporting",
            "serviceStatus": "active",
            "serviceAudience": "both",
            "serviceMaturity": "notAssessed",
            "automationLevel": "notAssessed",
        },
        OU_TOP,
    ),
    (
        "prc_permit",
        "BusinessProcess",
        "[UAT] Assess and Issue Permits",
        "[اختبار] تقييم التصاريح وإصدارها",
        {
            "processType": "core",
            "automationLevel": "3",
            "processMaturity": "3",
            "durationDays": 3,
            "durationCalendar": "businessDays",
        },
        OU_TOP,
    ),
    (
        "prc_inspect",
        "BusinessProcess",
        "[UAT] Plan and Carry Out Inspections",
        "[اختبار] تخطيط أعمال التفتيش وتنفيذها",
        {"processType": "core", "automationLevel": "1", "processMaturity": "2"},
        OU_TOP,
    ),
    (
        "prc_complaint",
        "BusinessProcess",
        "[UAT] Handle Complaints",
        "[اختبار] معالجة الشكاوى",
        {"processType": "core", "automationLevel": "0", "processMaturity": "1"},
        OU_TOP,
    ),
    (
        "prc_budget",
        "BusinessProcess",
        "[UAT] Prepare the Annual Budget",
        "[اختبار] إعداد الميزانية السنوية",
        {"processType": "support"},
        OU_TOP,
    ),
    # Applications: current, in transition and target.
    (
        "app_portal",
        "Application",
        "[UAT] Services Portal",
        "[اختبار] بوابة الخدمات",
        {
            "appLayer": "coreBusiness",
            "criticality": "high",
            "mfa": "required",
            "businessFit": "4",
            "technicalFit": "4",
            "timeDecision": "invest",
            "targetAudience": "external",
            "accessMethod": ["webBrowser", "mobileApplication"],
            "assessmentDate": -40,
            "annualOperatingCost": 260000,
        },
        OU_TOP,
    ),
    (
        "app_case",
        "Application",
        "[UAT] Case Management System",
        "[اختبار] نظام إدارة الحالات",
        {
            "appLayer": "coreBusiness",
            "criticality": "high",
            "mfa": "required",
            "businessFit": "3",
            "technicalFit": "2",
            "timeDecision": "migrate",
            "targetAudience": "internal",
            "assessmentDate": -40,
            "annualOperatingCost": 310000,
        },
        OU_TOP,
    ),
    (
        "app_erp",
        "Application",
        "[UAT] Finance and Resources System",
        "[اختبار] نظام المالية والموارد",
        {
            "appLayer": "supporting",
            "criticality": "medium",
            "mfa": "required",
            "businessFit": "4",
            "technicalFit": "3",
            "timeDecision": "tolerate",
            "targetAudience": "internal",
        },
        OU_TOP,
    ),
    (
        "app_unified",
        "Application",
        "[UAT] Unified Case and Permit Platform",
        "[اختبار] المنصة الموحدة للحالات والتصاريح",
        {
            "appLayer": "coreBusiness",
            "criticality": "high",
            "mfa": "required",
            "plannedLaunchDate": 180,
            "targetAudience": "internal",
        },
        OU_TOP,
    ),
    # Projects: completed, on track, at risk, delayed, suspended, approved.
    (
        "prj_portal",
        "Project",
        "[UAT] Services Portal Renewal",
        "[اختبار] تجديد بوابة الخدمات",
        {
            "projectStatus": "completed",
            "priority": "high",
            "startDate": -400,
            "completionEndDate": -60,
            "budget": 1400000,
            "projectCategory": "digitalTransformation",
        },
        OU_DT,
    ),
    (
        "prj_renew",
        "Project",
        "[UAT] Automatic Permit Renewal",
        "[اختبار] التجديد الآلي للتصاريح",
        {
            "projectStatus": "active",
            "priority": "high",
            "startDate": -120,
            "completionEndDate": 90,
            "budget": 650000,
            "projectCategory": "digitalTransformation",
        },
        OU_DT,
    ),
    (
        "prj_unified",
        "Project",
        "[UAT] Unified Case and Permit Platform Delivery",
        "[اختبار] تنفيذ المنصة الموحدة",
        {
            "projectStatus": "active",
            "priority": "high",
            "startDate": -210,
            "completionEndDate": -15,
            "budget": 2300000,
            "projectCategory": "applicationDevelopment",
        },
        OU_DT,
    ),
    (
        "prj_inspect",
        "Project",
        "[UAT] Mobile Inspection",
        "[اختبار] التفتيش عبر الأجهزة المحمولة",
        {
            "projectStatus": "active",
            "priority": "medium",
            "startDate": -75,
            "completionEndDate": 150,
            "budget": 480000,
            "projectCategory": "digitalTransformation",
        },
        OU_DT,
    ),
    (
        "prj_open",
        "Project",
        "[UAT] Open Data Service",
        "[اختبار] خدمة البيانات المفتوحة",
        {
            "projectStatus": "suspended",
            "priority": "low",
            "startDate": -160,
            "completionEndDate": 60,
            "projectCategory": "dataAnalytics",
        },
        OU_DT,
    ),
    (
        "prj_complaint",
        "Project",
        "[UAT] Digital Complaint Handling",
        "[اختبار] رقمنة معالجة الشكاوى",
        {
            "projectStatus": "approved",
            "priority": "medium",
            "startDate": 30,
            "completionEndDate": 270,
            "budget": 390000,
            "projectCategory": "digitalTransformation",
        },
        OU_DT,
    ),
    # KPIs: see KPI_STEPS for what happens to each.
    (
        "kpi_digital",
        "KPI",
        "[UAT] Share of services completed online",
        "[اختبار] نسبة الخدمات المنجزة إلكترونيًا",
        {
            "indicatorLevel": "strategic",
            "measurementUnit": "percentage",
            "polarity": "ascending",
            "baselineValue": 40,
            "targetValue": 70,
            "measurementFrequency": "quarterly",
        },
        OU_TOP,
    ),
    (
        "kpi_days",
        "KPI",
        "[UAT] Average days to issue a permit",
        "[اختبار] متوسط أيام إصدار التصريح",
        {
            "indicatorLevel": "strategic",
            "measurementUnit": "days",
            "polarity": "descending",
            "baselineValue": 9,
            "targetValue": 3,
            "measurementFrequency": "quarterly",
        },
        OU_TOP,
    ),
    (
        "kpi_auto",
        "KPI",
        "[UAT] Share of core processes automated",
        "[اختبار] نسبة العمليات الأساسية المؤتمتة",
        {
            "indicatorLevel": "strategic",
            "measurementUnit": "percentage",
            "polarity": "ascending",
            "baselineValue": 20,
            "targetValue": 60,
        },
        OU_TOP,
    ),
    (
        "kpi_review",
        "KPI",
        "[UAT] Projects reviewed before they start",
        "[اختبار] المشاريع المراجعة معماريًا قبل بدئها",
        {
            "indicatorLevel": "strategic",
            "measurementUnit": "percentage",
            "polarity": "ascending",
            "baselineValue": 10,
            "targetValue": 100,
        },
        OU_EA,
    ),
    (
        "kpi_satisfaction",
        "KPI",
        "[UAT] Beneficiary satisfaction",
        "[اختبار] رضا المستفيدين",
        {
            "indicatorLevel": "strategic",
            "measurementUnit": "percentage",
            "polarity": "ascending",
            "baselineValue": 68,
            "targetValue": 85,
        },
        OU_TOP,
    ),
    (
        "pol_mfa",
        "Policy",
        "[UAT] Secure Sign-in Policy",
        "[اختبار] سياسة الدخول الآمن",
        {
            "policyType": "internal",
            "policyStatus": "active",
            "policyLink": "https://example.invalid/uat/secure-sign-in",
        },
        OU_DT,
    ),
]
TARGET = {"app_unified": "target", "app_case": "transition"}

_PLANNED = {
    "changeAction": "enhancesModifies",
    "architectureState": "target",
    "deliveryStatus": "proposed",
    "changeEvidenceReference": "UAT scope only",
}
_NEW = {**_PLANNED, "changeAction": "introduces"}
_RETIRE = {**_PLANNED, "changeAction": "retires"}

# (relation type key, from, to, attributes)
LINKS = [
    ("relNora2PillarObjective", "pil_digital", "obj_services", None),
    ("relNora2PillarObjective", "pil_digital", "obj_auto", None),
    ("relNora2PillarObjective", "pil_digital", "obj_ea", None),
    ("relNora2PillarInitiative", "pil_digital", "ini_services", None),
    ("govorgRel019", "obj_services", "ini_services", None),
    ("govorgRel019", "obj_auto", "ini_services", None),
    ("govorgRel030", "obj_services", "kpi_digital", None),
    ("govorgRel030", "obj_services", "kpi_days", None),
    ("govorgRel030", "obj_services", "kpi_satisfaction", None),
    ("govorgRel030", "obj_auto", "kpi_auto", None),
    ("govorgRel030", "obj_ea", "kpi_review", None),
    *(
        ("relNora2InitiativeProject", "ini_services", p, {"primaryInitiative": True})
        for p in (
            "prj_portal",
            "prj_renew",
            "prj_unified",
            "prj_inspect",
            "prj_open",
            "prj_complaint",
        )
    ),
    ("govorgRel023", "prj_portal", "obj_services", None),
    ("govorgRel023", "prj_renew", "obj_services", None),
    ("govorgRel023", "prj_renew", "obj_auto", None),
    ("govorgRel023", "prj_unified", "obj_auto", None),
    ("govorgRel023", "prj_inspect", "obj_auto", None),
    ("govorgRel023", "prj_complaint", "obj_services", None),
    ("govorgRel023", "Project-1", "obj_ea", None),
    ("govorgRel006", OU_DT, "Project-1", None),
    (
        "govorgRel681",
        "prj_portal",
        "app_portal",
        {**_PLANNED, "architectureState": "current", "deliveryStatus": "delivered"},
    ),
    ("govorgRel691", "prj_renew", "svc_renew", _PLANNED),
    ("govorgRel690", "prj_renew", "prc_permit", _PLANNED),
    ("govorgRel681", "prj_unified", "app_unified", _NEW),
    ("govorgRel681", "prj_unified", "app_case", _RETIRE),
    ("govorgRel690", "prj_inspect", "prc_inspect", _PLANNED),
    ("govorgRel689", "prj_inspect", "cap_inspect", _PLANNED),
    ("govorgRel690", "prj_complaint", "prc_complaint", _PLANNED),
    ("govorgRel691", "prj_open", "svc_data", _PLANNED),
    ("govorgRel681", "Project-1", "Application-2", _RETIRE),
    ("relApplicationSuccessor", "app_unified", "app_case", None),
    ("govorgRel060", "cap_permit", "prc_permit", None),
    ("govorgRel060", "cap_inspect", "prc_inspect", None),
    ("govorgRel060", "cap_service", "prc_complaint", None),
    ("govorgRel060", "cap_finance", "prc_budget", None),
    ("govorgRel062", "cap_permit", "svc_permit", None),
    ("govorgRel062", "cap_permit", "svc_renew", None),
    ("govorgRel062", "cap_service", "svc_complaint", None),
    ("govorgRel065", "svc_permit", "prc_permit", None),
    ("govorgRel065", "svc_renew", "prc_permit", None),
    ("govorgRel065", "svc_complaint", "prc_complaint", None),
    ("govorgRel174", "svc_permit", "app_portal", None),
    ("govorgRel174", "svc_renew", "app_portal", None),
    ("relAppToBC", "app_portal", "cap_service", None),
    ("relAppToBC", "app_case", "cap_permit", None),
    ("relAppToBC", "app_erp", "cap_finance", None),
    ("relAppToBC", "app_unified", "cap_permit", None),
    ("govorgRel729", "app_case", "prc_permit", None),
    ("relNora2ApplicationBusinessProcess", "app_case", "prc_permit", None),
    ("govorgRel729", "app_erp", "prc_budget", None),
    ("govorgRel147", "app_portal", "svc_renew", None),
    ("govorgRel119", "app_case", "DataObject-2", {"readsData": "yes", "updatesData": "yes"}),
    ("govorgRel190", "app_portal", "Server-1", None),
    ("govorgRel190", "app_case", "Server-1", None),
    ("govorgRel021", "cap_permit", "obj_services", None),
    ("govorgRel021", "cap_service", "obj_services", None),
    ("relPolicyToGovService", "pol_mfa", "svc_permit", None),
    ("govorgRel090", "pol_mfa", "app_portal", None),
    ("govorgRel090", "pol_mfa", "Application-2", None),
]

# Cards left out of the final approval, and why. Every other complete card is
# submitted by the architect and approved in two steps by two other people.
DRAFTS = [
    "AIAgent-1",
    "AIModel-1",
    "AIKnowledgeBase-1",
    "AIUseCase-1",
    "app_unified",
    "svc_data",
    "cap_finance",
]
AT_REVIEWER = ["app_erp", "prc_budget", "Interface-1"]
AT_COMMITTEE = ["app_case", "prj_inspect"]
RETURNED = {
    "svc_complaint": "Record the service level and who may use the service, then submit again.",
    "Application-2": "The retirement date and its replacement are not agreed. Correct both.",
}
# Returned once, corrected by the architect, submitted again and approved.
CORRECTED = {
    "prc_inspect": (
        "Describe what starts the process and what it produces.",
        {
            "triggerEvent": "Approved monthly inspection plan",
            "processOutputs": "Signed inspection report",
        },
    )
}
# Changed after its approval, so the approval no longer holds.
CHANGED_AFTER = {"cap_it": "Scope extended after the approval. " + SYNTHETIC}
CONFIRMED = [
    "app_portal",
    "svc_permit",
    "svc_renew",
    "cap_permit",
    "cap_service",
    "prc_permit",
    "Application-1",
    "Application-3",
    "DataObject-1",
    "Server-1",
]

OWNED = [
    "cap_collect",
    "cap_service",
    "cap_permit",
    "cap_inspect",
    "cap_strategy",
    "cap_finance",
    "BusinessCapability-1",
    "BusinessCapability-3",
    "svc_permit",
    "svc_renew",
    "app_portal",
    "Application-1",
    "Application-2",
    "kpi_digital",
    "kpi_days",
    "kpi_auto",
    "kpi_review",
    "kpi_satisfaction",
    "KPI-3",
    "obj_services",
    "obj_auto",
    "obj_ea",
    "Objective-1",
]
MANAGED = [
    "prj_portal",
    "prj_renew",
    "prj_unified",
    "prj_inspect",
    "prj_open",
    "prj_complaint",
    "Project-1",
    "Project-2",
    "ini_services",
]

PRINCIPLES = [
    (
        "Reuse before buy, buy before build",
        "business",
        "An existing solution is assessed first.",
        "Less duplication and lower running cost.",
        "Every project records the reuse assessment.",
    ),
    (
        "Services are digital by default",
        "business",
        "A service is designed for completion online.",
        "Beneficiaries finish without a visit.",
        "Other channels remain for those who need them.",
    ),
    (
        "Data has one owner and one source",
        "data",
        "Each data entity names its owner and authoritative source.",
        "Decisions rest on one value.",
        "Copies are taken from the source and never corrected locally.",
    ),
    (
        "Security is designed in",
        "security",
        "Security requirements are part of the first design.",
        "Late controls cost more.",
        "A project shows its security assessment before it is approved.",
    ),
    (
        "Open standards for integration",
        "application",
        "Systems exchange data through documented interfaces.",
        "Replacement stays possible.",
        "Point-to-point links need an approved exception.",
    ),
]
# (title, description, principle numbers)
DESIGN_STANDARDS = [
    (
        "Service design standard",
        "Every core service has an online channel and a service level.",
        [1],
    ),
    ("Data ownership standard", "Owner, classification and source are recorded per entity.", [2]),
]
# (key, name, classification, category, mandate, scopes)
STANDARDS = [
    (
        "std_db",
        "Relational database baseline",
        "approved",
        "data",
        "mandatory",
        [{"product_id": "TechnologyProduct-3"}],
    ),
    (
        "std_os",
        "Server operating system baseline",
        "restricted",
        "technology",
        "mandatory",
        [{"product_id": "TechnologyProduct-2"}],
    ),
    (
        "std_run",
        "Container platform baseline",
        "preferred",
        "cloud",
        "recommended",
        [{"product_id": "TechnologyProduct-1"}],
    ),
    ("std_mfa", "Multi-factor sign-in", "approved", "security", "mandatory", []),
]

# capability: (level, target or None, how far it gets, evidence)
CAPABILITIES = {
    "cap_collect": (3, 4, "confirmed", "Workshop with the process owners; 12 sampled files."),
    "cap_service": (
        2,
        4,
        "confirmed",
        "Service catalogue review and channel statistics (invented).",
    ),
    "cap_permit": (3, 4, "confirmed", "Process walk-through and system report (invented)."),
    "cap_strategy": (3, 3, "confirmed", "Review of the planning cycle."),
    "BusinessCapability-1": (2, 4, "confirmed", "Self-assessment against the maturity template."),
    "cap_inspect": (1, 3, "submitted", "Interviews with two inspection teams."),
    "BusinessCapability-3": (2, 4, "returned", "Notes of one meeting."),
}
# capability with a level gap: the project meant to close it
GAPS = {"cap_service": "prj_renew", "cap_permit": "prj_unified", "BusinessCapability-1": None}

# KPI: (ratified, value this quarter and this year, verified)
KPI_STEPS = {
    "kpi_digital": (True, 74, True),  # on target
    "kpi_days": (True, 5, True),  # off target, lower is better
    "kpi_auto": (True, 45, False),  # recorded, not verified yet
    "kpi_review": (True, None, False),  # ratified, no value recorded
    "kpi_satisfaction": (False, 79, True),  # verified, target not approved
    "KPI-3": (True, 82, True),  # off target
}

ALIGNMENT = [
    "strategy_trace",
    "target_change",
    "ownership",
    "reuse",
    "impact",
    "data",
    "security",
    "cloud",
    "standards",
]
# project: (criteria not met or not assessed, how far it gets, note)
ALIGNMENTS = {
    "prj_portal": ({}, "approved", None),
    "prj_renew": ({"cloud": "not_applicable"}, "approved", None),
    "prj_unified": (
        {"standards": "non_compliant", "security": "not_assessed"},
        "conditional",
        "Security assessment and the operating system exception before go-live.",
    ),
    "prj_inspect": ({"data": "not_assessed"}, "submitted", None),
    "Project-2": (
        {"cloud": "not_assessed"},
        "returned",
        "Add the hosting decision and the reuse assessment, then submit again.",
    ),
    "Project-1": ({"target_change": "compliant", "reuse": "compliant"}, "reviewed", None),
}
# project: does it need an architecture review
APPLICABILITY = {
    "prj_portal": True,
    "prj_renew": True,
    "prj_unified": True,
    "prj_inspect": True,
    "prj_complaint": True,
    "Project-1": True,
    "prj_open": False,
}
# (key, project, title, outcome)
REVIEWS = [
    ("arb_portal", "prj_portal", "Services portal renewal", "approved"),
    ("arb_renew", "prj_renew", "Automatic permit renewal", "approved"),
    ("arb_unified", "prj_unified", "Unified platform design", "approved"),
    ("arb_complaint", "prj_complaint", "Digital complaint handling", "approved"),
    ("arb_apps", "Project-1", "Application rationalization, first wave", "scheduled"),
    ("arb_inspect", "prj_inspect", "Mobile inspection", "deferred"),
    ("arb_open", "prj_open", "Open data service: first proposal", "rejected"),
]
# (key, title, context, decision, consequences, linked cards, how far it gets)
DECISIONS = [
    (
        "adr_portal",
        "Deliver external services through one portal",
        "Services were reached through separate sites.",
        "All external services use the Services Portal.",
        "Separate sites close once their services moved.",
        ["app_portal", "svc_permit"],
        "verified",
    ),
    (
        "adr_unified",
        "Replace case management with the unified platform",
        "The case system cannot support the target process.",
        "Introduce one platform for cases and permits.",
        "Data moves in two waves; the old system stays readable for a year.",
        ["app_unified", "app_case", "prj_unified"],
        "signed",
    ),
    (
        "adr_retire",
        "Retire the legacy spreadsheet tool",
        "The tool overlaps the indicator platform and has no multi-factor sign-in.",
        "Retire the tool after the indicators moved.",
        "Users are trained before the move.",
        ["Application-2", "Application-1"],
        "in_review",
    ),
    (
        "adr_cloud",
        "Hosting model for the monitoring dashboard",
        "Two hosting options were compared.",
        "To be decided after the hosting assessment.",
        "",
        ["Project-2"],
        "changes_requested",
    ),
    (
        "adr_api",
        "Exchange indicators through interfaces only",
        "Files are still exchanged by email.",
        "Draft: use documented interfaces.",
        "",
        ["Interface-1"],
        "draft",
    ),
]
# (key, standard, card, product, justification, how far it gets)
EXCEPTIONS = [
    (
        "exc_mfa",
        "std_mfa",
        "Application-2",
        None,
        "The tool cannot support it and retires within the year.",
        "approved",
    ),
    (
        "exc_os",
        "std_os",
        "Server-1",
        "TechnologyProduct-2",
        "Replacement is planned with the unified platform.",
        "approved",
    ),
    (
        "exc_db",
        "std_os",
        "Server-2",
        "TechnologyProduct-2",
        "Same operating system on the database server.",
        "requested",
    ),
    ("exc_no", "std_mfa", "Application-3", None, "Requested to shorten the go-live.", "rejected"),
]
# (title, category, probability, impact, residual, due in days, status, cards, linked record)
RISKS = [
    (
        "[UAT] Unified platform is late while the old system loses support",
        "strategic",
        "high",
        "critical",
        ("high", "critical"),
        45,
        "mitigation_planned",
        ["prj_unified", "app_case"],
        ("adr", "adr_unified"),
    ),
    (
        "[UAT] Legacy tool has no multi-factor sign-in",
        "security",
        "high",
        "high",
        ("medium", "high"),
        -10,
        "mitigation_planned",
        ["Application-2"],
        ("exception", "exc_mfa"),
    ),
    (
        "[UAT] Inspection data is entered twice",
        "operational",
        "medium",
        "medium",
        ("low", "medium"),
        60,
        "mitigated",
        ["prc_inspect"],
        None,
    ),
    (
        "[UAT] Operating system support ends during the project",
        "technology",
        "medium",
        "high",
        ("low", "medium"),
        120,
        "in_progress",
        ["Server-1"],
        ("exception", "exc_os"),
    ),
    (
        "[UAT] Permit data shown to the wrong user",
        "compliance",
        "low",
        "high",
        ("low", "low"),
        -40,
        "closed",
        ["app_portal"],
        None,
    ),
]
# (title, type, measurement, planned, projects, how far it gets)
BENEFITS = [
    (
        "[UAT] Lower cost of separate service sites",
        "cost_saving",
        "financial",
        420000,
        {"prj_portal": "direct"},
        "confirmed",
        365000,
    ),
    (
        "[UAT] Avoided renewal of case system licences",
        "cost_avoidance",
        "financial",
        300000,
        {"prj_unified": "direct"},
        "reported",
        90000,
    ),
    (
        "[UAT] Less manual work on renewals",
        "cost_saving",
        "financial",
        180000,
        {"prj_renew": "direct"},
        "planned",
        None,
    ),
    (
        "[UAT] More services completed online",
        "non_financial",
        "kpi",
        None,
        {"prj_portal": "contributing"},
        "planned",
        None,
    ),
    (
        "[UAT] Inspectors trust the shared schedule",
        "non_financial",
        "qualitative",
        None,
        {"prj_inspect": "contributing"},
        "assessed",
        None,
    ),
]
# project: (schedule, cost, scope health, summary, budget, spent). None: no report.
REPORTS = {
    "prj_renew": (
        "onTrack",
        "onTrack",
        "onTrack",
        "Renewal rules tested with invented cases.",
        650000,
        310000,
    ),
    "prj_unified": (
        "offTrack",
        "atRisk",
        "atRisk",
        "Migration rehearsal failed twice; a new date needs a decision.",
        2300000,
        1910000,
    ),
    "prj_inspect": (
        "atRisk",
        "onTrack",
        "onTrack",
        "Device delivery is two weeks late.",
        480000,
        95000,
    ),
    "prj_portal": ("onTrack", "onTrack", "onTrack", "Closed and handed over.", 1400000, 1325000),
}
TASKS = {
    "prj_unified": [
        ("Repeat the migration rehearsal", "blocked", 20),
        ("Agree the new go-live date", "in_progress", 7),
        ("Design the target process", "done", -90),
    ],
    "prj_renew": [
        ("Test the renewal rules", "done", -14),
        ("Pilot with ten permits", "in_progress", 21),
    ],
    "prj_inspect": [("Receive the devices", "in_progress", 14), ("Train two teams", "todo", 40)],
}
# (key, card, file name, text)
EVIDENCE = [
    (
        "ev_portal",
        "app_portal",
        "UAT-portal-acceptance.txt",
        "SYNTHETIC EVIDENCE. Portal acceptance record: all 14 invented cases passed.",
    ),
    (
        "ev_policy",
        "pol_mfa",
        "UAT-secure-sign-in-policy.txt",
        "SYNTHETIC EVIDENCE. Text of an invented policy that requires multi-factor sign-in.",
    ),
    (
        "ev_process",
        "prc_permit",
        "UAT-permit-process-walkthrough.txt",
        "SYNTHETIC EVIDENCE. Minutes of an invented walk-through of the permit process.",
    ),
]
# An approved exception answers one requirement: (requirement, card, exception).
PACK_EXCEPTION = ("AA-01 #8 Authentication Type", "Application-2", "exc_mfa")
# Projects whose cost and benefit count in the programme's return.
ROI_SCOPE = ["prj_portal", "prj_unified"]
# benefit title: the signed decision behind it
BENEFIT_DECISIONS = {
    "[UAT] Lower cost of separate service sites": "adr_portal",
    "[UAT] Avoided renewal of case system licences": "adr_unified",
}
# Source blocks the invented organization says it does not have.
PACK_NOT_APPLICABLE = {
    "TA-05": "Network links are run by an outside provider in this invented organization.",
}
