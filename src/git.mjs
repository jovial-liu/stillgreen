import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readlink } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { hashObject, sha256 } from "./hash.mjs";

const execFileAsync = promisify(execFile);

async function git(args, cwd, encoding = "utf8") {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    encoding,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

export async function findGitRoot(cwd = process.cwd()) {
  try {
    return (await git(["rev-parse", "--show-toplevel"], cwd)).trim();
  } catch {
    throw new Error("stillgreen must run inside a Git worktree");
  }
}

export async function readHead(root) {
  try {
    return (await git(["rev-parse", "HEAD"], root)).trim();
  } catch {
    return null;
  }
}

async function hashFile(filename) {
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(filename)) {
    size += chunk.length;
    hash.update(chunk);
  }
  return { sha256: hash.digest("hex"), size };
}

async function inspectEntry(root, relativePath) {
  const absolutePath = path.join(root, relativePath);
  try {
    const stat = await lstat(absolutePath);
    if (stat.isSymbolicLink()) {
      const target = await readlink(absolutePath);
      return {
        path: relativePath,
        type: "symlink",
        mode: "120000",
        size: Buffer.byteLength(target),
        sha256: sha256(target),
      };
    }
    if (stat.isFile()) {
      const content = await hashFile(absolutePath);
      return {
        path: relativePath,
        type: "file",
        mode: stat.mode & 0o111 ? "100755" : "100644",
        ...content,
      };
    }
    if (stat.isDirectory()) {
      let revision = "unavailable";
      try {
        revision = (await git(["-C", absolutePath, "rev-parse", "HEAD"], root)).trim();
      } catch {}
      return {
        path: relativePath,
        type: "gitlink",
        mode: "160000",
        size: Buffer.byteLength(revision),
        sha256: sha256(revision),
      };
    }
    return {
      path: relativePath,
      type: "special",
      mode: (stat.mode & 0o777).toString(8),
      size: stat.size,
      sha256: sha256(`${stat.mode}:${stat.size}`),
    };
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return { path: relativePath, type: "missing", mode: null, size: 0, sha256: null };
  }
}

function isExcluded(relativePath, excludedPaths) {
  return excludedPaths.some((candidate) =>
    relativePath === candidate || relativePath.startsWith(`${candidate}/`),
  );
}

export async function fingerprintWorktree(root, options = {}) {
  const excludedPaths = [...new Set(options.excludedPaths ?? [".stillgreen"])].sort();
  const output = await git(
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    root,
    "buffer",
  );
  const paths = [...new Set(output.toString("utf8").split("\0").filter(Boolean))]
    .filter((entry) => !isExcluded(entry, excludedPaths))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const files = [];
  for (const relativePath of paths) files.push(await inspectEntry(root, relativePath));
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const fingerprint = hashObject({ schemaVersion: 1, files });
  return { fingerprint, fileCount: files.length, totalBytes, files };
}

export function compareManifests(expected = [], current = []) {
  const before = new Map(expected.map((entry) => [entry.path, entry]));
  const after = new Map(current.map((entry) => [entry.path, entry]));
  const added = [];
  const removed = [];
  const changed = [];
  for (const [name, entry] of after) {
    if (!before.has(name)) added.push(name);
    else if (hashObject(before.get(name)) !== hashObject(entry)) changed.push(name);
  }
  for (const name of before.keys()) if (!after.has(name)) removed.push(name);
  return { added, removed, changed };
}
