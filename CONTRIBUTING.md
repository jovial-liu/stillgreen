# Contributing

Thanks for helping make test handoffs more trustworthy.

## Development

1. Fork and clone the repository.
2. Use Node.js 20 or newer.
3. Create a focused branch.
4. Run `npm run check` before opening a pull request.

Changes to fingerprint semantics or the receipt structure must include tests and an update to the JSON Schema. Avoid runtime dependencies unless the benefit clearly outweighs the supply-chain and installation cost.

Bug reports should include the operating system, Node and Git versions, the command used, and a minimal repository layout. Remove secrets before attaching a receipt: receipts omit file content and output content, but they do include file paths and command arguments.
