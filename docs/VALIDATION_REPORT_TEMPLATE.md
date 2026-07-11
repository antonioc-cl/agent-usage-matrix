# Validation Report

## Verdict

- Final confidence: `/10`
- Date:
- Commit:
- Environment:

## Account matrix

Use aliases only. Do not include real emails, tokens, API keys, cookies, or full provider account IDs.

| Alias | Provider | Profile type | Result | Session | Weekly | UI match |
|---|---|---|---|---:|---:|---|
| codex-a | Codex | isolated auth.json | | | | |
| codex-b | Codex | isolated auth.json | | | | |
| claude-a | Claude | isolated credentials file | | | | |
| claude-b | Claude | isolated credentials file | | | | |
| zai-a | Z.ai | personal | | | | |
| zai-b | Z.ai | team/personal | | | | |

## Baseline

```text
bun --version:
os:
commit:
typecheck:
unit tests:
```

## Live concurrent checks

Commands:

```bash
bun run doctor -- --config config.local.json --json
bun run usage -- --config config.local.json --json --concurrency 12
```

Evidence summary:

- Distinct identities proven:
- Parallel execution proven:
- Failure isolation proven:
- Active provider accounts unchanged:

## Provider findings

### Codex

- Authentication transport:
- Response shape:
- Session mapping:
- Weekly mapping:
- Dashboard variance:
- Limitations:

### Claude

- Credential source:
- Response shape:
- Session mapping:
- Weekly mapping:
- Dashboard variance:
- Limitations:

### Z.ai

- Region/scope:
- Response shape:
- Session mapping:
- Weekly mapping:
- Dashboard variance:
- Limitations:

## Negative tests

| Case | Automated | Result |
|---|---:|---|
| Missing credentials | | |
| Malformed credentials | | |
| Expired token | | |
| HTTP 401/403 | | |
| HTTP 429 | | |
| HTTP 500 | | |
| Timeout | | |
| Unknown payload | | |
| One account fails | | |
| Duplicate identity | | |
| Non-HTTPS endpoint | | |

## Repeated runs

| Run | Date/time | Accounts passed | Notes |
|---|---|---:|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |

## Changes made

- 

## Remaining risks

- 

## Confidence rationale

Explain why the score is supported by evidence and identify any item preventing a higher score.
