#!/usr/bin/env node
import path from "node:path";
import { findGitRoot } from "./git.mjs";
import { VERSION, createReceipt, loadReceipt, verifyReceipt } from "./receipt.mjs";

const HELP = `stillgreen ${VERSION}

Prove that a command passed on the exact Git worktree you still have.

Usage:
  stillgreen run [--out FILE] [--quiet] -- COMMAND [ARGS...]
  stillgreen verify [FILE] [--format text|json]
  stillgreen --version

Defaults:
  FILE  <git-root>/.stillgreen/last.json
`;

function fail(message, code = 2) {
  console.error(`stillgreen: ${message}`);
  process.exitCode = code;
}

function short(hash) {
  return hash ? hash.slice(0, 12) : "none";
}

function parseRun(args) {
  let outputPath = null;
  let echo = true;
  let index = 0;
  for (; index < args.length; index += 1) {
    const value = args[index];
    if (value === "--") return { outputPath, echo, argv: args.slice(index + 1) };
    if (value === "--quiet") echo = false;
    else if (value === "--out") outputPath = args[++index];
    else throw new Error(`unknown run option: ${value} (put the command after --)`);
  }
  return { outputPath, echo, argv: [] };
}

function parseVerify(args) {
  let filename = null;
  let format = "text";
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--format") format = args[++index];
    else if (!filename) filename = args[index];
    else throw new Error(`unexpected argument: ${args[index]}`);
  }
  if (!["text", "json"].includes(format)) throw new Error("format must be text or json");
  return { filename, format };
}

function printVerification(result) {
  const mark = result.valid ? "✓" : "✗";
  console.log(`${mark} ${result.valid ? "still green" : "receipt is not valid for this worktree"}`);
  console.log(`  command passed:       ${result.passed ? "yes" : "no"}`);
  console.log(`  stable when tested:   ${result.stableAtCreation ? "yes" : "no"}`);
  console.log(`  receipt integrity:    ${result.integrity ? "ok" : "failed"}`);
  console.log(`  current tree matches: ${result.fresh ? "yes" : "no"}`);
  console.log(`  fingerprint:          ${short(result.currentFingerprint)}`);
  const drift = [
    ...result.drift.added.map((name) => `+ ${name}`),
    ...result.drift.removed.map((name) => `- ${name}`),
    ...result.drift.changed.map((name) => `~ ${name}`),
  ];
  if (drift.length) {
    console.log("  drift:");
    for (const line of drift.slice(0, 20)) console.log(`    ${line}`);
    if (drift.length > 20) console.log(`    … ${drift.length - 20} more`);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || command === "-h" || command === "help") {
    console.log(HELP);
    return;
  }
  if (command === "--version" || command === "-v") {
    console.log(VERSION);
    return;
  }
  const cwd = process.cwd();
  const root = await findGitRoot(cwd);
  if (command === "run") {
    const parsed = parseRun(args);
    if (!parsed.argv.length) throw new Error("missing command after --");
    const outputPath = path.resolve(parsed.outputPath ?? path.join(root, ".stillgreen", "last.json"));
    const receipt = await createReceipt({ root, cwd, argv: parsed.argv, outputPath, echo: parsed.echo });
    const stable = receipt.snapshots.before.fingerprint === receipt.snapshots.after.fingerprint;
    console.log(`\n${receipt.validAtCreation ? "✓ green receipt created" : "✗ no valid green receipt"}`);
    console.log(`  command:      ${receipt.result.passed ? "passed" : "failed"}`);
    console.log(`  tree stable:  ${stable ? "yes" : "no"}`);
    console.log(`  fingerprint:  ${short(receipt.snapshots.after.fingerprint)}`);
    console.log(`  receipt:      ${outputPath}`);
    if (!receipt.result.passed) {
      process.exitCode = Number.isInteger(receipt.result.exitCode) && receipt.result.exitCode > 0
        ? Math.min(receipt.result.exitCode, 125)
        : 1;
    } else if (!stable) process.exitCode = 1;
    return;
  }
  if (command === "verify") {
    const parsed = parseVerify(args);
    const filename = path.resolve(parsed.filename ?? path.join(root, ".stillgreen", "last.json"));
    const receipt = await loadReceipt(filename);
    const result = await verifyReceipt({ receipt, root });
    if (parsed.format === "json") console.log(JSON.stringify(result, null, 2));
    else printVerification(result);
    if (!result.valid) process.exitCode = 1;
    return;
  }
  throw new Error(`unknown command: ${command}`);
}

main().catch((error) => fail(error.message));
