#!/usr/bin/env python3
"""Load a small fictional organisation into an EMPTY GovOrg test workspace.

    GOVORG_TEST_URL=http://127.0.0.1:8011 GOVORG_TEST_EMAIL=... GOVORG_TEST_PASSWORD=... \\
        python scripts/govorg/sample_data.py

Everything goes through the public API, so every platform rule applies. It
refuses a workspace that is not on this computer, is not a GovOrg workspace, or
already holds a card. The "GovOrg (fictional)", its people, providers and
figures are invented.
"""

from __future__ import annotations

import os
import sys
from urllib.parse import urlparse

import httpx

D = "2026-09-30"  # one assessment date for the whole set

# id, type, name, attributes, parent id
CARDS: list[tuple] = [
    # ── Strategy ──
    (
        "vis",
        "Vision",
        "Vision 2030 of GovOrg",
        {
            "visionStatement": "A leading, sustainable and digitally enabled furniture sector.",
            "visionScope": "The national furniture sector, from workshop to export.",
        },
    ),
    (
        "mis",
        "Mission",
        "Mission of GovOrg",
        {
            "missionStatement": "Regulate, support and grow the furniture sector with proactive services.",
            "missionScope": "Workshops, factories and exporters.",
        },
    ),
    ("pil1", "Pillar", "Service excellence", {"officialCode": "P1"}),
    ("pil2", "Pillar", "Sector sustainability", {"officialCode": "P2"}),
    (
        "obj1",
        "Objective",
        "Improve beneficiary satisfaction",
        {
            "objectiveType": "strategic",
            "officialCode": "SO-01",
            "targetAchievementDate": "2028-12-31",
        },
    ),
    (
        "obj2",
        "Objective",
        "Increase furniture exports",
        {
            "objectiveType": "strategic",
            "officialCode": "SO-02",
            "targetAchievementDate": "2029-12-31",
        },
    ),
    (
        "obj3",
        "Objective",
        "Shorten licence issuance",
        {
            "objectiveType": "operational",
            "officialCode": "OO-01",
            "targetAchievementDate": "2027-06-30",
        },
        "obj1",
    ),
    (
        "ini1",
        "Initiative",
        "Digital services transformation",
        {
            "initiativeType": "strategic",
            "initiativeLifecycle": "inProgress",
            "startDate": "2026-01-01",
            "completionEndDate": "2027-12-31",
            "costBudget": 12000000,
        },
    ),
    (
        "prj1",
        "Project",
        "Licensing platform modernisation",
        {
            "projectStatus": "active",
            "projectCategory": "digitalTransformation",
            "startDate": "2026-03-01",
            "completionEndDate": "2027-03-31",
            "executionType": "hybrid",
            "priority": "high",
            "budget": 4500000,
        },
    ),
    (
        "prj2",
        "Project",
        "Smart quality inspection pilot",
        {
            "projectStatus": "approved",
            "projectCategory": "ai",
            "startDate": "2027-01-15",
            "executionType": "internal",
            "priority": "medium",
            "budget": 1800000,
        },
    ),
    (
        "kpi1",
        "KPI",
        "Beneficiary satisfaction rate",
        {
            "indicatorLevel": "strategic",
            "measurementUnit": "percentage",
            "measurementFrequency": "quarterly",
            "polarity": "ascending",
            "actualValue": 82,
            "lastMeasuredDate": D,
            "baselineValue": 74,
            "baselineDate": "2025-12-31",
            "targetValue": 90,
            "targetValueDate": "2028-12-31",
        },
    ),
    (
        "kpi2",
        "KPI",
        "Average licence issuance time",
        {
            "indicatorLevel": "operational",
            "measurementUnit": "days",
            "measurementFrequency": "monthly",
            "polarity": "descending",
            "actualValue": 9,
            "lastMeasuredDate": D,
            "targetValue": 3,
            "targetValueDate": "2027-06-30",
        },
    ),
    # ── Business ──
    (
        "auth",
        "OrganizationalUnit",
        "GovOrg (fictional)",
        {"unitType": "authority", "geographicLocation": "Riyadh"},
    ),
    ("ou_srv", "OrganizationalUnit", "Services Sector", {"unitType": "sector"}, "auth"),
    ("ou_lic", "OrganizationalUnit", "Licensing Department", {"unitType": "department"}, "ou_srv"),
    (
        "ou_it",
        "OrganizationalUnit",
        "Information Technology Department",
        {"unitType": "department"},
        "auth",
    ),
    ("ou_data", "OrganizationalUnit", "Data Management Office", {"unitType": "department"}, "auth"),
    (
        "ou_sec",
        "OrganizationalUnit",
        "Cybersecurity Department",
        {"unitType": "department"},
        "auth",
    ),
    ("ou_str", "OrganizationalUnit", "Strategy Office", {"unitType": "department"}, "auth"),
    (
        "man1",
        "Mandate",
        "Regulate furniture factories",
        {
            "officialCode": "M-01",
            "mandateKind": "statutory",
            "authorityReference": "Fictional Statute, article 4",
            "effectiveFrom": "2020-01-01",
        },
    ),
    (
        "cap1",
        "BusinessCapability",
        "Licensing management",
        {
            "capabilityType": "operational",
            "strategicImportance": "critical",
            "maturity": "3",
            "maturityAssessmentDate": D,
            "maturityJustification": "Defined and measured, but partly manual.",
        },
    ),
    (
        "cap2",
        "BusinessCapability",
        "Application review",
        {"capabilityType": "operational", "strategicImportance": "high"},
        "cap1",
    ),
    (
        "cap3",
        "BusinessCapability",
        "Quality inspection",
        {"capabilityType": "operational", "strategicImportance": "high"},
    ),
    (
        "cap4",
        "BusinessCapability",
        "Data management",
        {"capabilityType": "supporting", "strategicImportance": "high"},
    ),
    (
        "pg1",
        "ProcessesGroup",
        "Licensing processes",
        {"officialCode": "PG-01", "groupType": "core"},
    ),
    (
        "pro1",
        "BusinessProcess",
        "Issue a factory licence",
        {
            "officialCode": "PR-01",
            "processType": "core",
            "automationLevel": "3",
            "durationDays": 5,
            "durationCalendar": "businessDays",
            "beneficiaryType": ["businessSector"],
            "triggerEvent": "A factory submits an application.",
        },
    ),
    (
        "pro2",
        "BusinessProcess",
        "Inspect product quality",
        {
            "officialCode": "PR-02",
            "processType": "core",
            "automationLevel": "1",
            "beneficiaryType": ["businessSector", "individuals"],
        },
    ),
    (
        "act1",
        "Activity",
        "Check submitted documents",
        {"officialCode": "AC-01", "automationLevel": "3"},
    ),
    ("act2", "Activity", "Approve the licence", {"officialCode": "AC-02", "automationLevel": "2"}),
    (
        "srv1",
        "GovService",
        "Furniture factory licence",
        {
            "officialCode": "SV-01",
            "serviceType": "core",
            "serviceStatus": "active",
            "serviceAudience": "external",
            "serviceMaturity": "transactional",
            "automationLevel": "3",
            "beneficiaryType": ["businessSector"],
            "deliveryChannel": ["webBrowser", "mobileApplication"],
            "slaDays": 5,
            "slaCalendar": "businessDays",
            "serviceFees": 2000,
        },
    ),
    (
        "srv2",
        "GovService",
        "Export quality certificate",
        {
            "officialCode": "SV-02",
            "serviceType": "core",
            "serviceStatus": "active",
            "serviceAudience": "external",
            "serviceMaturity": "interactive",
            "automationLevel": "1",
            "beneficiaryType": ["businessSector"],
            "deliveryChannel": ["webBrowser", "serviceCenter"],
        },
    ),
    (
        "srv3",
        "GovService",
        "Report a quality concern",
        {
            "officialCode": "SV-03",
            "serviceType": "supporting",
            "serviceStatus": "active",
            "serviceAudience": "both",
            "serviceMaturity": "notAssessed",
            "automationLevel": "notAssessed",
            "beneficiaryType": ["individuals"],
            "deliveryChannel": ["webBrowser", "mobileApplication"],
        },
    ),
    (
        "pol1",
        "Policy",
        "Personal data protection policy",
        {
            "officialCode": "PO-01",
            "policyType": "internal",
            "policyStatus": "active",
            "policyActivationDate": "2025-01-01",
            "policyLink": "https://example.com/policies/privacy",
        },
    ),
    (
        "sp1",
        "ServiceProvider",
        "Example Digital (fictional)",
        {"fieldOfActivity": ["technology"], "geographicLocation": "Riyadh"},
    ),
    (
        "sp2",
        "ServiceProvider",
        "Oasis Secure Services (fictional)",
        {"fieldOfActivity": ["security"], "geographicLocation": "Jeddah"},
    ),
    (
        "prd1",
        "Product",
        "Factory licence document",
        {"officialCode": "PD-01", "productType": "document"},
    ),
    ("pos1", "Position", "Director of Licensing", {"grade": "12"}),
    ("rol1", "Role", "Licence reviewer", {"roleType": "core"}),
    (
        "tpl1",
        "ModelTemplate",
        "Licence application form",
        {
            "officialCode": "TM-01",
            "templateType": "serviceRequestForm",
            "documentVersion": "2.0",
            "templateLink": "https://example.com/forms/licence",
        },
    ),
    # ── Beneficiary experience ──
    ("ben1", "Beneficiary", "Furniture factories", {"beneficiaryType": "businessSector"}),
    ("ben2", "Beneficiary", "Consumers", {"beneficiaryType": "individuals"}),
    (
        "per1",
        "Persona",
        "Factory owner",
        {"personaObjectives": "Obtain a licence quickly without visiting an office."},
    ),
    (
        "jou1",
        "BeneficiaryJourney",
        "Obtain a factory licence",
        {"journeyObjective": "Go from idea to licensed factory."},
    ),
    ("pha1", "Phase", "Prepare", {"sequence": 1}),
    ("pha2", "Phase", "Apply", {"sequence": 2}),
    (
        "stp1",
        "Step",
        "Read the requirements",
        {"sequence": 1, "priority": "medium", "communicationChannel": ["web"]},
    ),
    (
        "stp2",
        "Step",
        "Submit the application",
        {
            "sequence": 1,
            "priority": "high",
            "communicationChannel": ["web", "mobile"],
            "associatedGaps": "The same document is requested twice.",
            "improvementOpportunities": "Reuse documents already on file.",
        },
    ),
    # ── Application ──
    (
        "app1",
        "Application",
        "Licensing Platform",
        {
            "officialCode": "AP-01",
            "appLayer": "coreBusiness",
            "developmentType": "customDeveloped",
            "criticality": "critical",
            "deploymentModel": "hybrid",
            "mfa": "required",
            "authenticationMethod": ["nafath", "sso"],
            "accessMethod": ["webBrowser", "mobileApplication"],
            "targetAudience": "both",
            "ownershipScope": "internal",
            "architecturePattern": ["microservices"],
            "businessFit": "4",
            "technicalFit": "3",
            "timeDecision": "invest",
            "cloudReadiness": "ready",
            "cloudMigrationStrategy": "replatform",
            "assessmentDate": D,
            "assessmentJustification": "Strong business fit; the document module needs renewal.",
            "annualOperatingCost": 850000,
            "costBasis": "actual",
        },
        None,
        "2023-04-01",
    ),
    (
        "app2",
        "Application",
        "Legacy Permit System",
        {
            "officialCode": "AP-02",
            "appLayer": "coreBusiness",
            "developmentType": "customDeveloped",
            "criticality": "medium",
            "deploymentModel": "onPremises",
            "mfa": "notSupported",
            "targetAudience": "internal",
            "architecturePattern": ["monolithic"],
            "businessFit": "2",
            "technicalFit": "1",
            "timeDecision": "eliminate",
            "assessmentDate": D,
            "assessmentJustification": "Replaced by the Licensing Platform.",
            "annualOperatingCost": 300000,
            "costBasis": "estimated",
        },
        None,
        "2012-01-01",
    ),
    (
        "app3",
        "Application",
        "Quality Lab System",
        {
            "officialCode": "AP-03",
            "appLayer": "coreBusiness",
            "developmentType": "cots",
            "criticality": "high",
            "deploymentModel": "onPremises",
            "mfa": "optional",
            "targetAudience": "internal",
        },
        None,
        "2021-06-01",
    ),
    (
        "app4",
        "Application",
        "Integration Hub",
        {
            "officialCode": "AP-04",
            "appLayer": "integration",
            "developmentType": "openSource",
            "softwareLicensingModel": "openSource",
            "licenseIdentifierExpression": "Apache-2.0",
            "licenseReference": "Licence file of the deployed release",
            "criticality": "high",
            "deploymentModel": "onPremises",
            "targetAudience": "internal",
        },
        None,
        "2022-02-01",
    ),
    # One national platform with two access methods; one service uses it.
    (
        "app5",
        "Application",
        "National Business Portal (fictional)",
        {
            "officialCode": "AP-05",
            "appLayer": "access",
            "criticality": "high",
            "channelScope": ["national"],
            "accessMethod": ["webBrowser", "mobileApplication"],
            "targetAudience": "external",
        },
        None,
        "2024-01-01",
    ),
    ("mod1", "ApplicationModule", "Application intake", {"officialCode": "AP-01-M1"}),
    ("mod2", "ApplicationModule", "Document management", {"officialCode": "AP-01-M2"}),
    ("fun1", "ApplicationFunction", "Validate the application", {"officialCode": "AP-01-M1-F1"}),
    (
        "int1",
        "Interface",
        "Commercial register lookup",
        {
            "officialCode": "IN-01",
            "connectionScope": ["externalNational"],
            "connectionPattern": "mediated",
            "integrationType": ["rest"],
            "dataFormat": ["json"],
            "exchangeMode": "synchronous",
            "frequency": "realTime",
            "authentication": ["oauth2"],
        },
    ),
    (
        "int2",
        "Interface",
        "Lab results exchange",
        {
            "officialCode": "IN-02",
            "connectionScope": ["internal"],
            "connectionPattern": "mediated",
            "integrationType": ["messageQueue"],
            "dataFormat": ["json"],
            "exchangeMode": "asynchronous",
            "frequency": "eventTriggered",
        },
    ),
    # ── Data ──
    ("dom1", "DataDomain", "Licensing data", {"officialCode": "DD-01"}),
    ("dom2", "DataDomain", "Quality data", {"officialCode": "DD-02"}),
    (
        "ent1",
        "DataObject",
        "Factory licence",
        {
            "officialCode": "DE-01",
            "informationClassification": "restricted",
            "structureClassification": "structured",
            "storageClassification": "withinSaudiArabia",
        },
    ),
    (
        "ent2",
        "DataObject",
        "Applicant",
        {
            "officialCode": "DE-02",
            "informationClassification": "confidential",
            "structureClassification": "structured",
            "storageClassification": "withinSaudiArabia",
        },
    ),
    (
        "ent3",
        "DataObject",
        "Lab result",
        {
            "officialCode": "DE-03",
            "informationClassification": "restricted",
            "structureClassification": "semiStructured",
            "storageClassification": "withinSaudiArabia",
        },
    ),
    (
        "att1",
        "DataAttribute",
        "Licence number",
        {"attributeType": "text", "informationClassification": "public"},
    ),
    (
        "att2",
        "DataAttribute",
        "Applicant national ID",
        {
            "attributeType": "text",
            "informationClassification": "confidential",
            "qualityRules": "Ten digits.",
        },
    ),
    (
        "vau1",
        "DataVault",
        "Licensing database",
        {"officialCode": "DV-01", "vaultType": "electronicDatabase"},
    ),
    ("dmo1", "DataModel", "Licensing data model", {"officialCode": "DM-01", "lastReviewedDate": D}),
    # ── Technology ──
    (
        "dc1",
        "Datacenter",
        "Riyadh primary data center",
        {
            "dataCenterRole": ["primary"],
            "country": "saudiArabia",
            "tier": "tierIII",
            "hostingType": "onPremises",
            "environment": ["production"],
            "typeOfOperation": "internal",
        },
    ),
    (
        "dc2",
        "Datacenter",
        "Jeddah recovery data center",
        {
            "dataCenterRole": ["dr"],
            "country": "saudiArabia",
            "tier": "tierII",
            "hostingType": "colocation",
            "environment": ["dr"],
            "typeOfOperation": "outsourced",
        },
    ),
    (
        "cl1",
        "CloudEnvironment",
        "GovOrg private cloud",
        {
            "cloudDeploymentModel": "private",
            "cloudServiceModel": ["iaas", "paas"],
            "country": "saudiArabia",
            "cloudRegion": "riyadh",
            "environment": ["production"],
            "criticality": "critical",
        },
    ),
    (
        "ho1",
        "PhysicalHost",
        "HOST-01",
        {
            "hostTechnology": "rack",
            "hypervisorType": "kvm",
            "physicalCPUCores": 64,
            "physicalRam": 512,
            "supportEndDate": "2029-12-31",
            "supportContractStatus": "active",
        },
    ),
    (
        "sv1",
        "Server",
        "srv-lic-app-01",
        {
            "serverRole": ["application", "containerHost"],
            "serverType": "virtual",
            "operatingSystemType": "linux",
            "environment": ["production"],
            "cpuCount": 16,
            "ramGB": 64,
            "backup": "yes",
            "disasterRecovery": "yes",
        },
    ),
    (
        "sv2",
        "Server",
        "srv-lic-db-01",
        {
            "serverRole": ["database"],
            "serverType": "virtual",
            "operatingSystemType": "linux",
            "environment": ["production"],
            "cpuCount": 16,
            "ramGB": 128,
            "backup": "yes",
            "disasterRecovery": "yes",
        },
    ),
    (
        "sv3",
        "Server",
        "srv-permit-01",
        {
            "serverRole": ["application", "database"],
            "serverType": "physical",
            "operatingSystemType": "windows",
            "operatingSystemVersion": "2012 R2",
            "environment": ["production"],
            "backup": "partially",
            "disasterRecovery": "no",
        },
    ),
    (
        "nd1",
        "NetworkDevice",
        "Core switch 1",
        {"deviceType": "switch", "networkFunction": ["core"], "networkSegment": ["dataCenter"]},
    ),
    (
        "nl1",
        "NetworkCircuit",
        "Riyadh to Jeddah link",
        {
            "linkTechnology": "fiber",
            "networkServiceType": "mpls",
            "bandwidthMbps": 1000,
            "linkRole": "primary",
            "linkScope": "internal",
            "subscriptionFees": 240000,
            "costBasis": "actual",
        },
    ),
    (
        "st1",
        "Storage",
        "SAN array 1",
        {
            "storageType": ["san"],
            "usableCapacityGB": 100000,
            "allocatedCapacityGB": 62000,
            "capacityAssessmentDate": D,
        },
    ),
    (
        "ce1",
        "ContainerizationEngine",
        "Production container platform",
        {"containerEngineType": "orchestration", "version": "1.31", "environment": ["production"]},
    ),
    (
        "im1",
        "InfrastructureManagementTool",
        "Infrastructure monitoring",
        {
            "managementFunction": ["infrastructureMonitoring", "networkMonitoring"],
            "deploymentModel": "onPremises",
        },
    ),
    (
        "lc1",
        "License",
        "Lab system licence",
        {
            "obtainedDate": "2026-01-01",
            "expiryDate": "2026-12-31",
            "quantity": 40,
            "licenseType": "annual",
            "licensingMetric": "namedUser",
            "annualOperatingCost": 120000,
            "costBasis": "actual",
        },
    ),
    (
        "is1",
        "InfrastructureService",
        "Message queue service",
        {
            "serviceFunction": ["messageQueue"],
            "deploymentModel": "onPremises",
            "criticality": "high",
            "environment": ["production"],
        },
    ),
    (
        "pd1",
        "PeripheralDevice",
        "Field inspection tablets",
        {"peripheralFunction": ["tablet"], "typeOfOperation": "internal"},
    ),
    (
        "tp1",
        "TechnologyProduct",
        "PostgreSQL 18",
        {
            "productCategory": "dbms",
            "productVersionModel": "18",
            "manufacturerPublisher": "ossPublisher",
            "softwareLicensingModel": "openSource",
            "licenseIdentifierExpression": "PostgreSQL",
            "supportEndDate": "2030-11-14",
        },
    ),
    (
        "tp2",
        "TechnologyProduct",
        "PostgreSQL 13",
        {
            "productCategory": "dbms",
            "productVersionModel": "13",
            "manufacturerPublisher": "ossPublisher",
            "softwareLicensingModel": "openSource",
            "supportEndDate": "2025-11-13",
        },
    ),
    (
        "tp3",
        "TechnologyProduct",
        "Lab Suite 7 (fictional)",
        {
            "productCategory": "other",
            "productVersionModel": "7",
            "manufacturerPublisher": "other",
            "softwareLicensingModel": "proprietary",
        },
    ),
    # Two editions; which one is deployed is not recorded, so its licence stays unverified.
    (
        "tp4",
        "TechnologyProduct",
        "Sample Search Engine 4 (fictional)",
        {
            "productCategory": "other",
            "productVersionModel": "4",
            "manufacturerPublisher": "other",
            "softwareLicensingModel": "dualLicensed",
            "licenseIdentifierExpression": "AGPL-3.0 or commercial",
        },
    ),
    (
        "cu1",
        "InfrastructureCluster",
        "Virtualisation cluster A",
        {
            "clusterType": "virtualization",
            "environment": ["production"],
            "deploymentModel": "onPremises",
            "criticality": "critical",
        },
    ),
    # ── Security ──
    (
        "sh1",
        "SecurityHardware",
        "Perimeter firewall",
        {
            "securityFunction": ["internetWANDCFirewall", "ips"],
            "networkSegment": ["internet", "dmz"],
            "criticality": "critical",
        },
    ),
    (
        "ss1",
        "SecuritySoftware",
        "Security event monitoring",
        {
            "securityFunction": ["siem"],
            "deploymentModel": "onPremises",
            "environment": ["production"],
            "criticality": "critical",
        },
    ),
    (
        "se1",
        "SecurityService",
        "Managed security operations",
        {
            "securityServiceFunction": ["socAsAService"],
            "contractStatus": "active",
            "startDate": "2026-01-01",
            "completionEndDate": "2027-12-31",
            "typeOfOperation": "outsourced",
            "annualOperatingCost": 600000,
            "costBasis": "actual",
        },
    ),
    # ── AI ──
    (
        "uc1",
        "AIUseCase",
        "Detect defects in product images",
        {
            "businessProblem": "Manual inspection is slow and inconsistent.",
            "aiCapability": ["computerVision"],
            "aiUseCaseLifecycle": "pilot",
            "humanOversight": "humanApprovalRequired",
            "expectedBusinessValue": "high",
            "priority": "high",
        },
    ),
    (
        "uc2",
        "AIUseCase",
        "Answer licensing questions",
        {
            "businessProblem": "The call centre repeats the same answers.",
            "aiCapability": ["conversationalAI", "generativeAI"],
            "aiUseCaseLifecycle": "approved",
            "humanOversight": "humanSupervision",
            "expectedBusinessValue": "medium",
            "priority": "medium",
        },
    ),
    (
        "am1",
        "AIModel",
        "Product defect vision model",
        {
            "aiModelType": "vision",
            "aiDeployment": "privateCloud",
            "criticality": "medium",
            "inputModalities": ["image"],
            "outputModalities": ["structuredData"],
            "acquisitionType": "fineTuned",
        },
    ),
    (
        "am2",
        "AIModel",
        "Arabic language model",
        {
            "aiModelType": "llm",
            "aiDeployment": "privateCloud",
            "criticality": "medium",
            "inputModalities": ["text"],
            "outputModalities": ["text"],
            "acquisitionType": "pretrained",
        },
    ),
    (
        "ag1",
        "AIAgent",
        "Licensing assistant",
        {
            "agentPurpose": "Answers questions and prepares draft applications.",
            "agentType": "conversational",
            "autonomyLevel": "approvalBased",
            "humanOversight": "humanApprovalRequired",
            "interactionMode": ["chatText"],
            "permittedActionScope": ["readData", "generateContent"],
        },
    ),
    # An agent that may change records with no boundary and no oversight: it cannot be approved unconditionally.
    (
        "uc3",
        "AIUseCase",
        "Correct licence records",
        {
            "businessProblem": "Old licence records hold errors.",
            "aiCapability": ["generativeAI"],
            "aiUseCaseLifecycle": "underAssessment",
            "humanOversight": "notAssessed",
            "expectedBusinessValue": "medium",
            "priority": "low",
        },
    ),
    (
        "ag2",
        "AIAgent",
        "Record correction agent",
        {
            "agentPurpose": "Finds and corrects errors in licence records.",
            "agentType": "taskExecution",
            "humanOversight": "notAssessed",
            "permittedActionScope": ["readData", "modifyRecords", "deleteRecords"],
        },
    ),
    (
        "kb1",
        "AIKnowledgeBase",
        "Licensing knowledge base",
        {
            "knowledgeScope": "Policies, requirements and common questions.",
            "knowledgeSourceType": ["documents", "policies"],
            "retrievalApproach": ["hybrid"],
            "informationClassification": "public",
            "refreshApproach": "scheduled",
        },
    ),
]

