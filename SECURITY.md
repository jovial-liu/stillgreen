# Security policy

## Supported versions

The latest release receives security fixes.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting for this repository. Do not open a public issue for a vulnerability that could expose command arguments, filesystem metadata, or receipt verification weaknesses.

Include a minimal reproduction, affected version, and expected impact. You should receive an initial response within seven days.

## Trust model

`stillgreen` executes only the command explicitly placed after `--`, using direct process arguments and no implicit shell. A receipt is unsigned and is not remote attestation. Treat command arguments and file paths in a receipt as potentially sensitive metadata before sharing it.
