# Agent Usage Matrix

Check **Codex, Claude Code, and Z.ai session and weekly limits for multiple accounts at the same time**.

The repository is account-first. Every configured credential profile is read independently and queried concurrently:

```text
Codex Personal ─┐
Codex Work ─────┤
Claude Personal ┤
Claude Work ────┼── concurrent requests ── normalized report
Z.ai Personal ──┘
```

The tracker does not switch the user's active CLI account during a run.

## Confidence status

Live validation has been performed on this codebase. See [`docs/VALIDATION_REPORT.md`](docs/VALIDATION_REPORT.md) for the evidence summary.

The latest validation confirms:
- 2 Codex accounts, 2 Claude accounts, and 1 Z.ai personal account checked concurrently
- Codex and Claude identities are distinct and proven via stable hashes
- Session and weekly windows returned for all supported accounts
- One failing account does not stop the others
- Failure isolation and parallel execution demonstrated
- Negative and payload-drift tests pass
- No credential or private response data is tracked by Git

The main remaining uncertainty is that the Z.ai quota endpoint does not return a stable account identity, so duplicate-account detection cannot be proven for Z.ai. If only one Z.ai account is configured, the tool reports a warning rather than claiming distinct identities.

## Supported providers

| Provider | Current usage source | Multi-account mechanism | Stability note |
|---|---|---|---|
| Codex | ChatGPT `backend-api/wham/usage` | One isolated `auth.json` per account | Internal interface; validated live with bearer auth |
| Claude Code | Anthropic `/api/oauth/usage` | One isolated profile per account; macOS OAuth tokens read from Keychain when `.credentials.json` is absent | Internal Claude Code interface; Keychain fallback validated on macOS |
| Z.ai | `/api/monitor/usage/quota/limit` | One environment-variable token per account | Supports personal and team scopes; identity not returned by API |

Unknown or changed payloads produce `partial` or explicit errors. Missing data is never represented as zero usage.

## Requirements

- Bun 1.2+
- At least one isolated credential profile per account
- Z.ai API keys supplied through environment variables
- For confidence above 9/10: preferably two accounts per provider

## Installation

```bash
git clone <repo-url>
cd agent-usage-matrix
bun install
cp config.example.json config.local.json
```

`config.local.json`, `.env`, and `.private-evidence/` are ignored by Git.

## Save as a Git repository

This project is already a Git repository and is published at **https://github.com/antonioc-cl/agent-usage-matrix**. To push it to a different remote host or under a different account, create a remote and push:

```bash
cd /Users/antonio/Documents/PROYECTOS/agent-usage-matrix
git branch -M main
git remote add origin https://github.com/<your-username>/agent-usage-matrix.git
git push -u origin main
```

Before pushing, verify that no credentials are tracked:

```bash
git ls-files | grep -E '\.env$|config\.local\.json$|\.private-evidence/'
# should print nothing
git grep -E 'sk-[a-zA-Z0-9_-]{20,}|Bearer [a-zA-Z0-9._-]{20,}'
# should print nothing
```

The following files are intentionally ignored by Git and must never be committed:

- `.env` — Z.ai API keys and other environment secrets
- `config.local.json` — your local account paths and settings
- `.private-evidence/` — live payloads, screenshots, and raw diagnostics
- `node_modules/` and `*.log` — build artifacts and logs

If you ever accidentally commit a secret, rotate the credential immediately and remove the file from Git history.

## Configure multiple Codex accounts

Create one Codex home per account:

```bash
CODEX_HOME="$HOME/.codex-personal" codex login
CODEX_HOME="$HOME/.codex-work" codex login
```

Point each config entry at its own file:

```json
{
  "id": "codex-work",
  "label": "Codex Work",
  "provider": "codex",
  "authFile": "~/.codex-work/auth.json"
}
```

Do not use the same `auth.json` under two labels unless that duplication is intentional. The local-agent handoff requires proving that configured accounts resolve to distinct identities.

## Configure multiple Claude accounts

Create one Claude config directory per account:

```bash
CLAUDE_CONFIG_DIR="$HOME/.claude-personal" claude
CLAUDE_CONFIG_DIR="$HOME/.claude-work" claude
```

Configure the generated credential file:

```json
{
  "id": "claude-work",
  "label": "Claude Work",
  "provider": "claude",
  "credentialsFile": "~/.claude-work/.credentials.json"
}
```

### macOS Keychain fallback

On macOS, Claude Code stores the OAuth access token in the login Keychain, not in a plain `.credentials.json` file. If the credential file is missing, the adapter derives the Keychain service name from the config directory path:

```text
Claude Code-credentials-<first 8 chars of sha256(configDirectory)>
```

For example, `~/.claude-personal` resolves to `Claude Code-credentials-53f24402`. The adapter reads the Keychain item at runtime, so isolated config directories work for simultaneous multi-account checks without switching the active Claude login.

You can also override the derived service with an explicit `keychainService` field:

```json
{
  "id": "claude-work",
  "label": "Claude Work",
  "provider": "claude",
  "credentialsFile": "~/.claude-work/.credentials.json",
  "keychainService": "Claude Code-credentials-81a5eeff"
}
```

## Configure Z.ai accounts

Keep secrets outside the JSON configuration:

```bash
export ZAI_PERSONAL_API_KEY='...'
```

Reference the environment variable by name:

```json
{
  "id": "zai-personal",
  "label": "Z.ai Personal",
  "provider": "zai",
  "tokenEnv": "ZAI_PERSONAL_API_KEY",
  "region": "global"
}
```

Team usage additionally specifies:

