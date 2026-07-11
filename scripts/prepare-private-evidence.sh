#!/usr/bin/env bash
set -euo pipefail

mkdir -p .private-evidence
chmod 700 .private-evidence

cat <<'MSG'
Created .private-evidence/ with owner-only permissions.
Keep live payloads, screenshots, account mappings, and raw diagnostics here.
This directory is git-ignored and must never be committed.
MSG
