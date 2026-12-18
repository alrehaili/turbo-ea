#!/usr/bin/env node
// Explicit affected test files only. A passing file is reused only for identical dependency inputs.
import ts from "typescript";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, existsSync, readdirSync, mkdirSync, appendFileSync } from "node:fs";
import { resolve, relative, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";

export const isTestPath = (file) => /^(src|scripts)\/.+\.test\.tsx?$/.test(file) && !file.split("/").includes("..");
export const fingerprint = (inputs, runtime) => createHash("sha256").update(JSON.stringify({ runtime, inputs: Object.entries(inputs).sort(([a], [b]) => a.localeCompare(b)) })).digest("hex");
// Tag recorded digests so paths such as auth.json cannot resemble API keys.
// Fingerprints still use the raw manifest, preserving existing reuse decisions.
export const manifestForLog = (inputs) => Object.fromEntries(Object.entries(inputs).map(([path, digest]) => [path, /^[a-f0-9]{64}$/.test(digest) ? `sha256:${digest}` : digest]));
export function latestPassed(records, test, hash) {
  const last = records.findLast((r) => r.test === test && r.fingerprint === hash);
  return last?.status === "passed" ? last : undefined;
}

function main() {
  const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const root = resolve(frontend, "..");
  const tests = process.argv.slice(2).map((file) => file.replaceAll("\\", "/"));
  if (tests[0] === "--self-test") {
    const file = join(frontend, "scripts/affected-test-log.test.mjs");
    const log = join(root, "dev/test-log/data-model-ui.jsonl");
    const runtime = { node: process.version, platform: process.platform, arch: process.arch };
    const inputs = Object.fromEntries([fileURLToPath(import.meta.url), file, join(frontend, "package-lock.json")].map((p) => [relative(root, p).replaceAll("\\", "/"), createHash("sha256").update(readFileSync(p)).digest("hex")]));
    const key = fingerprint(inputs, runtime), test = "scripts/affected-test-log.test.mjs";
    const records = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse) : [];
    const prior = latestPassed(records, test, key);
    const result = prior ? null : spawnSync(process.execPath, ["--test", file], { cwd: frontend, stdio: "inherit" });
    mkdirSync(dirname(log), { recursive: true });
    appendFileSync(log, JSON.stringify({ timestamp: new Date().toISOString(), commit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(), test, fingerprint: key, inputs: manifestForLog(inputs), runtime, runId: randomUUID(), status: prior || result?.status === 0 ? "passed" : "failed", execution: prior ? "reused" : "ran", ...(prior ? { reusedRunId: prior.runId } : {}), command: ["node", "--test", test] }) + "\n");
    if (prior) console.log(`REUSED ${test} (${prior.runId})`);
    process.exitCode = prior ? 0 : result?.status ?? 1;
    return;
  }
  if (!tests.length || tests.some((p) => !isTestPath(p) || !existsSync(resolve(frontend, p)))) throw new Error("Provide explicit existing frontend-relative .test.ts/.test.tsx files; full-suite runs are not supported.");
  const log = join(root, "dev/test-log/data-model-ui.jsonl");
  const records = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  const config = ts.readConfigFile(join(frontend, "tsconfig.json"), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  const options = ts.parseJsonConfigFileContent(config.config, ts.sys, frontend).options;
  const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
  const shared = readdirSync(frontend).filter((f) => /^(package.*\.json|(?:vite|vitest).*\.ts|tsconfig.*\.json)$/.test(f)).map((f) => join(frontend, f));
  shared.push(join(root, "VERSION"), fileURLToPath(import.meta.url), join(frontend, "src/test/setup.ts"));
  function inputsFor(test) {
    const inputs = {};
    function visit(file) {
      file = resolve(file);
      const key = relative(root, file).replaceAll("\\", "/");
      if (key in inputs || !existsSync(file) || file.includes(`${join("node_modules", "")}`) || key.startsWith("../")) return;
      inputs[key] = hash(file);
      if (!/\.[cm]?[jt]sx?$/.test(file)) return;
      const source = readFileSync(file, "utf8");
      if (/import\.meta\.glob|\b(?:readFileSync|readFile)\s*\(/.test(source) && !shared.includes(file)) {
        // File-reading tests cannot be cached safely with an import graph.
        inputs["uncacheable-source-scan"] = randomUUID();
      }
      for (const imp of ts.preProcessFile(source, true, true).importedFiles) {
        const found = ts.resolveModuleName(imp.fileName, file, options, ts.sys).resolvedModule;
        if (found && !found.isExternalLibraryImport) visit(found.resolvedFileName);
        else if (imp.fileName.startsWith(".")) {
          const asset = resolve(dirname(file), imp.fileName.split("?")[0]);
          if (existsSync(asset)) visit(asset);
        }
      }
    }
    for (const file of [...shared, resolve(frontend, test)]) visit(file);
    return inputs;
  }
  const runtime = { node: process.version, platform: process.platform, arch: process.arch, nodeOptions: process.env.NODE_OPTIONS ?? "", tz: process.env.TZ ?? "", lang: process.env.LANG ?? "" };
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const pending = [];
  const now = () => new Date().toISOString();
  function record(entry) { mkdirSync(dirname(log), { recursive: true }); appendFileSync(log, JSON.stringify({ timestamp: now(), commit, runtime, ...entry, inputs: manifestForLog(entry.inputs) }) + "\n"); }
  for (const test of [...new Set(tests)]) {
    const inputs = inputsFor(test), key = fingerprint(inputs, runtime);
    const prior = latestPassed(records, test, key);
    if (prior) {
      console.log(`REUSED ${test} (${prior.runId})`);
      record({ test, fingerprint: key, inputs, runId: randomUUID(), status: "passed", execution: "reused", reusedRunId: prior.runId });
    } else pending.push({ test, fingerprint: key, inputs });
  }
  if (!pending.length) return;
  const report = join(tmpdir(), `turbo-ea-affected-${randomUUID()}.json`);
  const args = [join(frontend, "node_modules/vitest/vitest.mjs"), "run", ...pending.map((p) => p.test), "--maxWorkers=2", "--reporter=json", `--outputFile=${report}`];
  console.log(`RUN ${pending.map((p) => p.test).join(", ")}`);
  const started = now();
  const result = spawnSync(process.execPath, args, { cwd: frontend, stdio: "inherit", env: process.env });
  const output = existsSync(report) ? JSON.parse(readFileSync(report, "utf8")) : null;
  for (const item of pending) {
    const testResult = output?.testResults?.find((r) => resolve(r.name) === resolve(frontend, item.test));
    const status = testResult?.status === "passed" && (result.status === 0 || output?.numFailedTests > 0) ? "passed" : "failed";
    record({ ...item, runId: randomUUID(), status, execution: "ran", started, command: ["node", "node_modules/vitest/vitest.mjs", "run", item.test, "--maxWorkers=2", "--reporter=json"], assertions: testResult?.assertionResults?.length ?? 0, failures: testResult?.assertionResults?.filter((r) => r.status === "failed").map((r) => r.fullName) ?? [], reportStatus: output?.success ?? false });
    console.log(`${status.toUpperCase()} ${item.test} (${testResult?.assertionResults?.length ?? 0} tests)`);
  }
  process.exitCode = result.status ?? 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
