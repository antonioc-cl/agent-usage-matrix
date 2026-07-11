#!/usr/bin/env bash
# SwiftBar plugin for agent-usage-matrix
# Place this file in ~/Documents/SwiftBar/ and make it executable.
# Set AGENT_USAGE_MATRIX_DIR to point at this repository if it is not in the default location.
set -euo pipefail

REPO_DIR="${AGENT_USAGE_MATRIX_DIR:-/Users/antonio/Documents/PROYECTOS/agent-usage-matrix}"
cd "$REPO_DIR"
exec bun scripts/swiftbar.ts
