import { test } from "node:test";
import assert from "node:assert/strict";
import { fingerprint, latestPassed, isTestPath } from "./affected-test-log.mjs";
test("fingerprint covers dependency contents and runtime but ignores key order", () => {
  const a = fingerprint({ source: "a", test: "b" }, { node: "v20" });
  assert.equal(a, fingerprint({ test: "b", source: "a" }, { node: "v20" }));
  assert.notEqual(a, fingerprint({ source: "changed", test: "b" }, { node: "v20" }));
  assert.notEqual(a, fingerprint({ source: "a", test: "b" }, { node: "v22" }));
});
test("only the latest matching successful result is reusable", () => {
  const records = [{ test: "a", fingerprint: "x", status: "passed" }, { test: "a", fingerprint: "y", status: "failed" }];
  assert.equal(latestPassed(records, "a", "x"), records[0]);
  assert.equal(latestPassed(records, "b", "x"), undefined);
  assert.equal(latestPassed(records, "a", "y"), undefined);
  assert.equal(latestPassed([...records, { test: "a", fingerprint: "x", status: "failed" }], "a", "x"), undefined);
});

test("only explicit test paths within frontend source/script directories are accepted", () => {
  assert.equal(isTestPath("src/features/model.test.tsx"), true);
  assert.equal(isTestPath("scripts/check.test.ts"), true);
  for (const path of ["src", "../../external.test.ts", "src/../../external.test.ts", "/tmp/external.test.ts", "src/file.ts"]) assert.equal(isTestPath(path), false);
});
