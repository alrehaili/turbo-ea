# Application Rationalization

**Governance → App Rationalization** (`/rationalization`) is the one place to review the application portfolio and decide what happens to each application, using the TIME model: *Tolerate*, *Invest*, *Migrate* or *Eliminate*.

## Who can do what

| Permission | Allows |
|---|---|
| `rationalization.view` | See the portfolio, the assessments and their history |
| `rationalization.manage` | Create assessments, add applications and decide |

Amounts also need **`costs.view`**, or the right to see the costs of that card. Without it an amount shows as *Not visible to you*, never as 0. Completing an assessment also needs the right to edit the cards it decides about.

## Portfolio

This tab is available when the workspace uses the GovOrg metamodel. It lists every application with:

- its **business fit**, **technical fit**, annual cost and cost basis, all read from its card;
- the **number of users**. When nobody recorded it, the list says so. 0 means no users;
- the **proposal** that follows from the fit scores. You can change what counts as low and high. A proposal is not a decision;
- the **decision recorded** on the card, and whether it differs from the proposal;
- the open assessments it is part of. Select **Add to assessment** to have it reviewed.

**Export** saves the list to Excel.

## Assessments

An assessment is one review of a set of applications.

1. Select **New assessment**, and give it a name, a description and, if you have one, a savings target.
2. Select **Add application**, or use **Add to assessment** on the Portfolio tab. An application can be in an assessment only once.
3. Choose the decision on each application. Select **Edit** to add its successor, the initiative that delivers the change, the planned savings, the progress and the rationale.
4. Select **Complete** when the review is finished.

You can search, filter by decision, sort by a column and export the table to Excel.

### Where the cost comes from

The annual cost is not entered here. It is read from the application's card, together with its basis (actual, estimated or budgeted), so there is one place to keep it. To correct it, open the card. When an assessment is closed, it keeps the cost of that day.

### What completing does

- Each decision is written to the TIME field of its application's card. An application left *Undecided* is not changed.
- An approved card whose decision changes needs approval again.
- The assessment is locked. **Reopen** it to change something.

If you may not edit one of the cards, nothing is completed, and the message names the card.

### History, archiving and deleting

**History** shows who changed what, and when. The text of a rationale or a note is not repeated there.

A draft or an empty assessment can be deleted by the person who created it or by an administrator. Any other assessment is kept as a record: archive it instead. A decision that a benefit in the [Benefits Register](benefits.md) is based on cannot be deleted.
