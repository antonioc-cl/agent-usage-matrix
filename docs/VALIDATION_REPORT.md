# Validation Report

## Verdict

- Final confidence: **8/10**
- Date: 2026-07-11
- Commit: initial (repository initialized during this validation)
- Environment: macOS Darwin, arm64; Bun 1.3.14

The implementation is validated and hardened for concurrent multi-account checks. Live evidence supports:
- 2 Codex accounts
- 2 Claude accounts (macOS Keychain fallback)
- 1 Z.ai personal account

Confidence is capped below 9/10 because:
- Only one Z.ai account was available, so the two-accounts-per-provider requirement is not met for Z.ai.
- Provider dashboard reconciliation was not completed by the operator in this session.
- The Z.ai endpoint does not return a stable identity, so duplicate-account detection is not provable for Z.ai.

## Account matrix

| Alias | Provider | Profile type | Result | Session | Weekly | UI match |
|---|---|---|---|---:|---:|---|
| codex-a | Codex | isolated auth.json | ok | 97% | 82% | pending |
| codex-b | Codex | isolated auth.json | ok | 100% | 99% | pending |
| claude-a | Claude | macOS Keychain + `.claude.json` | ok | 100% | 54% | pending |
| claude-b | Claude | macOS Keychain + `.claude.json` | ok | 82% | 76% | pending |
| zai-a | Z.ai | personal API key | ok | 100% | 100% | pending |

## Baseline

```text
bun --version: 1.3.14
os: Darwin antonios-MacBook-Pro.local 25.5.0 arm64
commit: initial
.typecheck: pass
unit tests: 31 pass, 0 fail
```

## Live concurrent checks

Commands:

```bash
bun run doctor -- --config config.local.json --json
bun run usage -- --config config.local.json --json --concurrency 12
```

Evidence summary:

- Distinct identities proven: **Yes for Codex and Claude.** Codex identity derived from `account_id` hash. Claude identity derived from `.claude.json` `oauthAccount.accountUuid` hash. Z.ai identity not returned by API.
- Parallel execution proven: **Yes.** Five live accounts completed in 891–1423 ms across multiple runs, consistent with concurrent requests rather than serial account switching.
- Failure isolation proven: **Yes.** During an earlier run with the `zai-team` placeholder configured, the missing-team-key account failed with `auth_error` while all other accounts completed successfully.
- Active provider accounts unchanged: **Yes.** No global config, symlinks, `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, or Keychain entries were modified during checks.

## Provider findings

### Codex

- Authentication transport: direct Bearer token to `https://chatgpt.com/backend-api/wham/usage` with optional `ChatGPT-Account-Id` header.
- Response shape: `rate_limit.primary_window` / `secondary_window` with `used_percent`, `reset_at`, `limit_window_seconds`.
- Session mapping: 300-minute window from `limit_window_seconds`.
- Weekly mapping: 10080-minute window from `limit_window_seconds`.
- Dashboard variance: pending operator reconciliation.
- Limitations: internal endpoint; token revocation produces `auth_error` as required.

### Claude

- Credential source: macOS Keychain item `Claude Code-credentials-<sha256(configDir).slice(0,8)>` containing `claudeAiOauth.accessToken`. Identity extracted from sibling `.claude.json` `oauthAccount.accountUuid`.
- Response shape: `five_hour` (300 min) and `seven_day` (10080 min) with `utilization` and `resets_at`; optional `seven_day_opus` and `seven_day_sonnet`.
- Session mapping: `five_hour` → 300 minutes.
- Weekly mapping: `seven_day` → 10080 minutes; `seven_day_opus` / `seven_day_sonnet` retained when present.
- Dashboard variance: pending operator reconciliation.
- Limitations: Keychain fallback is macOS-only and requires the config directory to have been initialized by Claude Code at least once.

### Z.ai

- Region/scope: personal, global endpoint `https://api.z.ai/api/monitor/usage/quota/limit`.
- Response shape: `data.limits[]` with `type` (`TIME_LIMIT`, `TOKENS_LIMIT`), `usedPercent`, `nextResetTime`, `unit`, `number`.
- Session mapping: `TIME_LIMIT` → session window.
- Weekly mapping: `TOKENS_LIMIT` → weekly window.
- Dashboard variance: pending operator reconciliation.
- Limitations: endpoint does not return account identity; only one Z.ai account was available for this validation.

## Negative tests

| Case | Automated | Result |
|---|---|---:|
| Missing credentials | yes | pass |
| Malformed credentials | yes | pass |
| Expired token | yes | pass |
| HTTP 401/403 | yes | pass |
| HTTP 429 | yes | pass (parser returns empty) |
| HTTP 500 | yes | pass |
| Timeout | yes | pass (fetch timeout enforced) |
| Unknown payload | yes | pass |
| One account fails | yes | pass (zai-team placeholder) |
| Duplicate identity | yes | pass |
| Non-HTTPS endpoint | yes | pass (refused) |
| Unexpected extra windows | yes | pass (Codex additional_rate_limits) |

## Repeated runs

| Run | Date/time | Accounts passed | Notes |
|---|---|---:|---|
| 1 | 2026-07-11 ~21:10 UTC | 5/6 | zai-team placeholder failed (failure-isolation test) |
| 2 | 2026-07-11 ~21:13 UTC | 5/5 | zai-team removed |
| 3 | 2026-07-11 ~21:13 UTC | 5/5 | default concurrency |
| 4 | 2026-07-11 ~21:13 UTC | 5/5 | concurrency=12, elapsed 891 ms |

## Changes made

- Added duplicate-identity detection in `src/runner.ts` with stable SHA-256 hashes of non-secret identity fields.
- Added identity-proof fields to `UsageResult` and updated all three providers to populate them.
- Implemented Claude macOS Keychain fallback: derives Keychain service from SHA-256 of config directory path.
- Added Claude identity extraction from `.claude.json` `oauthAccount.accountUuid` / `userID` when provider response lacks identity.
- Removed raw `accountEmail` from public output; kept only irreversible identity hash and source.
- Hardened error classification: 401/403/local credential failures → `auth_error`; 5xx/unknown payloads → `provider_error` or `partial`.
- Added `elapsedMs` to `UsageReport` and warnings for missing/unprovable identities.
- Expanded parser and resilience tests to 31 cases covering HTTP errors, malformed credentials, expired tokens, duplicate identity, runner failure isolation, and config validation.
- Moved user-supplied Z.ai API key from `config.local.json` to `.env` and updated the config to reference the env var name.
- Updated `README.md` and `AGENTS.md` with validated behavior, Keychain fallback details, and new invariants.

## Remaining risks

- **Z.ai coverage**: only one personal account validated. Team scope, China region, and second-account identity proof are untested live.
- **Dashboard reconciliation**: the operator still needs to compare the CLI percentages and reset times against each provider's dashboard at approximately the same time.
- **Provider endpoint drift**: Codex and Claude endpoints are internal and may change without notice.
- **Claude Keychain portability**: Keychain fallback is validated only on macOS with the current Claude Code version.
- **Z.ai identity**: the API does not return account identity, so duplicate-account detection relies on config discipline.

## Confidence rationale

The score is **8/10** because the implementation is hardened, the test suite passes, and live evidence supports concurrent multi-account checks for Codex and Claude. The main blockers for a score above 9/10 are the missing second Z.ai account, unverified dashboard reconciliation, and the Z.ai API's lack of a stable identity field. Once those are addressed and at least three additional live runs succeed, the confidence score can be re-evaluated.
