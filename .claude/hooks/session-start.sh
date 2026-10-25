#!/bin/bash
# Cloud sessions (claude.ai/code) start from a fresh clone of the repo, with no
# node_modules. Install web/'s dependencies so typecheck, lint, build and the pure verify
# suites run. A local session already has them, so this does nothing there.
set -euo pipefail
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0

cd "$CLAUDE_PROJECT_DIR/web"

# pnpm 11 reads `allowBuilds` in pnpm-workspace.yaml; an older pnpm skips those build
# scripts and leaves the Supabase CLI without its binary.
if ! pnpm --version 2>/dev/null | grep -q '^11\.'; then
  npm install -g pnpm@11.10.0 >/dev/null 2>&1
fi

# Install output would land in the session's context, so keep it in a log and print only
# the tail when something fails.
log=$(mktemp)
if ! pnpm install --frozen-lockfile >"$log" 2>&1; then
  echo "pnpm install failed in web/:" >&2
  tail -20 "$log" >&2
  exit 1
fi

# No .env.local on purpose: `next build` and the pure suites need none, and without keys a
# cloud session can reach neither the real database nor Stripe nor a client's inbox.
echo "web/ dependencies installed (pnpm $(pnpm --version))."
command -v docker >/dev/null || echo "No Docker here, so the DB-backed verify suites cannot run; the pure ones can."
