# AGENTS.md

## Purpose

This repository checks usage limits for multiple Codex, Claude Code, and Z.ai accounts concurrently.

Before changing provider behavior, read `HANDOFF_LOCAL_AGENT.md` and follow its validation gates.

## Non-negotiable rules

1. Never log, persist, commit, snapshot, or place access tokens, refresh tokens, cookies, API keys, full account IDs, or real emails in fixtures.
2. Provider integrations must remain isolated under `src/providers/`.
3. Unknown payloads must produce `partial` or explicit errors, never fabricated zero usage.
4. Add or update parser tests for every observed payload-shape change.
5. All endpoint overrides must remain HTTPS-only.
6. Preserve true multi-account parallelism. Never implement checks by mutating the user's active provider account, global config, symlinks, or login state during a run.
7. Prove distinct account identities and detect accidental duplicate profiles before claiming multi-account success.
8. One provider/account failure must not abort successful account checks.
9. Keep raw live evidence under `.private-evidence/`; only sanitized summaries may be committed.
10. Run `bun run check` before committing.
11. Do not claim confidence above 9/10 unless every Definition of Done item in `HANDOFF_LOCAL_AGENT.md` is supported by evidence.

## Architecture

- `src/config.ts`: strict local account configuration
- `src/providers/*`: provider-specific authentication and response parsing
- `src/runner.ts`: bounded concurrent execution and duplicate-identity detection
- `src/render.ts`: human output
- `src/cli.ts`: CLI and JSON surface
- `tests/`: credential-free parser and resilience tests
- `HANDOFF_LOCAL_AGENT.md`: live validation and hardening protocol
- `docs/VALIDATION_REPORT_TEMPLATE.md`: required evidence/report structure

## Discovered invariants

- **Identity hashes**: derived only from non-secret identity fields (`account_id`, `email`, `accountUuid`, `userID`, `organization_id`). Raw emails and account IDs are never exposed in output; only the hash and its source are emitted.
- **Duplicate identity detection**: implemented in `src/runner.ts`. Grouped by provider + identity hash. Missing hashes produce warnings, not hard failures.
- **Codex transport**: direct bearer authentication to `https://chatgpt.com/backend-api/wham/usage` with optional `ChatGPT-Account-Id` header. Validated live.
- **Claude macOS Keychain fallback**: when `credentialsFile` is missing, derive the Keychain service name as `Claude Code-credentials-` + first 8 hex characters of `sha256(directory of credentialsFile)`. Read the item with `security find-generic-password -s <service> -w`. The password contains JSON with `claudeAiOauth.accessToken`.
- **Claude identity**: when the provider response lacks `account_id`, fall back to `oauthAccount.accountUuid` or `userID` from `.claude.json` in the same directory.
- **Z.ai identity**: the quota endpoint does not return a stable account identity. The adapter reports a warning and cannot prove distinct Z.ai accounts from the response alone.
- **Error classification**: 401/403 and local credential failures are `auth_error`; 5xx and malformed provider responses are `provider_error`; unknown payloads are `partial`.
- **Concurrency**: worker pool with configurable concurrency; elapsed time and per-result checkedAt prove parallel execution.
