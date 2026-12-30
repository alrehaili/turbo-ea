"""The approved GovOrg decisions, as data the build applies to the FC06 baseline.

Every departure from FC06 is written here and nowhere else, so the amended
specification, the mapping files, the decision register and the definitions the
backend loads cannot disagree. ``build.py`` applies them.
"""

from __future__ import annotations

# Storage keys of the blocks FC06 marks NEW. The other 47 keep their key.
NEW_KEYS = {
    "DA-04": "DataModel",
    "TA-12": "TechnologyProduct",
    "TA-13": "InfrastructureCluster",
    "TA-14": "CloudEnvironment",
    "AI-01": "AIUseCase",
    "AI-02": "AIModel",
    "AI-03": "AIAgent",
    "AI-04": "AIKnowledgeBase",
}

CATEGORIES = {
    "Strategic Alignment": "Strategy",
    "Business Architecture": "Business",
    "Beneficiary Experience": "Beneficiary Experience",
    "Application Architecture": "Application",
    "Data Architecture": "Data",
    "Technology Architecture": "Technology",
    "Security Architecture": "Security",
    "AI Architecture": "AI",
}

# Icon, colour and ArchiMate element per block.
STYLE = {
    "ST-01": ("visibility", "#c7527d", "goal"),
    "ST-02": ("assignment", "#c7527d", "goal"),
    "ST-03": ("flag", "#c7527d", "goal"),
    "ST-04": ("architecture", "#c2185b", "goal"),
    "ST-05": ("rocket_launch", "#33cc58", "work-package"),
    "ST-06": ("assignment_turned_in", "#33cc58", "work-package"),
    "ST-07": ("speed", "#c2185b", None),
    "BA-01": ("account_tree", "#2889ff", "business-actor"),
    "BA-02": ("description", "#7b1fa2", "driver"),
    "BA-03": ("account_tree", "#003399", "capability"),
    "BA-04": ("route", "#028f00", "business-process"),
    "BA-05": ("handshake", "#00897b", "business-service"),
    "BA-06": ("gavel", "#7986cb", "principle"),
    "BA-07": ("handshake", "#ffa31f", "business-actor"),
    "BA-08": ("account_tree", "#028f00", "business-function"),
    "BA-09": ("checklist", "#028f00", "business-process"),
    "BA-10": ("inventory_2", "#fe6690", "product"),
    "BA-11": ("badge", "#29b6f6", "business-role"),
    "BA-12": ("badge", "#2889ff", "business-role"),
    "BA-13": ("description", "#5c6bc0", "business-object"),
    "BE-01": ("group", "#d81b60", "business-actor"),
    "BE-02": ("map", "#f06292", "value-stream"),
    "BE-03": ("person", "#9c27b0", "business-role"),
    "BE-04": ("linear_scale", "#fe6690", "value-stream"),
    "BE-05": ("footprint", "#fe6690", "business-process"),
    "DA-01": ("database", "#774fcc", "data-object"),
    "DA-02": ("storage", "#689f38", "artifact"),
    "DA-03": ("tune", "#7986cb", "data-object"),
    "DA-04": ("schema", "#5e35b1", "data-object"),
    "DA-05": ("hub", "#5e35b1", "grouping"),
    "AA-01": ("apps", "#0f7eb5", "application-component"),
    "AA-02": ("widgets", "#0f7eb5", "application-component"),
    "AA-03": ("function", "#0f7eb5", "application-function"),
    "AA-04": ("sync_alt", "#02afa4", "application-interface"),
    "TA-01": ("cloud", "#d29270", "facility"),
    "TA-02": ("memory", "#d29270", "device"),
    "TA-03": ("dns", "#d29270", "node"),
    "TA-04": ("router", "#d29270", "device"),
    "TA-05": ("hub", "#1565c0", "communication-network"),
    "TA-06": ("storage", "#d29270", "device"),
    "TA-07": ("deployed_code", "#d29270", "system-software"),
    "TA-08": ("monitoring", "#d29270", "system-software"),
    "TA-09": ("receipt_long", "#d29270", "business-object"),
    "TA-10": ("lan", "#d29270", "technology-service"),
    "TA-11": ("print", "#d29270", "device"),
    "TA-12": ("category", "#d29270", "system-software"),
    "TA-13": ("dns", "#1565c0", "node"),
    "TA-14": ("cloud", "#1565c0", "node"),
    "SA-01": ("security", "#c62828", "device"),
    "SA-02": ("shield", "#c62828", "system-software"),
    "SA-03": ("security", "#a6566d", "technology-service"),
    "AI-01": ("lightbulb", "#6a1b9a", None),
    "AI-02": ("neurology", "#6a1b9a", "application-component"),
    "AI-03": ("smart_toy", "#6a1b9a", "application-component"),
    "AI-04": ("menu_book", "#6a1b9a", "data-object"),
}

