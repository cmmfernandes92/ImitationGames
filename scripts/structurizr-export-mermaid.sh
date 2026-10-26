#!/usr/bin/env bash
# Exports every view in docs/workspace.dsl to docs/diagrams/ as Mermaid, for publishing only (ADR 20).
set -euo pipefail
docs="$(cd "$(dirname "$0")/../docs" && pwd)"
docker run --rm -v "$docs":/usr/local/structurizr structurizr/structurizr export -w /usr/local/structurizr/workspace.dsl -f mermaid -o /usr/local/structurizr/diagrams
for f in "$docs"/diagrams/*.mmd; do
  { echo "%% Generated from docs/workspace.dsl. Do not edit; change the DSL and export again."; cat "$f"; } > "$f.tmp"
  mv "$f.tmp" "$f"
done
