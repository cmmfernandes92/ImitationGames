#!/usr/bin/env bash
# Serves docs/workspace.dsl in the Structurizr viewer on http://localhost:8080 (ADR 20).
set -euo pipefail
docs="$(cd "$(dirname "$0")/../docs" && pwd)"
exec docker run -it --rm -p 8080:8080 -v "$docs":/usr/local/structurizr structurizr/structurizr local