# Attribute amendments: ID -> (new disposition, decision, storage or None, note).
# Storage None keeps a stored field under the usual key.
NATIVE, PROJECTION, FIELD_CORE, FIELD_OD = (
    "native_shared_field",
    "canonical_relationship_projection",
    "core_field",
    "on_demand_field",
)
_LIFECYCLE = "cards.lifecycle"
ATTRIBUTES: dict[str, tuple[str, str, str | None, str]] = {
    # GD-01: only states that mean the same as a native phase move to it.
    "AA-01-A011": (
        NATIVE,
        "GD-01",
        _LIFECYCLE,
        "Planned, Under Development, Active, Phasing Out and Retired are the native phases. Cancelled is kept in Exceptional Status.",
    ),
    "ST-07-A018": (
        NATIVE,
        "GD-01",
        _LIFECYCLE,
        "Draft, Active and Retired are the native phases Plan, Active and End of Life.",
    ),
    "BA-07-A005": (
        NATIVE,
        "GD-01",
        _LIFECYCLE,
        "Active and Inactive describe whether the organization works with the provider, which is the card's lifecycle. The state of each agreement is on the contract relationship (GD-10).",
    ),
    # GD-02: only the actual go-live and retirement dates equal a native date.
    "AA-01-A009": (
        NATIVE,
        "GD-02",
        _LIFECYCLE + ".active",
        "The actual go-live date is the native Active date.",
    ),
    "AA-01-A024": (
        NATIVE,
        "GD-02",
        _LIFECYCLE + ".endOfLife",
        "The actual retirement date is the native End of Life date.",
    ),
    # GD-08: partly derived fields are stored; a suggestion is shown beside them later.
    "BA-05-A022": (
        FIELD_OD,
        "GD-08",
        None,
        "Explicit choice. A suggestion from related applications is added in WP3.",
    ),
    "AA-01-A025": (FIELD_CORE, "GD-08", None, "Explicit choice. No rule can derive the scope."),
    "AA-04-A008": (
        FIELD_CORE,
        "GD-08",
        None,
        "Explicit choice, several values allowed. A suggestion is added in WP3.",
    ),
    # Mandate: one citation, not two.
    "BA-02-A004": (
        PROJECTION,
        "GD-26",
        "cards.attributes.authorityReference (BA-02-A006)",
        "Same citation as Authority Reference; stored once there.",
    ),
    # GD-25: one platform currency.
    "ST-06-A014": (
        NATIVE,
        "GD-25",
        "platform currency setting (SAR)",
        "One platform currency, so totals can be added.",
    ),
    # GD-26: endpoints that FC06 named without a relationship.
    "ST-06-A005": (PROJECTION, "GD-26", "projection of REL-805", "Position Sponsors Project."),
    "DA-03-A006": (
        PROJECTION,
        "GD-26",
        "projection of REL-806",
        "Organizational Unit Owns Data Attribute; empty means the entity's owner.",
    ),
}

# GD-11: facts of a product, read from Technology Product by the asset blocks
# that have a "Based On" relationship to it.
PRODUCT_FACTS = {
    "Manufacturer / Publisher": "TA-12-A004",
    "Model": "TA-12-A006",
    "Software Licensing Model": "TA-12-A011",
    "License Identifier / Expression": "TA-12-A012",
    "Source Repository URL": "TA-12-A013",
    "License Reference": "TA-12-A014",
}
PRODUCT_FACT_BLOCKS = {
    "TA-02": "REL-235",
    "TA-04": "REL-236",
    "TA-06": "REL-237",
    "TA-07": "REL-238",
    "TA-10": "REL-239",
    "TA-08": "REL-240",
    "TA-11": "REL-241",
    "SA-01": "REL-243",
    "SA-02": "REL-244",
}
# A licence covers a product (REL-260): the product already names its vendor.
PRODUCT_FACT_BLOCKS_LICENSE = {"TA-09": "REL-260"}
SUPPORT_EXCEPTION_NOTE = (
    "Fill in only when this asset's support ends on a different date than its Technology Product."
)
SUPPORT_EXCEPTION_NOTE_AR = (
    "يُعبأ فقط إذا كان انتهاء دعم هذا الأصل يختلف عن انتهاء دعم منتجه التقني."
)

