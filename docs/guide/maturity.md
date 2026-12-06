# EA Maturity Self-Assessment

The **EA Maturity** page (**Governance → EA Maturity**, `/maturity`) records dated self-assessments of the architecture practice against the maturity dimensions an administrator maintains. The built-in dimensions are the eight domains of DGA's *Enterprise Architecture Establishment for Government Entities*. Each dimension gets a current level and a target level on the fixed 1–5 scale.

## Who can do what

| Permission | Allows |
|---|---|
| `maturity.view` | See the overview, the assessments and their history |
| `maturity.manage` | Create assessments, set levels, submit, return or re-open them, manage the dimension catalogue |
| `governance.approve_step` | Approve a submitted assessment |

## Levels and coverage

A level of **0 means not yet assessed**. It is not a score: the scale runs from 1 to 5, so a dimension at 0 is left out of the overall score instead of pulling it down.

Next to the score, every assessment shows its **coverage**: how many of its dimensions have a level. While some dimensions are still at 0, the score covers only the assessed ones. The overview then marks the result as *Partial* and shows no accreditation reading, so a partly scored assessment is never read as a full result.

The overall score is the weighted average level as a share of level 5: 60% is an average level of 3.0. When coverage is complete, the overview compares that average with DGA's accreditation level 3. This is a self-assessment reading only: accreditation is granted by DGA, not by this score.

## The assessment lifecycle

An assessment moves **Draft → Submitted → Approved**:

- **Draft**: the only state in which levels, targets, title, date and notes can change.
- **Submitted**: locked for review. A manager can return it to draft, or an approver can approve it.
- **Approved**: locked. Every dimension must have a level before an assessment can be approved. The person who created it cannot approve it.

To change an approved assessment, **Re-open** it with a reason of at least ten characters. This revokes the approval and returns the assessment to draft; it must then be submitted and approved again. An approved assessment cannot be deleted; re-open it first.

Each move is recorded in the assessment's **History**: who moved it, when, and the reason for a re-open. A re-opened approval therefore stays on record. Assessments approved before this history existed show no entries.

## Automated suggestions

When a draft is opened, each dimension can show a **suggested level** derived from the repository, with the evidence behind it. A suggestion is advisory: the assessor always confirms the level.