# Left as drafts on purpose, so approval has something to list.
GAPS: list[tuple] = [
    (
        "gap1",
        "Application",
        "Field Inspection App (incomplete)",
        {"appLayer": "access", "businessFit": "3"},
    ),
    (
        "gap2",
        "BusinessCapability",
        "Export promotion (incomplete)",
        {"capabilityType": "strategic", "maturity": "2"},
    ),
    ("gap3", "Server", "srv-test-01 (incomplete)", {"capitalCost": 40000}),
]

# source id, FC06 relationship, target ids
LINKS = """
vis 8 mis; mis 12 obj1 obj2; pil1 13 obj1 obj3; pil2 13 obj2; pil1 14 ini1; pil1 15 vis; pil2 15 vis; obj3 18 obj1
obj1 19 ini1; obj1 30 kpi1; obj3 30 kpi2; ini1 24 prj1 prj2; prj1 23 obj3; prj2 23 obj2; ini1 27 cap1 cap3; ini1 358 uc1 uc2
pos1 805 prj1; sp1 26 prj1; ou_it 25 prj1 prj2; prj2 29 prj1; prj1 681 app1; prj1 682 mod2; prj1 691 srv1; prj2 685 uc1; prj2 690 pro2; prj1 721 cl1
ou_lic 41 pos1; ou_lic 43 man1; ou_lic 50 cap1 cap2; ou_lic 54 srv1 srv2; ou_it 55 sp1; ou_sec 55 sp2; ou_lic 42 ou_it
man1 58 pro1; man1 57 cap1; man1 728 srv1; cap1 21 obj3; cap3 21 obj2; cap1 60 pro1; cap3 60 pro2; cap1 62 srv1; cap3 62 srv2; cap1 64 ent1
pg1 72 pro1; pro1 78 act1 act2; srv1 65 pro1; srv2 65 pro2; srv1 67 ben1; srv2 67 ben1; srv3 67 ben2; srv1 68 tpl1; srv1 70 prd1; srv1 174 app1; srv1 35 kpi1 kpi2; srv1 125 ent2; srv1 127 ent1
pos1 74 rol1; rol1 75 pro1; rol1 76 act1; pol1 85 ent2; pol1 90 app1; pol1 416 kb1; prd1 92 ben1; pro1 81 ent2; pro1 126 ent1; pro2 126 ent3; pro1 723 pro2
per1 100 ben1; per1 101 jou1; per1 726 srv1; jou1 102 pha1 pha2; jou1 104 srv1; pha1 103 stp1; pha2 103 stp2; stp2 105 app1
app1 22 obj1; app1 118 dmo1; app1 119 ent2; app1 128 ent1; app3 128 ent3; app1 130 vau1; app1 140 mod1 mod2; app4 143 int1 int2; app1 167 int1 int2; app1 152 cap1 cap2; app3 152 cap3; app2 152 cap1
app1 146 pro1; app3 729 pro2; app1 147 srv1; app1 173 app2; app1 171 app4; app1 190 sv1; app2 190 sv3; app1 213 ce1; app1 219 is1; app2 233 tp2; app3 233 tp3; app3 247 lc1; app1 283 cl1; app1 376 ag1
sp1 163 app1; ou_it 164 app1 app2 app3; ou_lic 161 app1 app2; mod1 142 fun1; fun1 157 ent2; fun1 151 act1; int1 166 fun1; int1 169 ent2; int2 169 ent3; int1 170 app4; int2 803 is1; int1 175 nl1
dom1 138 ent1 ent2; dom2 138 ent3; ent1 106 att1; ent2 106 att2; ent1 107 vau1; ent2 107 vau1; ent1 133 app1; ent3 133 app3; vau1 108 st1; vau1 109 sv2; ou_data 112 ent1 ent2; ou_lic 806 att1
dc1 176 ho1; dc1 177 sv3; dc1 178 nd1; dc1 179 st1; dc1 287 sh1; dc1 801 cl1; dc2 182 nl1; ho1 186 sv1 sv2; cu1 187 ho1; cu1 188 sv1 sv2; cl1 274 cu1; cl1 272 sv1 sv2; cl1 275 ce1; ho1 235 tp1
nd1 193 nl1; ho1 203 st1; ce1 210 sv1; is1 214 sv1; im1 221 sv1 sv2 sv3; im1 222 nd1; sv2 234 tp1; sv3 234 tp2; tp1 246 tp2; lc1 260 tp3; pd1 267 pro2; pd1 269 app3; sp1 264 lc1; sp1 279 cl1; sp1 808 tp3; ou_it 282 cl1
sh1 297 sv1; sh1 306 app1; ss1 320 app1 app3; ss1 339 sv1; se1 334 app1; se1 343 ss1; se1 342 sh1; sp2 295 se1
uc1 349 cap3; uc1 350 pro2; uc1 348 obj2; uc1 355 am1; uc1 356 ent3; uc2 351 srv1; uc2 352 ben1; uc2 354 ag1; uc2 804 ou_lic; am1 363 ent3; am1 372 cl1; am2 372 cl1; ag1 377 am2; ag1 378 kb1; ag1 384 srv1; kb1 394 pol1
app2 729 pro1; app4 233 tp4; srv3 174 app5; app5 283 cl1; uc3 350 pro1; uc3 354 ag2; ag2 377 am2; ag2 386 ent2
"""