# Attributes the decisions add.
NEW_ATTRIBUTES = [
    {
        "id": "BA-02-A012",
        "block": "BA-02",
        "name": "Exceptional Status",
        "type": "Single select",
        "values": "Suspended; Cancelled",
        "decision": "GD-01",
        "purpose": "Legal state that a lifecycle phase cannot express. Empty means none.",
    },
    {
        "id": "AA-01-A048",
        "block": "AA-01",
        "name": "Exceptional Status",
        "type": "Single select",
        "values": "Cancelled",
        "decision": "GD-01",
        "purpose": "Development stopped before the application went live. Empty means none.",
    },
    # GD-54, GD-56: seven optional fields without weight. ``number`` holds the limits a
    # value must respect; ``keys`` the stored key of each option, where the label is not
    # its source.
    {
        "id": "AA-01-A049",
        "block": "AA-01",
        "name": "Recovery Time Objective (RTO, hours)",
        "key": "rto",
        "type": "Decimal",
        "number": {"min": 0},
        "decision": "GD-56",
        "purpose": "Longest acceptable interruption, in hours. Empty means not recorded.",
    },
    {
        "id": "AA-01-A050",
        "block": "AA-01",
        "name": "Recovery Point Objective (RPO, hours)",
        "key": "rpo",
        "type": "Decimal",
        "number": {"min": 0},
        "decision": "GD-56",
        "purpose": "Most data, in hours of work, that may be lost. Empty means not recorded.",
    },
    {
        "id": "AA-01-A051",
        "block": "AA-01",
        "name": "Recovery Tier",
        "key": "recoveryTier",
        "type": "Single select",
        "values": "Tier 1 – Recover First; Tier 2 – Recover Early; Tier 3 – Recover Later; "
        "Tier 4 – Recover Last; Not Assessed",
        "keys": {
            "Tier 1 – Recover First": "tier1",
            "Tier 2 – Recover Early": "tier2",
            "Tier 3 – Recover Later": "tier3",
            "Tier 4 – Recover Last": "tier4",
        },
        "decision": "GD-56",
        "purpose": "Order in which applications are recovered. It states no hours.",
    },
    {
        "id": "AA-01-A052",
        "block": "AA-01",
        "name": "Number of Users",
        "key": "numberOfUsers",
        "type": "Integer",
        "number": {"min": 0, "integer": True},
        "decision": "GD-56",
        "purpose": "People who use the application. 0 means nobody; empty means not recorded.",
    },
    {
        "id": "DA-01-A017",
        "block": "DA-01",
        "name": "Personal Data",
        "key": "personalData",
        "type": "Single select",
        "values": "Yes; No; Not Assessed",
        "decision": "GD-56",
        "purpose": "Whether the data identifies a person. Says nothing about classification.",
    },
    {
        "id": "DA-01-A018",
        "block": "DA-01",
        "name": "Retention Period (years)",
        "key": "retentionPeriod",
        "type": "Decimal",
        "number": {"min": 0},
        "decision": "GD-56",
        "purpose": "How long the data is kept, in years. Empty means not recorded.",
    },
    {
        "id": "ST-07-A019",
        "block": "ST-07",
        "name": "Executive Indicator",
        "key": "metricKey",
        "type": "Single select",
        "values": "Projects on Track; Risks Needing Executive Attention; "
        "EA Review Coverage; Technology Standards Compliance; "
        "Decision Implementation; Open Architecture Risks",
        # The registered calculations (services/executive/registry.py).
        "keys": {
            "Projects on Track": "TR-03",
            "Risks Needing Executive Attention": "DEC-01",
            "EA Review Coverage": "GOV-01",
            "Technology Standards Compliance": "GOV-03",
            "Decision Implementation": "GOV-05",
            "Open Architecture Risks": "RSK-01",
        },
        "decision": "GD-56",
        "purpose": "The calculated figure of the executive dashboard this KPI sets the target for.",
    },
]
OPTION_KEYS = {new["id"]: new["keys"] for new in NEW_ATTRIBUTES if "keys" in new}
NUMBER_LIMITS = {new["id"]: new["number"] for new in NEW_ATTRIBUTES if "number" in new}

