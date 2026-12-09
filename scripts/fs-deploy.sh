#!/usr/bin/env bash
# Deploy fs-api, the field scheduler's one function, to the hosted project. Preseason plan P1 task 7; go live
# step 7. Not run in the build. In order, and it stops at the first thing that fails:
#   1. the owner's dated OK ("<who> YYYY-MM-DD", today or in the 7 days before)
#   2. the full test suite (npm --prefix fs test)
#   3. every secret fs-api needs is set on the project (names only; values are never read or printed)
#   4. deploy with no JWT check, pinned here: the pages carry their own session token, and supabase/config.toml is
#      outside this build's folders
#   5. a signed-out call must answer "sign_in"; anything else (not_ready, an error, a 401) fails the deploy
#
#   scripts/fs-deploy.sh --ok "Daniel 2026-12-11"
#   scripts/fs-deploy.sh --ok "Daniel 2026-12-11" --dry-run     print the steps, run nothing
set -euo pipefail

PROJECT_REF="${FS_PROJECT_REF:-geigvuysptjvvqanumld}"
FN_URL="https://${PROJECT_REF}.supabase.co/functions/v1/fs-api"
SECRETS=(FS_DB_KEY FS_MAIL_CLIENT_ID FS_MAIL_CLIENT_SECRET FS_MAIL_REFRESH_TOKEN FS_MAIL_USER)
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

OK=""
DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --ok) OK="${2:-}"; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    *) echo "unknown option $1"; exit 2 ;;
  esac
done

OK_DATE="$(node -e '
const ok = process.argv[1] || "";
const m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(ok);
if (!m || !/[A-Za-z]/.test(ok.replace(m[0], ""))) process.exit(0);
const t = new Date();
const days = (Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000;
if (days >= 0 && days <= 7) console.log(m[0]);' "$OK")"
if [ -z "$OK_DATE" ]; then
  echo 'refused: needs the owner'"'"'s dated OK, for example --ok "Daniel 2026-12-11" (today or the 7 days before)'
  exit 3
fi

step() { echo "== $*"; }
run() {
  if [ "$DRY" = 1 ]; then echo "   would run: $*"; else "$@"; fi
}

step "1. OK dated $OK_DATE"
step "2. tests"
run npm --prefix "$ROOT/fs" test

step "3. secrets on the project (names only)"
if [ "$DRY" = 1 ]; then
  echo "   would check: ${SECRETS[*]}"
else
  NAMES="$(supabase secrets list --project-ref "$PROJECT_REF" -o json | node -e '
let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
  const j = JSON.parse(s); console.log((Array.isArray(j) ? j : []).map((x) => x.name || x.Name).join(" "));
});')"
  MISSING=()
  for n in "${SECRETS[@]}"; do
    case " $NAMES " in *" $n "*) ;; *) MISSING+=("$n") ;; esac
  done
  if [ "${#MISSING[@]}" -gt 0 ]; then
    echo "refused: these secrets are not set on the project: ${MISSING[*]} (docs/fs/runbook.md)"
    exit 4
  fi
  echo "   all ${#SECRETS[@]} set"
fi

step "4. deploy fs-api, no JWT check"
run supabase functions deploy fs-api --project-ref "$PROJECT_REF" --no-verify-jwt --use-api --workdir "$ROOT"

step "5. a signed-out call answers sign_in"
if [ "$DRY" = 1 ]; then
  echo "   would call: POST $FN_URL {\"call\":\"me\",\"v\":1}, expect \"error\":\"sign_in\""
  exit 0
fi
ANSWER="$(curl -sS -m 20 -X POST -H 'content-type: application/json' -d '{"call":"me","v":1}' "$FN_URL" || true)"
case "$ANSWER" in
  *'"error":"sign_in"'*) echo "   ok: $ANSWER" ;;
  *) echo "FAILED: the signed-out call answered: ${ANSWER:-nothing}. Check the secrets and the exposed schemas (docs/fs/runbook.md)."; exit 5 ;;
esac
echo "Deployed. Next: go live step 8 (merge and publish the page), then scripts/fs-backup.mjs --target live."
