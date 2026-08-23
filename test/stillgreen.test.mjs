import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { fingerprintWorktree } from "../src/git.mjs";
import { loadReceipt, receiptIntegrity, verifyReceipt } from "../src/receipt.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(projectRoot, "src", "cli.mjs");

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "stillgreen-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
  execFileSync("git", ["config", "user.name", "Still Green Test"], { cwd: root });
  await writeFile(path.join(root, "app.js"), "export const answer = 42;\n");
  await writeFile(path.join(root, ".gitignore"), ".stillgreen/\nignored.log\n");
  execFileSync("git", ["add", "."], { cwd: root });
  execFileSync("git", ["commit", "-qm", "fixture"], { cwd: root });
  return root;
}

function run(root, args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });
}

test("fingerprint is deterministic and ignores ignored files", async () => {
  const root = await fixture();
  const first = await fingerprintWorktree(root);
  await writeFile(path.join(root, "ignored.log"), "secret output\n");
  await mkdir(path.join(root, ".stillgreen"));
  await writeFile(path.join(root, ".stillgreen", "scratch"), "metadata\n");
  const second = await fingerprintWorktree(root);
  assert.equal(first.fingerprint, second.fingerprint);
  assert.equal(first.fileCount, 2);
});

test("creates and verifies a fresh passing receipt", async () => {
  const root = await fixture();
  const result = run(root, ["run", "--quiet", "--", process.execPath, "-e", "console.log('ok')"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /green receipt created/);
  const receipt = await loadReceipt(path.join(root, ".stillgreen", "last.json"));
  assert.equal(receipt.validAtCreation, true);
  assert.equal(receipt.result.stdout.bytes, 3);
  assert.equal(receipt.integrity.digest, receiptIntegrity(receipt));
  const verified = run(root, ["verify", "--format", "json"]);
  assert.equal(verified.status, 0, verified.stderr);
  assert.equal(JSON.parse(verified.stdout).valid, true);
});

test("reports tracked and untracked drift after the test", async () => {
  const root = await fixture();
  assert.equal(run(root, ["run", "--quiet", "--", process.execPath, "-e", ""]).status, 0);
  await writeFile(path.join(root, "app.js"), "export const answer = 43;\n");
  await writeFile(path.join(root, "new.txt"), "new\n");
  const result = run(root, ["verify", "--format", "json"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.fresh, false);
  assert.deepEqual(report.drift.added, ["new.txt"]);
  assert.deepEqual(report.drift.changed, ["app.js"]);
});

test("rejects a passing command that changes the worktree", async () => {
  const root = await fixture();
  const script = "require('fs').writeFileSync('app.js', 'changed\\n')";
  const result = run(root, ["run", "--quiet", "--", process.execPath, "-e", script]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /no valid green receipt/);
  const receipt = await loadReceipt(path.join(root, ".stillgreen", "last.json"));
  assert.equal(receipt.result.passed, true);
  assert.equal(receipt.validAtCreation, false);
});

test("preserves the failing command exit code and still writes evidence", async () => {
  const root = await fixture();
  const result = run(root, ["run", "--quiet", "--", process.execPath, "-e", "process.exit(7)"]);
  assert.equal(result.status, 7);
  const receipt = await loadReceipt(path.join(root, ".stillgreen", "last.json"));
  assert.equal(receipt.result.exitCode, 7);
  assert.equal(receipt.validAtCreation, false);
});

test("detects receipt tampering", async () => {
  const root = await fixture();
  run(root, ["run", "--quiet", "--", process.execPath, "-e", ""]);
  const filename = path.join(root, ".stillgreen", "last.json");
  const receipt = JSON.parse(await readFile(filename, "utf8"));
  receipt.result.passed = false;
  await writeFile(filename, JSON.stringify(receipt));
  const report = await verifyReceipt({ receipt, root });
  assert.equal(report.integrity, false);
  assert.equal(report.valid, false);
});

test("supports a receipt path inside the worktree without self-invalidating", async () => {
  const root = await fixture();
  const result = run(root, ["run", "--quiet", "--out", "proof.json", "--", process.execPath, "-e", ""]);
  assert.equal(result.status, 0, result.stderr);
  const verified = run(root, ["verify", "proof.json", "--format", "json"]);
  assert.equal(verified.status, 0, verified.stderr);
});