_BENEFICIARIES = "Internal Beneficiary; Government Entity; Business Sector; Individuals"
_AUTOMATION = (
    "0 – Non-Digital; 1 – Digitally Enabled; 2 – Digitally Managed; "
    "3 – Partially Automated; 4 – Fully Automated; Not Assessed"
)
_MATURITY = "1 – Initial; 2 – Managed; 3 – Defined; 4 – Measured; 5 – Optimized; Not Assessed"
_COUNTRIES = (
    "Saudi Arabia; United Arab Emirates; Bahrain; Germany; Ireland; Netherlands; "
    "United Kingdom; United States; Other"
)
_VENDORS = (
    "Dell; HPE; Lenovo; Cisco; Huawei; Supermicro; IBM; Microsoft; Oracle; Red Hat; VMware; "
    "OSS publisher; Other"
)
# Attribute ID -> (values, decision). ``OPEN`` lists may be extended locally.
VALUES: dict[str, tuple[str, str]] = {
    "BA-04-A014": (_AUTOMATION, "GD-20"),
    "BA-05-A007": (_AUTOMATION, "GD-20"),
    "BA-09-A007": (_AUTOMATION, "GD-20"),
    "BA-03-A004": (_MATURITY, "GD-07"),
    "BA-04-A020": (_MATURITY, "GD-07"),
    "BA-04-A007": (_BENEFICIARIES, "GD-13"),
    "BA-05-A008": (_BENEFICIARIES, "GD-13"),
    "BE-01-A003": (_BENEFICIARIES, "GD-13"),
    "TA-01-A012": (_COUNTRIES, "Override"),
    "TA-14-A007": (_COUNTRIES, "Override"),
    "TA-14-A008": ("Riyadh; Jeddah; Dammam; Other", "Override"),
    "TA-12-A004": (_VENDORS, "GD-11"),
    "AI-03-A007": (
        "Chat/Text; Voice; API/System-to-System; Embedded Application; "
        "Workflow/Event Trigger; Other",
        "Override",
    ),
}
OPEN_LISTS = {"TA-01-A012", "TA-14-A007", "TA-14-A008", "TA-12-A004"}

# Help shown under a field, English and Arabic.
HELP: dict[str, tuple[str, str]] = {
    "BA-05-A023": (
        "Informational: information only. Interactive: forms or enquiries. Transactional: completed "
        "online. Proactive: offered without a request.",
        "معلوماتية: معلومات فقط. تفاعلية: نماذج أو استفسارات. إجرائية: تُنجز إلكترونيًا بالكامل. "
        "استباقية: تُقدَّم دون طلب.",
    ),
    "BA-02-A010": (
        "Only for a delegated mandate.",
        "للاختصاص المفوَّض فقط.",
    ),
    "BE-03-A005": (
        "Describe groups only. Do not enter personal data.",
        "صف الفئات فقط، ولا تُدخل بيانات شخصية.",
    ),
    "DA-01-A007": (
        "Record verified evidence only. Do not assume the country.",
        "سجّل ما تم التحقق منه فقط، ولا تفترض الدولة.",
    ),
    "AA-01-A022": (
        "The date agreed in the project. It stays when the actual date moves.",
        "التاريخ المتفق عليه في المشروع، ويبقى عند تغيّر التاريخ الفعلي.",
    ),
    "AA-01-A023": (
        "The agreed date. The actual date is the End of Life date of the lifecycle.",
        "التاريخ المتفق عليه. أما الفعلي فهو تاريخ نهاية العمر في دورة الحياة.",
    ),
}

