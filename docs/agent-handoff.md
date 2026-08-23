# Agent handoff recipe

Use `stillgreen` as the last command before an agent says that work is complete.

## Suggested policy

```text
Before claiming completion, run:

  npx github:jovial-liu/stillgreen#v1 run -- npm run check

Do not edit tracked or untracked non-ignored files after this command. If an edit is
necessary, run the command again. In the final handoff, report the 12-character
fingerprint and the receipt path. A reviewer may run `stillgreen verify` to confirm
that the result still matches the worktree.
```

Replace `npm run check` with the repository's real validation command. Because arguments after `--` are passed directly to the child process, shell syntax such as pipes and redirects is not interpreted. If a shell pipeline is genuinely required, invoke the shell explicitly and keep the command static:

```bash
stillgreen run -- sh -c 'npm test && npm run lint'
```

Do not interpolate untrusted issue text, branch names, or pull-request fields into a shell command.

## Reviewer flow

```bash
stillgreen verify
echo $?  # 0 means the receipt is currently valid
```

For automation:

```bash
stillgreen verify --format json > verification.json
```

The JSON report includes `valid`, the expected and current fingerprints, and added, removed, or changed paths. It does not expose file contents or command output.
