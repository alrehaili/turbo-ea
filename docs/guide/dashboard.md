# Dashboard

The Dashboard is the first screen you see after logging in. It provides a **quick overview** of the entire enterprise architecture status.

![Dashboard - Top View](../assets/img/en/01_dashboard.png)

## Top Navigation Bar

At the top of the screen, you will find the **main navigation bar** with the following elements:

- **Turbo EA** (logo): Click to return to the Dashboard from any section
- **Dashboard**: Overview of the architecture status
- **Inventory**: Complete listing of all cards
- **Architecture**: The architecture layers, then the modelling workspaces: View Library, Diagrams, **Business Processes** (BPM, if enabled) and the reference models. Each layer row has a small icon at its end that opens the layer's summary.
- **Reports**: Visual and analytical reports, grouped by theme. **Saved Reports** is listed first, and the **Filter** box at the top narrows the list as you type.
- **Governance**: Review Board, ADM Governance, Scenarios, App Rationalization, Benefits Register and Technology Radar, plus the **Risk & Compliance** (GRC) and NORA programmes when they are enabled
- **Projects**: Project and portfolio management (PPM, if enabled). When PPM is off, **EA Delivery** takes its place.
- **Todos**: Pending tasks and assigned surveys

The labelled bar is shown on screens 1280 pixels wide or more; narrower screens use the menu button (☰), which opens the same groups in a side drawer.

The **View Library** reports two figures, never combined: how many views **can be drawn** (their renderer exists) and how many **have data for every building block** (at least one active card you can read of each building-block type). Each view also shows its own data state. Blocks that are settings (such as Vision) or hidden card types are left out of the count and are not counted against a view. Neither figure says the data conforms to a standard.

Below them, **Conformance** evaluates the active conformance policy version: for each rule (a field filled, a value from the defined options, an owner, a relation in effect, a review within a number of days) it shows how many of the active cards you can see meet it. Each rule has its own denominator and there is no combined score; completeness scores are not affected. A rule for a building block, field or relation type your installation does not have reads *Not applicable*, and rules on custom types are marked *Agency extension*. Version 1 is the shipped baseline. A metamodel administrator opens **Policy versions** to start a new draft from the active rules, edit its rules (JSON), save it and **Activate** it; the previous version is retired and stays listed, and no version is ever edited.

**EA requirements as the front door.** On the NORA programme's requirements list, a requirement records its sponsor, expected outcome and decision route (ARB review, decision record, or none). The **Request journey** button follows it through its linked decisions and their implementation status, the initiative that delivers it, that initiative's roadmap milestones, and the benefits linked to the decision or the initiative, and names the next action. **Raise an ARB review** opens a review from the requirement without retyping it. A step you may not view says so instead of looking empty.
- **Search cards**: Quick search bar with autocomplete
- **+ Create**: Button to quickly create new cards
- **Notification bell**: System alerts and [notifications](notifications.md)
- **Profile icon**: Language selection, theme toggle, notification preferences, and administration access
- **Sponsor**: A purple-to-pink button next to the version number in the profile menu opens a dialog explaining why sponsorship matters, with a link to the blog and one-time or monthly options via GitHub Sponsors

## Dashboards and widgets

The homepage is made of **dashboards**, shown as tabs at the top of the page. Three dashboards ship with Turbo EA:

| Dashboard | What it shows |
|-----------|---------------|
| **Overview** | The state of the whole landscape: KPI tiles, charts, the card types to browse and the latest activity |
| **My Workspace** | Everything assigned to you — favorites, roles, todos, surveys, your recent changes (see [Workspace tab](#workspace-tab)) |
| **Admin** | User activity, stakeholder coverage, approvals waiting and the stakeholder directory (see [Admin tab](#admin-tab-stakeholder-directory)) |

Each dashboard is a grid of **widgets**. You only see the widgets your role allows — the Overview widgets need the `reports.ea_dashboard` permission, the Admin widgets need `admin.users` — and a tab disappears when none of its widgets is visible to you. Administrators can change the built-in dashboards and add their own (see [Customizing dashboards](#customizing-dashboards)).

Two more tabs follow the configurable dashboards. They are fixed pages and cannot be customized: **Executive**, shown to roles with the `reports.executive_dashboard` permission (see [Executive tab](#executive-tab)), and **Classic overview**, the original Overview page with its landscape metrics and charts, shown to roles with `reports.ea_dashboard`.

Click the **pin** icon on a tab to make it the dashboard you land on when you open Turbo EA.

## KPI tiles

The row of tiles at the top of the Overview dashboard shows the headline figures of the landscape:

- **Total cards**: Count of all components registered in the platform
- **Average data completeness**: The average completeness of all cards — click it to open the [Data Completeness report](reports.md)
- **Approved** and **Broken**: How many cards carry each approval status

Each tile shows a **trend arrow** comparing today's value with the value at the start of the comparison window — 30 days, or less while the history is still being collected. The caption under the tiles names the window actually used. Snapshots are taken every day at 02:00 UTC. Trends describe the whole landscape, so they are shown only to users who can read every card; a user whose role hides some cards sees the value without the arrow.

![Dashboard - Bottom View with Charts](../assets/img/en/02_dashboard_bottom.png)

Trend percentages display an em dash when no percentage can be calculated (including a zero baseline); any available absolute change is still shown. The NORA Landscape tile counts current, transition and target cards; clicking it opens the inventory filtered to current cards.

Card detail pages wrap long names and aliases. Imported HTML descriptions retain sanitized formatting and links; plain text descriptions retain line breaks.

## Charts and lists

Below the tiles, the Overview dashboard shows:

- **Cards by type**: The proportion of each card type in your landscape
- **Approval status**: How many cards are approved, pending, broken or rejected
- **Completion distribution**: How many cards fall into each data-completeness bucket
- **Lifecycle overview**: How many cards are in each lifecycle phase
- **Browse by type**: Every card type with its count — click one to open the [Inventory](inventory.md) pre-filtered to that type
- **Recent activity**: A feed of the latest changes — who edited what and when
- **Data completeness leaderboard**: The people who keep their cards complete (see below)
- **Data completeness by card type**: A radar of the average data completeness of each card type, so the weakest types stand out
- **Applications by TIME model**: A donut of the Applications by their TIME classification (Tolerate, Invest, Migrate, Eliminate) — click a slice to open those Applications in the Inventory

The last two arrived in version 2.232.0. An existing installation keeps the Overview it has: add them from **Add widget**, or use **Reset to default** (see [Managing dashboards](#managing-dashboards)). Applications by TIME model is left out where the Application card type or its TIME model field no longer exists.

**Recent activity** also lists what happens to decisions and Statements of Architecture Work — a decision created or linked to a card, signatures requested, signed, recalled or rejected, a comment posted — to readers who may open them: decision events need `adr.view` and SoAW events `soaw.view`. Review events are kept from version 2.200.0 on; earlier ones were never stored.

Changes to free-draw [diagrams](diagrams.md) — one created, updated or deleted — are listed too, and clicking one opens the diagram (a deleted diagram is named without a link). They are shown only to readers who may view diagrams (`diagrams.view`).

Clicking a bar or a slice of a chart opens what is behind it: the [Inventory](inventory.md) filtered to those cards for a card type or an approval status, the Lifecycle report for a lifecycle phase, the Data Completeness report for a completion bucket.

### Data completeness leaderboard

The **Data completeness leaderboard** ranks the people who hold a stakeholder role on cards. By default it ranks them by the **average data completeness** of their cards; switch it to **number of cards** to see who carries the most. Each row shows the person's rank, their name, a bar in the colour of their average's data-completeness band, the average and how many cards they hold. People with the same figure share a rank.

Someone appears once they hold a **minimum number of cards** (three by default), so a single perfect card does not top the board. A card counts once per person, however many roles they hold on it, and only active cards count. By default only the roles that count for data completeness do — a passive role such as *Observer* never earns a place; the widget's settings can narrow it to some card types or roles, or count every role. Deactivated users never appear. The board is computed for you: a card you are not allowed to see neither adds to anyone's count nor moves their average, so two readers with different permissions can see different figures. Only names are shown, never email addresses.

The leaderboard needs the `reports.ea_dashboard` permission, like the rest of the Overview dashboard, and a dashboard can hold several of them — one per card type, say.

![Dashboard - Data completeness leaderboard](../assets/img/en/04_dashboard_quality_leaderboard.png)

## Executive tab

The **Executive** tab is a one-page summary of delivery, money and risk for senior leadership. It is shown to roles that hold the **`reports.executive_dashboard`** permission — administrators have it automatically; grant it to any other role under **Admin → Users & Roles**. Every figure counts only the cards you are allowed to see, and card types an administrator has hidden are left out of every total.

The tab has six pages: **Overview**, **Strategy**, **Governance**, **Benefits**, **Decisions** and **Details**.

**Overview** is the CEO view: six indicators — strategy achievement, EA governance effectiveness, initiative delivery, services and automation, business value, and decisions and escalations — each on a tile that shows the value, the target, the previous period, the reporting period, how fresh the data is, the owner, a confidence label and a link to the records behind it. A **Reporting period** selector chooses a fiscal year or one of its quarters. The choice is kept in the page address, so a reload or a shared link opens the same period, and it carries across the Executive pages (Details uses its fiscal year); while a new period loads, no figure from the previous one stays on screen. A figure is measured as of the period's last day (or today, for the current period). An indicator whose source or rule has not been decided yet shows **Not available** with the reason, never zero: today that applies to services and automation and realised business value, and to strategy achievement until strategic KPIs have ratified targets and verified measurements. Planned savings appear on the business-value tile as a **Forecast** only. An indicator's target and owner come from the KPI card linked to it (see *KPI cards: performance and target* below); until one is linked they read **No approved target yet** and **Not assigned yet**. A value is judged against a target only once that target is **Ratified** and the KPI's direction is set. Initiative delivery is shown for the current period only, with its **reporting coverage** beside it and a warning when in-flight initiatives have not reported or no report staleness threshold is configured. For a finished period, and for the comparison with the previous period, it shows the period's **verified** value from the KPI measurement history; without one it reads **Historical data unavailable** (or *awaiting verification* when a value was recorded but not yet verified) — no figure is recounted from today's initiatives. These historical values describe the whole landscape, so they are shown only to readers who can see every card. Tiles marked **Current state** — decisions and escalations, and the planned-savings forecast — show today's position whatever period is selected; they are never results for a past period. Other indicators say *No history yet*. The **Executive escalations** panel lists only risks that meet the approved escalation criteria; if you may not open the risk register it shows how many there are rather than an empty panel. On a phone this panel comes first, above the indicators. An indicator that is not available says in plain words what has to be agreed or confirmed before it can be shown.

**Strategy** shows strategy achievement for the current period. A *strategic KPI* is an active KPI card with an approved definition, linked to an active Objective whose type is *strategic*. The headline is **X of Y measured on target** — a KPI is on target when its verified measurement for the period meets its ratified target in the KPI's direction — with coverage (KPIs measured of those linked) beside it. Pillars and strategic objectives list their KPIs with the actual value, the target, the attainment ((actual − baseline) ÷ (target − baseline), from 0 to 100 %, per KPI only) and a state: **On target**, **Below target**, **No verified value**, **Target not ratified**, **Direction not set** or **Definition not approved**. There are no weights and no index, and self-reported objective progress is not used. **Strategy execution** — the delivery health of the initiatives supporting the strategic objectives — is shown separately, because delivery is not evidence that an objective was achieved. A finished period reads *Historical data unavailable*, because the links between objectives and KPIs keep no history.

**Governance** reports EA governance in three sections that are kept strictly apart. **Activity** records what governance happened this period — decisions signed, architecture reviews decided and standard exceptions by their current state — as counts only, with no performance claim; architecture reviews are counted by their latest decision date, and deferred reviews are shown apart and never counted as decisions. **Effectiveness** shows **Technology standards compliance** (the rule-based share of assessed applications and IT components with no un-waived use of a sunset or prohibited standard — an expired waiver counts as a violation) and, beside it as a separate figure, **assessment coverage** (how much of the eligible population was assessed); the two are never combined, and the absence of detected violations is not described as full compliance. If you hold the technology-standards permission, the records behind the compliance gap are listed below the figure. **Governance turnaround (elapsed)** shows, for each instrument separately and never combined, the median and slowest number of calendar days from request to decision: decision records from creation to signature, architecture reviews from scheduling to their first approval or rejection (a deferral is not a decision), and standard exceptions from request to their first approval or rejection. Status changes of decision records, architecture reviews and standard exceptions are recorded from version 2.38.0 onwards; nothing earlier is reconstructed, so a review or exception decided before then is counted as **lifecycle not recorded** rather than timed. Beside each elapsed figure, **time under governance control** leaves out only waits explicitly recorded as due to the requester or an external dependency, with a reason; a deferral or a return to draft caused by governance stays in, and a wait with no recorded reason makes that record untimed (the untimed records are counted by cause). Below each instrument, the same decisions are also shown in **working days** on the business calendar (official Saudi holidays and the working week of each fiscal year); these appear only when every fiscal year of the selected period has a confirmed calendar, and otherwise read **Not available**, naming the years still to confirm. A decision that started in a year without a confirmed calendar is counted apart rather than estimated. **Exception resolution** is the share of exceptions that fell due in the period whose remediation was **verified** on or before the expiry date **granted by the approval in force** — a later change of the expiry date does not move it, and an exception rejected and approved again is measured against the approval whose expiry fell in the period. The figure counts each exception once; below it, **approval cycles** due in the period are counted separately — including earlier approvals later rejected — so those counts can exceed the exception counts and are never added to them. An extension recorded before the expiry passed moves the deadline; one recorded later does not change a past period. A past period is judged by what had happened by its end, so a remediation verified afterwards does not change that period's figure. Remediation verified late, remediation awaiting verification, expired and unresolved exceptions, and the administrative closes — withdrawn, or rejected after approval — are each listed apart and never counted as remediation; exceptions approved before version 2.38.1 are counted as *approved before the history was kept*.

**Decision implementation (GOV-05)** is the share of approved decisions — signed decision records and approved architecture reviews — whose implementation deadline fell due in the period and whose implementation was **independently verified** on or before the **original approved deadline**. Completed actions alone never count. Decisions verified after the deadline, awaiting verification, still in progress, or with no actions (**no plan**) are listed apart, and performance against **revised** deadlines is shown separately. A decision without an approved deadline cannot be timed, so it is outside the rate — but never hidden: the card shows how many approved decisions have no deadline and no actions, and the **planning coverage** (approved decisions with both a deadline and actions, current state). The same figure is the governance tile on the Overview; both show the target of a KPI card linked to GOV-05 and the previous period's verified value. GOV-05 is recorded daily in the KPI measurement history for the current quarter, and each closed period's value is calculated for that period and verified like any other measurement; nothing is recorded for periods before the capture started. No deadline is invented for decisions taken before version 2.40.0. See *Implementing a decision* in the [EA Delivery guide](delivery.md#implementing-a-decision).

**Open architecture-related risks (RSK-01)**, in the Impact section, counts the risks in the risk register that someone has explicitly linked to a decision record, an architecture review or a standard exception. It is a **current-state** figure measured today whatever period is selected — an observed count from recorded governance links, not an inventory of every enterprise risk and not evidence that risk was reduced. No risk is counted because of its category, source or wording. Below it, every linked risk is counted once in the total, open, escalated (the executive escalation rule) and mitigated figures; the breakdown by kind of governance record and the count linked to an approved decision, review or exception overlap — a risk linked to two kinds of record appears under both — and are labelled as not adding up. Links to a record you may not see are left out of every figure. **Verified architecture-risk reduction** stays *Not available*: closing a risk, mitigating it or lowering its residual rating is not shown as reduction. With the risks permission, the architecture-related risks are listed with their linked governance records; records you may not open are counted but not named. RSK-01 can be linked to a KPI card for its target and owner, is recorded daily in the KPI measurement history, and shows the previous period's verified value beside today's count.

With the GovOrg metamodel, two pages also show the figures of the architecture reports, each with a link to its report. **Strategy** shows strategic capability coverage and digitalization candidates. **Governance** shows confirmed bypasses of the EA review, significant unresolved gaps and significant overdue exceptions. They describe today, whatever period is selected. A figure whose [rule](../admin/settings.md#reporting-rules) is not approved says **Proposed rule**, and the last two read *Not available* until an administrator enters the approved threshold.

**EA review coverage (GOV-01)**, in the Activity section, shows whether initiatives that require EA governance review were reviewed. Whether an initiative requires review is never decided by the system: a holder of the *Assess EA review applicability* permission (no role has it by default) records, for each initiative, that review is **required** or **not required (exempt)**, the approved criteria applied and a justification. Each assessment is kept; a new one replaces the current status without changing earlier ones, and nothing is recorded for earlier dates. An initiative not yet assessed is **undetermined** — never counted as exempt or as compliant. A required review counts as completed only through an **approved architecture review of that initiative**; rejected, deferred or scheduled reviews do not complete it, and signed decision records linked to the initiative are shown as context but never counted. The figure is completed ÷ requiring review, over active initiatives including completed and on-hold ones. Cancelled initiatives need no review any more: they are left out and their number is shown apart. In the figure, requiring review, completed, awaiting (with reviews in progress), exempt, undetermined and the **assessment coverage** are each shown apart. It is a current-state figure; it can be linked to a KPI card for its target and owner, is recorded daily in the KPI measurement history, and shows only the previous period's verified value — nothing is recomputed for the past. With the architecture review or decisions permission, the initiatives are listed with their status, assessment and reviews, and assessors record assessments from that list.

**Governed and ungoverned delivery (GOV-09)**, in the Impact section, shows the initiative-delivery health of in-flight initiatives in four groups: **governed** (review required and completed), **ungoverned** (review required, not completed), **exempt** and **undetermined**. Only governed and ungoverned are compared; exempt and undetermined are shown for context and never treated as ungoverned. Each group uses the same on-track rate and reporting coverage as initiative delivery, and a group's rate — and the difference between the two compared groups — is shown only when at least five of its initiatives reported; the counts are always shown. A difference is an **association, not causation**: it does not show that governance changed delivery. It is a current-state comparison with no history.

**Standard exceptions: lifecycle.** On the Technology Standards page, an approved exception (or one past its expiry) can have **remediation submitted** with evidence by someone holding the standards management permission. Submitting evidence does not resolve it. It is resolved only when someone with the exception approval permission who is neither the requester nor the submitter **verifies** it, and only once the violation itself is gone: verification is refused while the standards check still finds the card using the standard, and where the check cannot assess the card (for example a standard linked to no technology category) the submission must cite evidence from the card including at least one file — a file's content is fingerprinted, so any change after submission blocks the verification, while a link's target cannot be checked — and the verifier must state what they examined and why it shows the violation is resolved, and confirm it; they can instead **return** it with a note, which puts it back to approved. Until it is verified, the waiver stays as it was until its expiry date, which is never extended automatically, and an expired waiver is never treated as resolved. The requester or a standards manager can **withdraw** an exception with a reason at any point before it is rejected, remediated or withdrawn — including after its expiry date or while its remediation awaits verification; withdrawal closes it administratively and the waiver stops covering the card. Changing the expiry date of an approved exception needs a reason and is recorded in its history with the previous and new date. Permanent deletion is reserved for records created in error: it needs the separate *Permanently delete a standard exception* permission (held by no default role), a reason, and is written to the security log; the exception's history is never rewritten or erased. In an exception's history and in the register, the evidence, notes and reasons are shown only to the requester and to people who manage or approve exceptions; others see the status changes, dates and who made them. A standard whose exceptions have been decided can no longer be deleted. When an architecture review is **deferred**, or a decision record goes back to **draft** (on creation, recall or rejection), the person doing it can record whether the wait is due to governance, the requester or an external dependency, with a reason; requester and external delays need the reason. The reason text is visible only to those who manage decision records or reviews, the record's creator, and its signatories or reviewer; others see who the wait was attributed to and when. Compliance reads **Not available** with its reason when no standard governs a category, when you cannot see the applications, IT components or technology categories, or when nothing falls under a governed standard. **Impact** holds governed-versus-ungoverned delivery, architecture risks and the business value of governance; each reads **Not available** with the plain reason it needs, because those depend on later updates. A card you are not allowed to see changes no count on this page. The compliance figure is also captured daily into the KPI measurement history, so a KPI card can be linked to it (see *KPI cards: performance and target* below).

**Benefits** reports benefits realisation for the fiscal year of the selected period, from the [Benefits Register](benefits.md): planned value, actuals reported and awaiting Finance, and value **confirmed by Finance** (cost savings and revenue, cost avoidance, and the realisation rate) are shown as separate figures and never added together; totals are per currency. It also shows Finance's attribution to initiatives, the rationalization run-rate forecast (an annual figure not tied to a fiscal year, never counted as realised), and non-financial outcomes, with KPI-verified and owner-assessed results apart. It also shows **return on investment** for the initiatives tagged `roiScope`, for the fiscal year and for a rolling three fiscal years (see [Benefits Register](benefits.md)). The page needs the `benefits.view` permission, and amounts also need `costs.view`. On the Overview, the **business value** indicator shows the Finance-confirmed cost savings and revenue of the period's fiscal year.

**Decisions** shows the current state in two separate groups. **Executive escalations** are open risks that meet the approved rule — rated critical, or high and past their target date (a strategic category alone does not escalate a risk) — with open and mitigated risks counted separately. The **Operational governance pipeline** holds routine governance activity: architecture decision records awaiting signatures, architecture reviews scheduled or deferred, and standard exceptions requested. It is shown for awareness and is not an escalation. Everyone with the Executive tab sees the counts; seeing the records themselves needs that module's own view permission (risks, decision records, architecture reviews, technology standards).

**Details** holds the figures described below.

The header shows when the figures were generated, the date of the latest initiative status report, and a **Reporting period** selector that chooses the fiscal year of the budget figures (the fiscal year follows **Admin → Settings → Fiscal Year Start**).

**Headline figures.** Each tile has an information icon with a plain-language definition, a link to the page behind it, and a label saying where the figure comes from: **Recorded** (counted from records in Turbo EA), **Self-reported** (taken from status reports), **Forecast** (a planned estimate), **Restricted** (you lack the permission) or **Not available** (nothing records it yet). Nothing on the tab is a Finance-verified figure.

- **Initiatives on track**: of the in-flight initiatives that have a current status report, the share whose latest report is on track on schedule, cost and scope (the worst of the three decides).
- **Reporting coverage**: how many in-flight initiatives have a current status report. It is shown separately so that missing reports are never hidden inside the health figure.
- **Budget execution**: actual cost recorded in the selected fiscal year divided by the budget planned for that year.
- **Open critical & high risks**, with the number overdue.
- **Planned savings**: the forecast from rationalization decisions (see below).

**Delivery.** Every in-flight initiative is **On track**, **At risk**, **Off track** or **Unknown / not reported**. An initiative without a status report is *Unknown / not reported* — never counted as healthy and never as at risk. Completed and on-hold initiatives are not in flight and are listed separately. An administrator can set a **staleness threshold** (**Admin → Settings → Initiative report staleness**); reports older than it then also count as not reported. There is no default: until it is set, every existing report counts and the tab says so. When the PPM module is off, each initiative's own **Status** field is used instead of status reports. Budget and actual are for the selected fiscal year only — years are never added together, and a cost line with no date belongs to no year (the tab says how many there are).

**Planned savings.** Savings planned on rationalization decisions (active and completed assessments) are counted **once per application**: if two assessments give the same estimate, it counts once. If they give different estimates, the application is a **conflict**: it is left out of the total until someone reconciles the estimates, and the tab lists it with every estimate. The list names applications and assessments, so it also requires the **`rationalization.view`** permission; without it you see only how many conflicts there are. Planned savings are always a **Forecast**; **Realised savings** are shown separately as *Not available* until verified benefits are recorded. Planned savings are an annual run-rate forecast that is not tied to a fiscal year; they are never counted as realised. A decision already named by a benefit in the [Benefits Register](benefits.md) is left out, so its value is not counted twice.

**Risk exposure** shows open risks by level, and **Processes** shows automation level and maturity, with process documentation coverage (processes with a published flow) as a separate line — documentation is not automation or maturity.

**Repository metrics (specialist)** is a collapsed section with card counts, **data completeness** (the share of weighted fields filled in, not a measure of correctness), **repository review status** (whether cards were reviewed — not architecture compliance), the largest card types and the lifecycle mix, where the end-of-life slice reads **Past planned end-of-life**.

**Money and permissions.** Budget, actual and planned-savings figures require the **`costs.view`** permission; without it they show **Restricted** instead of a number. Amounts are shown in the currency set under **Admin → Settings → Currency**, which is the currency they were recorded in: nothing is converted, and amounts in different currencies are never added together. A section whose module is switched off says so instead of showing zeros.

### KPI cards: performance and target

Every KPI card has a **Performance and target** section on its detail page.

- **Target.** The target value, its date, the baseline, the unit and the direction come from the card's own fields. A target is **Not ratified** until an authorized target approver ratifies it with **Ratify target**. Any later change to the target, its date, the baseline, the unit or the direction makes it unratified again; the earlier ratification stays on record.
- **Measurements.** **Record measurement** stores a value for a fiscal year (`FY2026`) or quarter (`FY2026-Q3`) that has started, with optional evidence. A period has one current value; a different value is entered with **Correct**, which needs a reason and keeps the replaced value as **Superseded**. A new or corrected value is **Awaiting verification** until someone else verifies it — nobody can verify a value they recorded. A verified value of a period that has ended is **Frozen**: it can still be corrected, but only as a new, audited entry. Every measurement event appears on the card's **History** tab.
- **Executive metric link.** On the government metamodel this field is called **Executive Indicator** and offers a list of the calculated figures; people without the permission below see it as read-only. The **Executive Metric** field links a KPI card to a calculated executive indicator (initiative delivery, TR-03; executive escalations, DEC-01; technology standards compliance, GOV-03; or decision implementation, GOV-05), so the Overview or Governance tile shows that card's target, ratification state and owner (the card's *Responsible* stakeholders). Only one active KPI card can be linked to each indicator, and setting or changing the link needs the **`admin.metamodel`** permission. A tile whose KPI card you may not see reads as not linked. The same rules apply to KPI cards brought in by a workspace import, a ServiceNow sync or a platform migration: a link that is not a registered indicator, is already held by another active KPI card, or is set by someone without `admin.metamodel` is not applied — the card keeps its previous link (or none), the rest of the record is still imported, and the reason is shown on that record.
- **Permissions.** Recording and correcting need **`kpis.measure`**, verifying needs **`kpis.verify`**, and ratifying needs **`kpis.ratify_targets`** — or **`card.ratify_kpi_target`** on that KPI through a stakeholder role an administrator defines on the KPI card type (for example *KPI target approver*). No default role holds any of these; grant them under **Admin → Users & Roles**. Being a KPI's *Responsible* stakeholder does not allow ratifying its target.
- **Executive indicators.** The daily background job also records the calculated executive indicators. When a fiscal quarter or year ends, the last value observed inside it is submitted as that period's value; it appears in the Overview's previous-period comparison and finished-period figures only once someone holding `kpis.verify` has verified it.

## Workspace tab

The **My Workspace** dashboard pulls together everything assigned to you: favorites, saved reports, todos, pending surveys, the cards you created, recent activity on your cards, and the **Cards I Have a Role In** section. Each of these is a widget, so an administrator can rearrange them or place them on another dashboard.

That last section groups cards by the stakeholder role you hold (Application Owner, Business Owner, etc.) and lists the cards under each. If your role grants the `stakeholders.view` permission (admin, member and viewer roles by default), a small **person search** icon next to the section title lets you point it at **someone else** — pick a user from the autocomplete and the section refetches and re-renders with that user's roles and cards. The section title flips to "Roles held by {name}". Click the small close icon to return to your own roles. Useful for answering "what does this person own?" in one click.

### Inventory views

The **Inventory views** widget lists your saved [inventory views](inventory.md#saved-views-bookmarks) on a dashboard. It is on none of the built-in dashboards: add it from the **Add widget** drawer (see [Adding and restoring widgets](#adding-and-restoring-widgets)), where it sits with the **My Workspace** widgets.

It shows up to six views, newest first. Each row carries the view's card type icon, its name and, on a second line, its card type — or, for a [query view](inventory.md#query-views), its path followed by the number of its conditions. A cube marks a query view, or a robot when an AI assistant created it, and a globe or group icon marks a public or shared view. Click a row to open the view in the Inventory; **View all** opens the Inventory.

![Inventory views widget](../assets/img/en/04b_dashboard_inventory_views.png)

Its gear button sets **Views to list** — **All views I can open**, **My views** or **Views shared with me** — and a **Query views only** switch, with a live preview of the result. A dashboard can hold the widget more than once, for example **My views** next to **Views shared with me**. A role that cannot open saved views sees a short message instead of the list.

## Admin tab — Stakeholder directory

The **Admin** dashboard is shown to roles with `admin.users`. Next to its KPI tiles (active users, cards without stakeholders, overdue todos, approvals stuck, overall quality) and its lists (top contributors, stakeholder coverage, idle users, approval pipeline, system activity, unassigned todos), it ends with a **Stakeholder directory** widget. It lists every card type that has at least one stakeholder, with the count of distinct holders for each. Expand a card type to see its roles, and inside each role the users who hold it together with the number of cards they cover. Click a user chip to expand its card list inline — each card name is itself a link to the card detail page. The whole tree (card type → role → user → cards) comes back in a single round-trip, so navigation is instant. **Active users** and **Idle users** go by the same time as **Last Login** in Users & Roles: a user's last sign-in or use of a signed-in session.

A **name filter** at the top of the widget narrows the tree to users matching the typed name or email; matching card types auto-expand so the matches are visible without an extra click. Use it to answer "where does Alice appear in the org?" in one second.

Beyond the directory, a small **hover popover** opens whenever the cursor pauses on a stakeholder name elsewhere in the app — on a card's Stakeholders tab, on a risk owner in the Risk Register, or on the Risk Detail page — and shows that user's full role-grouped stakeholder portfolio. Click any card in the popover to jump to it. The popover fetches once per user per session.

## Customizing dashboards

Users whose role grants `admin.dashboards` (**Manage homepage dashboards** — the Admin role by default) can change every dashboard and create new ones. Everyone else sees the dashboards as configured.

![Dashboard - Customize mode](../assets/img/en/03_dashboard_customize.png)

### Customize mode

Click **Customize** next to the dashboard tabs to edit the current dashboard. The layout is 12 columns wide; on a narrower window the widgets reflow to six columns, and on a phone to one, in the order they are laid out. In customize mode:

- **Move** a widget by dragging its handle; the grid is 12 columns wide and the other widgets make room.
- **Resize** a widget from its right edge, its bottom edge or the corner, by mouse or by touch (on a phone or a tablet held upright the layout is read-only). The widget beside it adjusts as you drag: it narrows when its neighbour grows and widens back when it shrinks; if it cannot narrow any further, it moves to the next row. Rows below move down and back up on their own. The widget snaps to the grid as you drag, and in customize mode the page keeps four empty rows under the last widget, so the bottom row can be dragged taller; scroll until the handle sits well inside the window first.
- **Remove** a widget with its close button.
- **Configure** a KPI tile, a chart, the activity feed, a data completeness leaderboard or an [Inventory views](#inventory-views) widget with its gear button.
- **Undo** and **Redo** step through the changes made since Customize was opened, one move, resize, addition, removal or configuration at a time — with the two toolbar buttons or Ctrl+Z / Ctrl+Shift+Z (⌘ on a Mac). **Discard** still drops them all at once.

Click **Save** to keep the changes for everyone, or **Discard** to return to the dashboard as it was.

### Adding and restoring widgets

**Add widget** opens a drawer listing every widget, grouped as **KPIs**, **Charts**, **Overview**, **My Workspace** and **Admin**. Click one to add it to the dashboard; a KPI tile or a chart opens its configuration first. Some widgets are in the catalogue only and on no built-in dashboard — the [Inventory views](#inventory-views) list, for one. Every built-in widget stays in the catalogue, so a widget removed by mistake — **Recent activity**, say — is restored by adding it again. Widgets that can appear only once on a dashboard are greyed out and marked as already added when they are there.

A widget keeps its own permission wherever it is placed: an Admin widget added to the Overview dashboard is still shown only to users with `admin.users`.

### Configuring a KPI tile

A KPI tile shows either one of the built-in metrics (total cards, data completeness, open todos, and so on) or a figure you define:

- **Card type** (optional): Count only cards of one type, optionally narrowed to a subtype, an approval status, a lifecycle phase or the [filters](#filters) below.
- **Metric**: **Count** of cards, the **Sum** or **Average** of a number, cost or percentage field of that type or of a [measure](#measures), or a **Share** — the narrowed count as a percentage of the same cards without the filters (for example the share of Applications that are approved).
- **A rise is**: **Good** or **Bad** — sets whether an upward trend is shown in green or in red.
- **Sparkline**: draws the tile's last 30 daily values under the number.
- **Secondary figure**: for a narrowed count, shows **of N** (the unfiltered count) or the **share of total** next to the number.

A new KPI tile records its first value the moment the dashboard is saved, so its trend starts the next day. A sum or average of a cost field is shown only to users who may see costs, counts only the cards live in the current fiscal year (the rule the Cost report uses) and names that year under the value. An Initiative's Budget or Actual Cost counts only its PPM lines for that year when it has such lines, as in the [Cost report](reports.md#fiscal-year). The trend of such a tile restarted once with that change (version 2.203.2): history recorded the old way was removed, so the tile shows no trend until a new comparison point has been captured.

Tiles fed by a module report (open risks, overdue risks, compliance score, initiatives at risk, processes without a diagram) are listed in the catalogue when the module is enabled and you hold its permission; they show no trend, because the module reports keep no history.

### Configuring a chart

A chart groups cards by one **dimension** and measures each group with a **metric**:

| Dimension | Groups cards by |
|-----------|-----------------|
| **Card type** | Card type |
| **Subtype** | Subtype of the chosen card type |
| **Approval status** | Approved, pending, broken, rejected |
| **Lifecycle phase** | The current lifecycle phase |
| **Data completeness** | Data-completeness bucket (0–25 %, 25–50 %, …) |
| **Month created** | Month the card was created |
| **A field** | Any single-select or yes/no field of the chosen card type |
| **Each card** | One group per card of the chosen type — a treemap of cost per application, the applications with the most IT components. The largest groups are kept (**Categories shown (at most)**, twenty by default, up to two hundred) and the rest folded into *Other* — or left out of an average or a share, which cannot be summed. When that happens the widget says so under the chart: «Showing the 20 largest cards; 37 more are in Other». Clicking a card opens it |
| **Related card** | The card at the other end of a relation type — Applications per Organization, IT Components per Provider, cost per Business Capability. A card linked to several related cards counts under each; cards with none fall under *None*; the twenty largest groups are kept and the rest folded into *Other* |
| **EOL coverage** | Whether an Application or IT Component has an endoflife.date link, a manual end-of-life date, or neither |
| **Go-live month** / **End-of-life month** | The month the card's active or end-of-life date falls in, over 18 months: six back and eleven ahead — go-lives per month, or an end-of-life calendar |

The dimension menu is grouped: **Card**, **Dates**, **Fields**, **Related cards** and **Health**.

#### Measures

The metric is **Number of cards**, the **Sum** or **Average** of a number, cost or percentage field, or of one of these measures: **relations of a type** on each card (how many IT Components an Application uses) or its **data completeness** score. **Share** shows the narrowed count as a percentage of the unfiltered one, per group. Only the card types you can read are offered, and cost fields only to users who may see costs; a cost counts only the cards live in the current fiscal year, and the chart names that year. An Initiative's Budget or Actual Cost counts only its PPM lines for that year when it has such lines.

#### Filters

Besides an approval status and a lifecycle phase, a chart or KPI can be narrowed to cards that are **orphaned** (no relation at all, and for an organizational unit no parent or child either), **stale** (not updated for 90 days), **without stakeholders**, with a **missing** end-of-life, or that **have** or **lack** a relation of a given type — the same definitions the Inventory filters and the Data Completeness report use.

| Chart | Best for |
|-------|----------|
| **Bar** / **Column** | Comparing groups, horizontally or vertically |
| **Stacked column** | Two dimensions as stacked bars with a legend — card type by lifecycle phase, capability level by approval status |
| **Stacked bars** | The horizontal form of stacked columns, for two dimensions where the first has long names — Applications per organization by lifecycle phase |
| **Line** | A trend over time, such as cards created per month |
| **Area** | A line with the area under it filled — a trend over time, including a KPI's history |
| **Pie** / **Donut** | Shares of a whole |
| **Radar** | Several categories compared on one shape — the average data completeness of each card type; with a second dimension, one shape per value (see below) |
| **Bubble** | The cards of one type placed on two measures, with an optional third for the size of each bubble (see below) |
| **Calendar heatmap** | How many cards were changed on each day of the last three months (see below) |
| **Map** | Where cards are: one dot per city or country, read from a location field — organizations sized by head count, one division at a time (see below) |
| **Gauge** | A rate against a target: a share (the approved Applications), the average data completeness, a percentage field or a compliance score on a 0–100 dial, or a count or sum against a **Target**. Two thresholds (**Warn above**, **Good above**) split the dial into red, amber and green bands, reversed when a rise is bad; two ready-made gauges, **Data completeness** and **Approved applications**, sit in the catalogue |
| **Heatmap** | Two dimensions at once — for example lifecycle phase against approval status; **Show values on the chart** prints the figure in each cell |
| **Treemap** | Shares when there are many groups; **Show values on the chart** prints the figure on each tile |
| **Sankey** | The flow of a relation type between the cards it connects, with a dimension of your choice at each end |

A sankey takes a relation type and groups **each end** on its own: by card type, subtype, approval status, lifecycle phase, data completeness, a field of that end's type, or the **cards themselves** — Organization → Application shows which organizations use which applications, with the twenty largest cards on each end kept and the rest folded into *Other*; the widget says so under the chart when it happens, and **Categories shown (at most)** raises the limit. Clicking a card node opens the card.

A **radar** draws one shape over the values of its dimension, on a shared scale (0–100 for a percentage). **Then by** is optional: with a second dimension it draws one shape per value of it, the six largest at most, each in its own colour with a legend. With fewer than three categories it is drawn as bars instead — a radar over two dimensions as stacked bars. Clicking a radar opens nothing.

A **bubble** chart shows each card of the chosen **Card type** as one bubble, so the card type is required:

- **Horizontal axis (X)** and **Vertical axis (Y)**: the two measures that place the bubble — a number, cost or percentage field, the number of relations of a type, or the data completeness score. A card without a value for either is left out.
- **Bubble size** (optional): a third measure; larger values draw larger bubbles. With none, every bubble is the same size.
- **Color by** (optional): a value each card has once — subtype, approval status, lifecycle phase, data completeness, EOL coverage or a single-select field — with a legend.
- **Bubbles shown (at most)**: the cards with the largest values are kept, 100 by default and up to 500 — by size when there is a size measure, else by the horizontal measure; the widget says how many more are not shown.

Dashed lines mark the middle of each axis (50 on a percentage), cutting the chart into four quadrants — technical against functional fit, cost against data completeness. Hovering a bubble shows the card and its figures; with click-through on, clicking it opens the card. The chart's filters narrow the cards as for any chart. A cost measure is offered only to users who may see costs and counts only the cards live in the current fiscal year, as every cost chart does.

A **calendar heatmap** has one cell per day of the last 92 days, shaded by how many distinct cards were changed that day; the caption under it gives the number of cards changed over the whole period. It is counted from the change history, so a card edited on three different days counts on each of them. A change is the card itself being created, edited, archived or restored, its approval status, its relations, tags, stakeholders or documents; a comment, a to-do or a survey sent about the card does not count. Its one setting is an optional **Card type**; it shows only the cards you may see, and clicking a day opens nothing.

A **map** places the cards of one **Card type** on a world map, one dot per place, read from a text field of the card:

- **Location field**: the text field holding each card's location, written as **City, Country** — `Munich, Germany`, `Chicago, USA`. A country alone (`Germany`), or a spelled-out country after a place the list does not know (`Flaach, Switzerland`), puts the card on that country, drawn fainter; a location naming several cities (`Munich & Berlin, Germany`) uses the first. A US state, Canadian province, Australian state or UK nation can stand in for the country (`Austin, TX`, `London, Ontario`, `Perth, Scotland`); when the last part could mean two countries (`CA` is Canada and California) the city decides, and if it is in neither the card is not placed. A two- or three-letter code the city does not confirm is set aside rather than read as a country, since a canton, Land or province often shares its letters with one: `Genève, GE` is Geneva, not Georgia, and `Milano, MI` is Milan. For the same reason a code after a place the list does not know places nothing (`Satigny, GE`, `Smalltown, US`): the card is counted as not placed until the country is written out. `St.` is read as *Saint* or *Sankt* (`St. Gallen`), and the Chinese, Japanese and Arabic commas separate the parts like the Latin one. A placeholder such as `NA` or `APAC`, or a text longer than 200 characters, is not placed. Places are matched offline against a bundled list of the world's cities of 15,000 inhabitants or more and every country, in English and the common local spellings (`München`, `Köln`), so a map works without an internet connection and nothing is sent out. City positions come from [GeoNames](https://www.geonames.org/), licensed CC BY 4.0. Only card types with a text field can be mapped.
- **Dot size** (optional): a number, cost or percentage field. Cards at the same place share one dot, and its size adds the field up over the cards with **no other placed card beneath them** in their hierarchy — so a division's head count is not counted again on top of its teams'. A team with no value of its own (or, for a cost, none in the current fiscal year) does not hide its division's. With **Number of cards**, a dot is sized by how many cards are there.
- **Only beneath** (optional): pick one card to show it and everything beneath it in its hierarchy. The picker lists the cards as an indented tree, so a team is found under its division. Two maps side by side, each beneath its own division, show where each division sits. The card is stored by its name path (`NexaTech Industries / Sales`) as its hierarchy shows it to you, not by an internal id, so the widget keeps working after a workspace transfer; if the card is renamed or moved, or you may not see it, the widget says so — pick it again. Because the name is saved with the widget, everyone who can open the dashboard can read it, including people who may not see the card itself: do not narrow a widely shared dashboard to a card whose name is confidential.

The map zooms to fit its dots; drag to pan. The mouse wheel keeps scrolling the dashboard and does not zoom the map. Hovering a dot shows the place, its size and the cards there; with click-through on, clicking a dot that holds a single card opens it. Under the map, the widget counts the cards it could not place — hover the count to see the locations it did not recognise — and the cards with no location at all. The chart's filters narrow the cards as for any chart, and a cost size counts only the cards live in the current fiscal year.

Charts can also draw a module report: risks by level or status, compliance scores by regulation, PPM schedule health and BPM maturity are in the catalogue when the module is enabled and you hold its permission. A module report can be drawn as any single-dimension chart, radar and area included, but not as a heatmap, stacked chart, sankey, bubble, calendar heatmap or map. Tags cannot be used as a dimension or filter yet.

Ready-made charts sit in the **Charts** family of the catalogue, each offered when your metamodel has the pieces it needs:

- **Applications per organization**, **End-of-life calendar**, **Stale cards by type** and the **Organization → Application** sankey
- **Applications by TIME model**: a donut of the Applications by TIME model — offered when the Application type has its TIME model field
- **Functional vs technical fit**: a heatmap of the Applications' technical suitability against their functional suitability, with the count in each cell — offered when the Application type has both fields
- **Data completeness by card type**: the radar of the Overview dashboard
- **Cards updated per day**: a calendar heatmap of every card type
- **Organizations on a map**: every organization placed by its location, sized by head count — offered when the Organization type has a text **location** field (and a number **headCount** field for the size)

Turn on click-through to let readers open the [Inventory](inventory.md) or report behind a bar or slice (bar, column, stacked column, stacked bar, line, area, pie, donut and treemap charts, the card nodes of a sankey, the bubbles of a bubble chart and the single-card dots of a map). **Show values on the chart** prints the figure on each bar, column, tile or cell (bar, column, stacked column, stacked bar, treemap and heatmap charts). A preview in the dialog shows the chart as it will appear.

### Managing dashboards

The **⋮** menu next to the tabs acts on the current dashboard:

| Action | What it does |
|--------|--------------|
| **New dashboard** | Creates an empty dashboard, ready to fill with widgets |
| **Duplicate** | Copies the dashboard with all its widgets — a quick start for a variant of a built-in dashboard |
| **Settings** | Name, description, icon and **Access**: the roles allowed to see the dashboard. Leave Access empty to show it to everyone; the built-in Admin dashboard ships with Access set to the roles that may manage users (the admin role on a fresh install). Under the field, the permissions the dashboard's widgets need are listed: a role without them sees nothing there whatever Access says. Users with `admin.dashboards` always see every dashboard |
| **Hide** / **Show** | Removes the dashboard from everyone else's tabs without deleting it |
| **Move left** / **Move right** | Changes the order of the tabs |
| **Reset to default** | Built-in dashboards only: restores the widgets and layout Turbo EA ships with — and, for the Admin dashboard, the roles its Access lists |
| **Delete** | Custom dashboards only: deletes the dashboard for everyone |

Upgrading Turbo EA never overwrites a dashboard you have changed. When a release improves a built-in dashboard, **Reset to default** brings in the new version. A default widget built on a card type or field your metamodel no longer has — Applications by TIME model without the Application type's TIME model field — is left out of the reset.

Every change to a dashboard — created, edited, duplicated, reset or deleted, including which widgets were added or removed — is recorded in the [Audit log](../admin/audit-log.md#administrative-actions). Dashboards travel with a [workspace transfer](../admin/workspace-transfer.md).
