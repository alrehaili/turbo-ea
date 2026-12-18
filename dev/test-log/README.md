# Data-model UI test log

`data-model-ui.jsonl` is an append-only record of affected checks. Keep it across changes and commits.

From `frontend/` (PowerShell):

```powershell
$env:NODE_OPTIONS='--no-experimental-webstorage'
node scripts/affected-test-log.mjs --self-test
node scripts/affected-test-log.mjs src/features/data-models/conceptual/ConceptualWorkspaceBody.test.tsx src/features/data-models/conceptual/conceptualProjection.test.ts src/features/data-models/conceptual/ConceptualNodes.test.tsx
```

Pass only test files affected by the current changes. The runner does not accept a full-suite request. Each executed result records a UTC timestamp, commit, exact input hashes, runtime, command, result and assertion count. Reuse events reference the prior successful result rather than claiming new assertions executed. Successful checks are reused when their fingerprint matches the latest result for those inputs. Reuse events identify the prior run; failures are never reused.

Inputs include the test's transitive local imports (TypeScript resolution, including aliases), global test setup/imports, frontend dependency lock/config files, VERSION, Node/platform/options and the runner itself. File-reading/glob source checks with dependencies outside the import graph are deliberately not cached. Add non-imported fixture dependencies to the runner before relying on caching such tests. Dependency hashing is conservative: a shared setup or dependency change can invalidate several checks. Tests are not rerun merely because the commit id changed.

Full suites remain reserved for explicit requests or required CI gates. Builds, lint, and live UI reviews are separate validation steps, not cached test passes. The JSONL log records actual executions and explicit reuse; it never treats a previous unrecorded manual run as evidence.

New manifest entries prefix file digests with `sha256:` to distinguish checksums from credentials in secret scans. Fingerprints continue to use raw digest inputs, so encoding does not alter cache identity. Historical checksum values were normalized once to the same tagged representation during PR #27 CI remediation. Run IDs, results, timestamps, commands and cache fingerprints were preserved; no secret-scan exceptions are needed.