BUSINESS, IT, SEC, DATA, STRATEGY = "ou_lic", "ou_it", "ou_sec", "ou_data", "ou_str"
OWNER_BY_CATEGORY = {
    "Strategy": STRATEGY,
    "Business": BUSINESS,
    "Beneficiary Experience": BUSINESS,
    "Application": IT,
    "Data": DATA,
    "Technology": IT,
    "Security": SEC,
    "AI": DATA,
}


# What a project's Changes link states: planned, not delivered.
PLANNED_CHANGE = {
    "changeAction": "enhancesModifies",
    "architectureState": "target",
    "deliveryStatus": "proposed",
}


def main() -> int:
    base = os.environ["GOVORG_TEST_URL"].rstrip("/")
    if urlparse(base).hostname not in ("127.0.0.1", "localhost"):
        print("Refused: this loads test data and runs only against this computer.")
        return 2
    with httpx.Client(base_url=f"{base}/api/v1", timeout=60) as c:

        def call(method: str, path: str, body: object = None) -> httpx.Response:
            return c.request(method, path, json=body)

        call(
            "POST",
            "/auth/login",
            {
                "email": os.environ["GOVORG_TEST_EMAIL"],
                "password": os.environ["GOVORG_TEST_PASSWORD"],
            },
        ).raise_for_status()
        if call("GET", "/metamodel/release").json().get("profile") != "govorg":
            print("Refused: this is not a GovOrg workspace.")
            return 2
        if call("GET", "/cards?page_size=1").json()["total"]:
            print("Refused: the workspace already holds cards.")
            return 2
        types = {t["key"]: t for t in call("GET", "/metamodel/types").json()}
        relations = call("GET", "/metamodel/relation-types").json()
        by_ref = {r["source_ref"]: r for r in relations if r.get("source_ref")}
        ids: dict[str, str] = {}
        kinds: dict[str, str] = {}
        failed: list[str] = []

        incomplete = {g[0] for g in GAPS}
        for row in [*CARDS, *GAPS]:
            key, kind, name, attributes = row[:4]
            label = types[kind]["label"]
            body = {
                "type": kind,
                "name": name,
                "attributes": attributes,
                "strict_attributes": True,
            }
            if key not in incomplete:
                body["description"] = f"{name}: sample {label} of the fictional Authority."
                required = types[kind]["section_config"].get("__required") or {}
                if "lifecycle" in required:
                    body["lifecycle"] = {"active": "2025-01-01"}
            if len(row) > 4 and row[4]:
                body["parent_id"] = ids[row[4]]
            if len(row) > 5:
                body["lifecycle"] = {"active": row[5]}
            answer = call("POST", "/cards", body)
            if answer.status_code != 201:
                failed.append(f"card {name}: {answer.status_code} {answer.text[:200]}")
                continue
            ids[key], kinds[key] = answer.json()["id"], kind

        links = [
            (parts[0], f"REL-{int(parts[1]):03d}", target)
            for chunk in LINKS.replace("\n", ";").split(";")
            if (parts := chunk.split())
            for target in parts[2:]
        ]
        # Every block with a mandatory owner gets the owner of its domain.
        owners = {
            r["target_type_key"]: ref
            for ref, r in by_ref.items()
            if r["source_type_key"] == "OrganizationalUnit" and r["label"] == "Owns"
        }
        owners["Application"] = "REL-159"
        for key, kind in kinds.items():
            if kind in owners and not key.startswith("gap") and kind != "DataAttribute":
                links.append((OWNER_BY_CATEGORY[types[kind]["category"]], owners[kind], key))
        links += [
            ("ou_it", "REL-160", k) for k, t in kinds.items() if t == "Application" and k[0] == "a"
        ]

        for source, ref, target in links:
            body = {"type": by_ref[ref]["key"], "source_id": ids[source], "target_id": ids[target]}
            if any(f["key"] == "changeAction" for f in by_ref[ref].get("attributes_schema") or []):
                body["attributes"] = PLANNED_CHANGE
            answer = call("POST", "/relations", body)
            if answer.status_code != 201:
                failed.append(f"{source} {ref} {target}: {answer.status_code} {answer.text[:200]}")

        approved = 0
        for key, *_ in CARDS:
            answer = call("POST", f"/cards/{ids[key]}/approval-status?action=approve")
            if answer.status_code == 200:
                approved += 1
            else:
                failed.append(f"approve {key}: {answer.status_code} {answer.text[:300]}")
        used = set(kinds.values())
        unused = sorted(k for k, t in types.items() if t.get("source_profile") and k not in used)
        print(f"{len(ids)} cards of {len(used)} types, {len(links)} links, {approved} approved")
        print("types without a card:", unused or "none")
        for line in failed:
            print("FAILED", line)
        return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
