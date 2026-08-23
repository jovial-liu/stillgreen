import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { compareManifests, fingerprintWorktree, readHead } from "./git.mjs";
import { hashObject } from "./hash.mjs";

export const VERSION = "0.1.0";

function relativeOutputExclusion(root, outputPath) {
  const relative = path.relative(root, path.resolve(outputPath)).split(path.sep).join("/");
  if (!relative || relative === ".." || relative.startsWith("../")) return null;
  return relative;
}

async function execute(argv, cwd, echo) {
  const stdoutHash = createHash("sha256");
  const stderrHash = createHash("sha256");
  let stdoutBytes = 0;
  let stderrBytes = 0;
  const started = process.hrtime.bigint();
  const outcome = await new Promise((resolve, reject) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, shell: false, stdio: ["inherit", "pipe", "pipe"] });
    child.on("error", reject);
    child.stdout.on("data", (chunk) => {
      stdoutBytes += chunk.length;
      stdoutHash.update(chunk);
      if (echo) process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderrBytes += chunk.length;
      stderrHash.update(chunk);
      if (echo) process.stderr.write(chunk);
    });
    child.on("close", (exitCode, signal) => resolve({ exitCode, signal }));
  });
  const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
  return {
    ...outcome,
    durationMs: Math.round(durationMs * 100) / 100,
    stdout: { bytes: stdoutBytes, sha256: stdoutHash.digest("hex") },
    stderr: { bytes: stderrBytes, sha256: stderrHash.digest("hex") },
  };
}

export function receiptIntegrity(receipt) {
  const { integrity: _ignored, ...payload } = receipt;
  return hashObject(payload);
}

export async function writeReceipt(filename, receipt) {
  await mkdir(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  await rename(temporary, filename);
}

export async function createReceipt({ root, cwd, argv, outputPath, echo = true }) {
  const outputExclusion = relativeOutputExclusion(root, outputPath);
  const excludedPaths = [".stillgreen", ...(outputExclusion ? [outputExclusion] : [])];
  const startedAt = new Date().toISOString();
  const headBefore = await readHead(root);
  const before = await fingerprintWorktree(root, { excludedPaths });
  const result = await execute(argv, cwd, echo);
  const after = await fingerprintWorktree(root, { excludedPaths });
  const headAfter = await readHead(root);
  const stable = before.fingerprint === after.fingerprint;
  const passed = result.exitCode === 0 && result.signal === null;
  const receipt = {
    schemaVersion: 1,
    tool: { name: "stillgreen", version: VERSION },
    createdAt: new Date().toISOString(),
    startedAt,
    repository: {
      name: path.basename(root),
      headBefore,
      headAfter,
      cwd: path.relative(root, cwd).split(path.sep).join("/") || ".",
    },
    policy: {
      algorithm: "sha256",
      scope: "tracked-and-untracked-nonignored-files",
      excludedPaths: [...new Set(excludedPaths)].sort(),
      authenticity: "unsigned",
    },
    command: { argv },
    result: { ...result, passed },
    snapshots: { before, after },
    validAtCreation: passed && stable,
  };
  receipt.integrity = { algorithm: "sha256", digest: receiptIntegrity(receipt) };
  await writeReceipt(outputPath, receipt);
  return receipt;
}

export async function loadReceipt(filename) {
  return JSON.parse(await readFile(filename, "utf8"));
}

export async function verifyReceipt({ receipt, root }) {
  const integrity = receipt.integrity?.digest === receiptIntegrity(receipt);
  const current = await fingerprintWorktree(root, {
    excludedPaths: receipt.policy?.excludedPaths ?? [".stillgreen"],
  });
  const expected = receipt.snapshots?.after;
  const fresh = Boolean(expected?.fingerprint) && expected.fingerprint === current.fingerprint;
  const drift = compareManifests(expected?.files, current.files);
  return {
    valid: integrity && receipt.validAtCreation === true && fresh,
    integrity,
    passed: receipt.result?.passed === true,
    stableAtCreation: receipt.snapshots?.before?.fingerprint === expected?.fingerprint,
    fresh,
    expectedFingerprint: expected?.fingerprint ?? null,
    currentFingerprint: current.fingerprint,
    drift,
  };
}
