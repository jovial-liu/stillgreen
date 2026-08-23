# stillgreen

**Never hand off stale green tests again.**

`stillgreen` runs a command, fingerprints the Git worktree before and after it, and writes a privacy-conscious receipt. Later, one command tells you whether that green result still belongs to the code in front of you.

![A terminal demo showing a fresh receipt becoming stale after a file changes](demo.svg)

```console
$ npx github:jovial-liu/stillgreen#v1 run -- npm test
✓ green receipt created
  command:      passed
  tree stable:  yes
  fingerprint:  d64242071c63

$ printf '\n// one more edit' >> src/auth.js
$ npx github:jovial-liu/stillgreen#v1 verify
✗ receipt is not valid for this worktree
  current tree matches: no
  drift:
    ~ src/auth.js
```

## Why this exists

An AI agent runs the tests. They pass. The agent makes one last edit and reports “all tests pass.” The statement was true when it was produced, but no longer describes the delivered worktree.

A normal test exit code proves a moment. A CI check usually proves a commit. `stillgreen` answers the local handoff question: **did this command pass on these exact tracked and untracked files, and have they stayed unchanged?**

## Quick start

Node.js 20 or newer and Git are the only requirements. No install is needed:

```bash
# Run any command. Everything after -- is executed directly, without a shell.
npx github:jovial-liu/stillgreen#v1 run -- npm test

# Verify the default receipt later.
npx github:jovial-liu/stillgreen#v1 verify

# Machine-readable verification for scripts and agents.
npx github:jovial-liu/stillgreen#v1 verify --format json
```

The default receipt is `.stillgreen/last.json`. Add `.stillgreen/` to `.gitignore` if your repository does not already ignore it.

Use a custom path when the receipt itself is the handoff artifact:

```bash
stillgreen run --out artifacts/test-receipt.json -- npm test
stillgreen verify artifacts/test-receipt.json
```

`stillgreen` automatically excludes that receipt file from its own fingerprint, so writing the proof does not make the proof stale.

## What the receipt proves

For each tracked or untracked non-ignored path, `stillgreen` records the path, file type, executable mode, size, and SHA-256 content digest. The receipt also contains:

- the command as an argument array, never a shell string;
- exit code, signal, and duration;
- byte counts and SHA-256 digests of stdout and stderr;
- fingerprints from immediately before and after execution;
- the Git HEAD before and after, for context;
- an integrity digest over the receipt itself.

The command's output content is **not** stored. It is streamed to your terminal and hashed, which reduces the chance of putting secrets or user data into a shareable artifact.

A receipt is valid only when all four checks pass:

| Check | Meaning |
| --- | --- |
| Command passed | The process exited with code 0 and no signal. |
| Tree stayed stable | The before and after fingerprints match. |
| Receipt has integrity | Its structured content still matches its digest. |
| Tree is still fresh | The current fingerprint matches the tested fingerprint. |

## Designed for agent handoffs

Put this in the final verification step of an agent workflow:

```bash
npx github:jovial-liu/stillgreen#v1 run -- npm run check
```

Then require `stillgreen verify --format json` to return exit code 0 before the agent claims completion. See [the agent handoff recipe](docs/agent-handoff.md) for a copy-paste policy and artifact example.

## Scope and trust boundary

`stillgreen` is deliberately small and honest about what it does not prove:

- Ignored files, environment variables, installed dependencies, external services, and machine state are outside the default fingerprint.
- A submodule entry is represented by its checked-out commit, not every file inside the submodule.
- The receipt is self-checksummed but **unsigned**. It detects accidental edits and ordinary staleness; it is not remote attestation and cannot stop a malicious author from fabricating a new receipt.
- Fingerprinting is not an atomic filesystem snapshot. A before/after mismatch catches normal edits during a run, but adversarial concurrent mutation is outside the threat model.

This makes `stillgreen` useful evidence for collaborative development—not a substitute for trusted CI, code review, or cryptographic build provenance.

## CLI

```text
stillgreen run [--out FILE] [--quiet] -- COMMAND [ARGS...]
stillgreen verify [FILE] [--format text|json]
stillgreen --version
```

- `run` returns the command's non-zero exit code. If the command passes but changes the worktree, it returns 1.
- `verify` returns 0 only for a passing, stable, intact, and currently fresh receipt.
- `--quiet` suppresses command output while still hashing it.

The receipt format is versioned and documented by [`schema/receipt.schema.json`](schema/receipt.schema.json).

## Development

```bash
git clone https://github.com/jovial-liu/stillgreen.git
cd stillgreen
npm test
npm run check
```

`stillgreen` has no runtime dependencies. Contributions are welcome—start with [CONTRIBUTING.md](CONTRIBUTING.md), and report security issues using [SECURITY.md](SECURITY.md).

## License

MIT
