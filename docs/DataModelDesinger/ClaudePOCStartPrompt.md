# Claude prompt — start the approved POC

Copy and paste the following prompt into Claude:

```text
Read docs/DataModelDesinger/promoteDATA.md, all five documents it references, and the applicable AGENTS.md and repository rules.

The isolated POC is explicitly approved in promoteDATA.md. Start the authorized work on the DataModel branch without asking for that approval again. Safely create or reuse an isolated worktree, preserve existing work, and use synthetic data with separate ports, database and volumes.

Revalidate the findings, then implement and test the bounded POC. Do not stop at presenting a plan. Follow the recorded scope and ask before installing new dependencies. Do not modify the existing running application's data, metamodel or configuration.

Stop at the POC evidence review gate and present measured performance, test results, architectural conclusions and an updated recommendation. Production implementation, production migrations, merging, pushing and deployment require separate approval.
```
