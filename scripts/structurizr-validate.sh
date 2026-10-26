#!/usr/bin/env bash
# Validates docs/workspace.dsl; exits non-zero on errors (ADR 20).
set -euo pipefail
docs="$(cd "$(dirname "$0")/../docs" && pwd)"
docker run --rm -v "$docs":/usr/local/structurizr:ro structurizr/structurizr validate -w /usr/local/structurizr/workspace.dsl