```json
{
  "id": "zai-team",
  "label": "Z.ai Team",
  "provider": "zai",
  "tokenEnv": "ZAI_TEAM_API_KEY",
  "region": "china",
  "scope": "team",
  "organizationId": "your-org-id",
  "projectId": "your-project-id"
}
```

The API key itself must never be stored in `config.local.json`. Use `.env` or your shell environment.

## Run

Check all accounts concurrently:

```bash
bun run usage -- --config config.local.json
```

JSON output:

```bash
bun run usage -- --config config.local.json --json
```

Select a provider or account:

```bash
bun run usage -- --config config.local.json --provider codex
bun run usage -- --config config.local.json --account claude-work
```

Control concurrency:

```bash
bun run usage -- --config config.local.json --concurrency 12
```

Credential and configuration diagnostics:

```bash
bun run doctor -- --config config.local.json
bun run doctor -- --config config.local.json --json
```

## macOS menu bar (SwiftBar)

You can show the lowest remaining usage percentage in the macOS menu bar with [SwiftBar](https://github.com/swiftbar/SwiftBar).

1. Install SwiftBar and grant it the necessary permissions.
2. Copy the plugin into the SwiftBar plugins folder:
   ```bash
   cp /Users/antonio/Documents/PROYECTOS/agent-usage-matrix/scripts/agent-usage-matrix.10m.sh "$HOME/Documents/SwiftBar/"
   chmod +x "$HOME/Documents/SwiftBar/agent-usage-matrix.10m.sh"
   ```
3. If the repo is not at `/Users/antonio/Documents/PROYECTOS/agent-usage-matrix`, set the environment variable:
   ```bash
   # In SwiftBar preferences, or edit the top of the plugin file
   AGENT_USAGE_MATRIX_DIR=/path/to/agent-usage-matrix
   ```
4. SwiftBar will refresh the menu bar item every 10 minutes.

The menu bar shows the lowest remaining percentage across all session/weekly windows. Click it to see every account with its session and weekly remaining usage.

If you prefer a different refresh interval, rename the plugin file extension (e.g. `.5m.sh` for 5 minutes, `.10m.sh` for 10 minutes). Keep in mind that the Anthropic usage endpoint is rate-limited; intervals shorter than 10 minutes may trigger `HTTP 429` if Claude Code is actively using the same OAuth token.

### Make this project public

To publish this repository on GitHub (or any Git host), create a new public repository and push:

```bash
cd /Users/antonio/Documents/PROYECTOS/agent-usage-matrix
git branch -M main
git remote add origin https://github.com/<your-username>/agent-usage-matrix.git
git push -u origin main
```

Before making it public, double-check that no secrets are tracked:

```bash
git ls-files | grep -E '\.env$|config\.local\.json$|\.private-evidence/'
git grep -E 'sk-[a-zA-Z0-9_-]{20,}|Bearer [a-zA-Z0-9._-]{20,}'
```

Both commands should print nothing. If anything appears, remove it before pushing.

## Local-agent validation handoff

After filling all account details and exporting Z.ai keys:

```bash
./scripts/prepare-private-evidence.sh
cat HANDOFF_LOCAL_AGENT.md
```

Give the full contents of `HANDOFF_LOCAL_AGENT.md` to a local coding agent with shell access to this repository.

The agent must not claim confidence above 9/10 unless it proves all of the following:

- at least two accounts per provider are checked in one concurrent run
- account identities are distinct
- session and weekly values match the corresponding provider UIs
- one failing account does not stop the others
- negative and payload-drift tests pass
- at least three separate live runs succeed
- no credential or private response data is tracked by Git

The final evidence belongs in a completed copy of [`docs/VALIDATION_REPORT_TEMPLATE.md`](docs/VALIDATION_REPORT_TEMPLATE.md), saved as `docs/VALIDATION_REPORT.md` after redaction.

## Output model

Each account returns:

- provider and local account label
- status: `ok`, `partial`, `auth_error`, `provider_error`, or `config_error`
- recognized session, weekly, and additional usage windows
- used and remaining percentages
- reset timestamps
- plan when safely available
- stable identity hash and source when the provider exposes one
- source identifier
- redacted error details

Raw emails, full account IDs, and tokens are never exposed in the output.

## Development

```bash
bun install
bun run check
```

Show the local-agent handoff:

```bash
bun run handoff
```

Run the baseline after creating `config.local.json`:

```bash
bun run validate:baseline
```

Provider parsers have credential-free fixtures. Live payloads must be sanitized before becoming committed fixtures.

## Security model

- Credential files are read-only.
- The tracker does not refresh, rotate, or overwrite tokens.
- Z.ai secrets remain in environment variables or `.env`, never in `config.local.json`.
- Endpoint overrides must use HTTPS.
- Tokens and emails are redacted from returned errors and output.
- Identity hashes are derived from non-secret fields and are irreversible.
- `.private-evidence/` is for local raw diagnostics and is never committed.
- A local agent must inspect Git history and status for accidental secret exposure before declaring completion.

## Current limitations

- Codex and Claude usage interfaces are internal and can change without notice.
- Codex direct bearer authentication was validated live, but Anthropic may still change the endpoint or token format.
- Claude Keychain fallback is macOS-only and requires the user to have logged in with `CLAUDE_CONFIG_DIR` at least once so that `.claude.json` metadata exists.
- The Z.ai quota endpoint does not return account identity, so the tool cannot prove two Z.ai accounts are distinct from the provider response alone. It reports a warning in that case.
- Z.ai response shapes can differ between global, China, personal, and team plans.
- The initial version has no historical database or web interface.

These limitations are intentional and explicit. The repository is designed to be hardened using real local evidence rather than presenting unverified support as complete.
