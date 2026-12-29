# Security Policy

## Reporting a Vulnerability

If you discover a security issue in SlateKB, `@slatekb/mcp`, or `https://slatekb.com/mcp`, please email **support@slatekb.com** with reproduction steps instead of opening a public issue.

We acknowledge security reports within 48 hours and coordinate disclosure once a fix is deployed.

## Scope

- Do not include real API keys, tokens, or private workspace secrets in public issues or pull requests.
- `@slatekb/mcp` has zero third-party runtime dependencies and forwards JSON-RPC messages strictly to `SLATEKB_URL` (default `https://slatekb.com/mcp`).