# "Required when ..." rules: ID -> (field IDs that trigger it, field IDs then required).
CONDITIONS: list[tuple[str, list[str], list[str]]] = [
    ("KPI actual value needs its date", ["ST-07-A010"], ["ST-07-A011"]),
    ("KPI baseline needs its date", ["ST-07-A012"], ["ST-07-A013"]),
    ("KPI target needs its date", ["ST-07-A014"], ["ST-07-A015"]),
    ("Process duration needs its calendar", ["BA-04-A017"], ["BA-04-A018"]),
    ("Service SLA needs its calendar", ["BA-05-A011"], ["BA-05-A021"]),
    (
        "Application assessment needs date and reason",
        ["AA-01-A031", "AA-01-A032", "AA-01-A040", "AA-01-A041", "AA-01-A043"],
        ["AA-01-A033", "AA-01-A034"],
    ),
    ("Allocated capacity needs its date", ["TA-06-A016"], ["TA-06-A018"]),
    (
        "Capability maturity needs date and reason",
        ["BA-03-A004"],
        ["BA-03-A005", "BA-03-A006"],
    ),
    ("Process maturity needs its date", ["BA-04-A020"], ["BA-04-A021"]),
]
# Conditional in FC06 but not checkable from one card.
UNCHECKED_CONDITIONS = {
    "BA-01-A004": "Only the top unit has no parent, and one card cannot tell whether it is the top.",
    "ST-06-A014": "Replaced by the platform currency (GD-25).",
}

# Relationships the decisions add (IDs from 801 so they never meet an FC06 ID).
NEW_RELATIONSHIPS = [
    (
        "REL-801",
        "TA-01",
        "Hosts",
        "TA-14",
        "Hosted In",
        "0..*",
        "Source to target",
        "GD-06",
        "A private cloud may stand in one or more of the organization's data centers.",
    ),
    (
        "REL-802",
        "AA-04",
        "Routed Through",
        "TA-12",
        "Routes",
        "0..*",
        "Target to source",
        "GD-26",
        "FC06 names Technology Product as an integration platform but defines no relationship.",
    ),
    (
        "REL-803",
        "AA-04",
        "Routed Through",
        "TA-10",
        "Routes",
        "0..*",
        "Target to source",
        "GD-26",
        "An installed message queue or gateway is an Infrastructure Service, not an Application.",
    ),
    (
        "REL-804",
        "AI-01",
        "Serves",
        "BA-01",
        "Served By",
        "0..*",
        "None",
        "GD-26",
        "Internal units can be beneficiaries of an AI use case.",
    ),
    (
        "REL-805",
        "BA-11",
        "Sponsors",
        "ST-06",
        "Sponsored By",
        "0..1",
        "None",
        "GD-26",
        "FC06 names Position as the Project Sponsor but defines no relationship.",
    ),
    (
        "REL-806",
        "BA-01",
        "Owns",
        "DA-03",
        "Owned By",
        "0..1",
        "None",
        "GD-26",
        "Owner override for one attribute; empty means the entity's owner.",
    ),
    (
        "REL-807",
        "BA-07",
        "Participates In",
        "BA-04",
        "Has Participant",
        "0..*",
        "Source to target",
        "GD-26",
        "FC06 names Service Provider as a process participant but defines no relationship.",
    ),
    (
        "REL-808",
        "BA-07",
        "Supplies",
        "TA-12",
        "Supplied By",
        "0..*",
        "None",
        "GD-26",
        "FC06 names Technology Product among the services provided but defines no relationship.",
    ),
]

