# Local Agent Handoff: Raise Confidence Above 9/10

## Mission

Validate and harden this repository against the user's real Codex, Claude Code, and Z.ai accounts until the evidence supports a confidence score above 9/10.

The core requirement is not merely that each provider works once. The tool must check multiple accounts for the same provider concurrently, without changing the user's active provider account and without accidentally reusing credentials, cookies, account IDs, or cached responses.

## Starting conditions

The user will fill `config.local.json` and the required environment variables before the agent begins.

Do not ask the user to paste secrets into chat, source files, commits, test fixtures, logs, or issue bodies.

Expected minimum live matrix:

- 2 Codex accounts
- 2 Claude accounts
- 2 Z.ai accounts

If fewer accounts are available, complete all possible work but do not claim confidence above 9/10.

## Non-negotiable safety rules

1. Never print, persist, commit, or snapshot access tokens, refresh tokens, cookies, API keys, full account IDs, or credential file contents.
2. Treat `config.local.json`, `.env`, live response captures, and evidence containing account details as private and untracked.
3. Redact emails unless needed locally to prove account separation. Any committed evidence must use aliases or irreversible hashes.
4. Do not modify the user's active Codex or Claude account as part of checking usage.
5. Do not implement account checks by repeatedly changing `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, symlinks, global config, Keychain state, or active login state during a usage run.
6. Provider errors must be honest. Never convert missing data into zero usage.
7. Internal provider endpoints may change. Keep their logic isolated inside provider adapters.

## Required workflow

### Gate 1 — Repository baseline

Run:

```bash
bun install
bun run check
```

Record:

- Bun version
- operating system
- current commit
- typecheck result
- unit-test result

Do not continue if the baseline fails. Fix it first.

### Gate 2 — Configuration and identity audit

Run:

```bash
bun run doctor -- --config config.local.json --json
```

For every account, verify locally:

- the credential file or environment variable exists
- the configured provider is correct
- the credential resolves to the intended account
- two config entries do not silently resolve to the same account

Implement duplicate-identity detection if the current code cannot prove this.

Preferred duplicate key:

```text
provider + stable account identity hash
```

The stable identity hash must be derived from non-secret identity fields and must not expose the original email or account ID.

### Gate 3 — Live concurrent run

Run all configured accounts together, not provider-by-provider:

```bash
bun run usage -- --config config.local.json --json > .private-evidence/live-all.json
```

Then repeat with concurrency at least equal to the number of accounts, capped reasonably:

```bash
bun run usage -- --config config.local.json --json --concurrency 12 \
  > .private-evidence/live-all-concurrent.json
```

Prove:

- every configured account produced an independent result
- one account failure did not prevent the others from completing
- the run did not alter active CLI account state
- results are not duplicated across distinct accounts because of shared caching or reused headers
- elapsed time is consistent with parallel execution rather than serial account switching

Add a concurrency integration test using local mock HTTP servers if necessary.

### Gate 4 — Provider-specific verification

#### Codex

Verify two separate `auth.json` profiles.

Check:

- access token is read from the configured file
- the configured account ID is sent for that account only
- returned account identity matches the intended profile when the endpoint supplies identity
- session and weekly windows match the current Codex usage UI
- a 401/403 is reported as auth/provider failure, not empty usage

Codex is the highest-risk adapter. If direct bearer authentication to the usage endpoint is unreliable, inspect the current CodexBar implementation and port only the smallest proven account-scoped transport needed. Preserve simultaneous multi-account behavior. Do not depend on switching the global browser profile or active Codex login.

#### Claude Code

Verify two separate `.credentials.json` profiles.

Check:

- expired credentials are rejected
- five-hour and seven-day windows match Claude `/usage`
- Opus/Sonnet-specific windows are retained when present
- one expired account does not affect another valid account

On macOS, if an account is Keychain-only, add a read-only resolver that can address distinct accounts safely. Do not overwrite or switch Keychain entries. If simultaneous Keychain identities cannot be disambiguated, document the limitation and require isolated file-backed profiles.

#### Z.ai

Verify at least two API tokens. Prefer one personal and one team account when available.

Check:

- global and China endpoints as applicable
- team requests include organization/project headers only for the intended team account
- token/time limits and reset timestamps match the Z.ai dashboard
- empty `data` caused by incorrect team selectors is diagnosed explicitly
- response variants are covered by sanitized fixtures

### Gate 5 — Dashboard reconciliation

For every live account, compare the CLI result with the provider UI at approximately the same time.

Acceptance thresholds:

- account identity: exact intended account
- remaining percentage: within 1 percentage point, allowing normal consumption during comparison
- reset time: within 2 minutes
- plan/tier: exact when exposed
- session and weekly window labels: semantically correct

Store private comparison notes under `.private-evidence/`.

Commit only a redacted summary using account aliases such as `codex-a`, `codex-b`.

### Gate 6 — Negative and resilience tests

Add automated tests for:

- missing credential file
- malformed JSON
- missing access token/API key
- expired Claude token
- HTTP 401
- HTTP 403
- HTTP 429
- HTTP 500
- timeout
- valid JSON with unknown schema
- one failing account among successful accounts
- duplicate account identity
- endpoint override using HTTP instead of HTTPS
- provider response containing unexpected extra windows

No test fixture may contain a real credential or identifiable account data.

### Gate 7 — Repeated validation

Run the complete live matrix at least three separate times, including one run after a provider token refresh or re-login if practical.

A single successful run is insufficient for a confidence score above 9/10 because these integrations use provider-internal usage interfaces.

### Gate 8 — Final documentation

Update `README.md` based on observed reality:

- exact setup for multiple accounts per provider
- confirmed supported operating systems
- credential storage behavior
- known endpoint stability risks
- provider-specific limitations
- troubleshooting commands and common errors
- confidence/evidence section

Update `AGENTS.md` if new invariants are discovered.

## Required deliverables

1. Working code for all available accounts.
2. Automated tests covering observed payloads and failure modes.
3. Sanitized fixtures derived from live response shapes.
4. `docs/VALIDATION_REPORT.md` with:
   - environment
   - account matrix using aliases
   - commands run
   - provider-by-provider results
   - dashboard reconciliation
   - negative-test results
   - remaining risks
   - final confidence score and rationale
5. Updated `README.md`.
6. Clean git status with no secrets or private evidence tracked.

## Definition of done for confidence >9/10

All must be true:

- at least two accounts per provider were checked in one concurrent run
- identities were proven distinct
- session and weekly limits were returned for every supported account
- results were reconciled with provider dashboards
- failure isolation was demonstrated
- negative tests pass
- at least three live runs succeeded
- no secrets appear in git history or logs intended for sharing
- Codex authentication is proven rather than inferred from upstream code
- remaining limitations are documented honestly

If any item is missing, report the actual confidence score below 9 and explain the blocking evidence.

## Final response format

Return:

1. `Verdict`
2. `Confidence score /10`
3. `What was proven`
4. `What changed`
5. `Tests and live evidence`
6. `Remaining risks`
7. `Exact commands for the user`

Do not say “production ready” unless the evidence supports it.