# Relationship attributes the decisions add: (targets, attribute, type, values, requiredness, decision).
CHANGE_RELATIONSHIPS = [f"REL-{n}" for n in range(681, 722)]
NEW_RELATIONSHIP_ATTRIBUTES = [
    (
        CHANGE_RELATIONSHIPS,
        "Delivery Status",
        "Single select",
        "Proposed; Delivered",
        "Required",
        "GD-14",
    ),
    (
        ["REL-055"],
        "Contract Type",
        "Single select",
        "Supply; Managed Service; Outsourcing; Framework Agreement; Government Agreement; Partnership; Other",
        "Optional",
        "GD-10",
    ),
    (
        ["REL-055"],
        "Relationship Status",
        "Single select",
        "Planned; Active; Suspended; Ended; Not Assessed",
        "Optional",
        "GD-10",
    ),
    (["REL-055"], "Contract Reference", "Text", "", "Optional", "GD-10"),
    (["REL-024"], "Primary Initiative", "Boolean", "At most one per project", "Optional", "GD-25"),
    # What an application does with a data entity. Only on its own "Uses", not on the others.
    *(
        (["REL-119"], operation, "Single select", "Yes; No; Unknown", "Optional", "GD-45")
        for operation in ("Creates Data", "Reads Data", "Updates Data", "Deletes Data")
    ),
]
# Relationship attributes the decisions replace: attribute -> (storage, decision).
REPLACED_RELATIONSHIP_ATTRIBUTES = {
    "Valid From": ("relations.lifecycle.active", "GD-02"),
    "Valid To": ("relations.lifecycle.endOfLife", "GD-02"),
    "Sequence": ("Sequence field on the phase or step card", "GD-03"),
}
TECHNOLOGY_USAGE_ROLES = (
    "Frontend; Backend; Database; OS; Hypervisor; Runtime; Integration; Container; Analytics; AI; "
    "Firmware"
)

# GD-06: relationships whose targets may have one source across the whole group.
EXCLUSIVE_GROUPS = {"application_function_parent": ["REL-141", "REL-142"]}
PLACEMENT = {
    "physical_location": [
        "REL-176",
        "REL-177",
        "REL-178",
        "REL-179",
        "REL-180",
        "REL-181",
        "REL-182",
        "REL-287",
        "REL-801",
    ],
    "logical_hosting": [
        "REL-108",
        "REL-109",
        "REL-183",
        "REL-184",
        "REL-185",
        "REL-186",
        "REL-190",
        "REL-191",
        "REL-210",
        "REL-211",
        "REL-213",
        "REL-214",
        "REL-215",
        "REL-216",
        "REL-283",
        "REL-284",
        "REL-288",
        "REL-289",
        "REL-339",
        "REL-340",
        "REL-341",
        "REL-370",
        "REL-371",
        "REL-372",
        "REL-373",
        "REL-388",
        "REL-389",
        "REL-390",
    ],
    "cloud_membership": ["REL-272", "REL-273", "REL-274", "REL-275", "REL-276"],
}

# Relationships an approved card must have, seen from the target (FC06 approval minimum).
_OWNER_MINIMUM = "One accountable owner per role"
_PARENT_MINIMUMS = ("One parent for approved component", "One parent per phase/step")
MANDATORY_TARGET = {"REL-013", "REL-043", "REL-138"}
# Required only when the application is not external (FC06 "external owner exception").
CONDITIONAL_OWNERS = ["REL-159", "REL-160"]

# GD-21: the stakeholder roles of each block. Every type also has "observer".
DIRECT_ACCOUNTABLE = {
    "BA-07",
    "BA-08",
    "BA-12",
    "BA-13",
    "BE-01",
    "BE-02",
    "BE-03",
    "TA-12",
    "AA-04",
}
STEWARD = {"BA-02", "BA-11", "BA-13", "DA-01", "DA-03", "DA-05"}
TECHNICAL_MANAGER = {"AA-01", "AA-02", "AA-04"}


def is_mandatory_target(rel_id: str, approval_minimum: str) -> bool:
    """Whether an approved target card must hold this relationship."""
    if rel_id in CONDITIONAL_OWNERS or rel_id in EXCLUSIVE_GROUPS["application_function_parent"]:
        return False
    return (
        rel_id in MANDATORY_TARGET
        or approval_minimum.startswith(_OWNER_MINIMUM)
        or approval_minimum.startswith(_PARENT_MINIMUMS)
    )


# Amounts on a relationship: cost fields, so the cost permissions cover them.
MONEY_RELATIONSHIP_ATTRIBUTES = {"Incremental Annual Cost": "GD-29"}

# FC06 allowed this and WP2.3 narrowed it without approval; GD-28 restores it.
DIRECT_IMPLEMENTATION = {
    "REL-123": (
        "Physical to logical, or to conceptual directly when no logical model exists. "
        "Every link points to a more conceptual level, so no circle is possible."
    )
}
DIRECT_IMPLEMENTATION_RULES = {
    "FC05-17-R01": (
        "physical implements logical;",
        "physical implements logical, or conceptual directly when no logical model exists (GD-28);",
    )
}
