#!/usr/bin/env bash
# Load test: many students press "Register" for a small event at the same moment.
# Expected result: exactly SEATS confirmed, the rest waitlisted, never more than SEATS confirmed.
#
# Local database only. Start it first with: npx supabase start
# Usage: bash scripts/load/registration-race.sh [racers] [seats]
set -euo pipefail

RACERS="${1:-30}"
SEATS="${2:-10}"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

case "$DB_URL" in
  *127.0.0.1*|*localhost*|*/tmp*) ;;
  *) echo "Refusing to run: this script creates test rows, so it only runs on a local database." >&2; exit 1 ;;
esac

PSQL=(psql "$DB_URL" -q -t -A -v ON_ERROR_STOP=1)
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mktemp -d)"

RUN="$(printf '%04x' $((RANDOM % 65536)))"
trap 'rm -rf "$OUT"' EXIT

"${PSQL[@]}" -v racers="$RACERS" -v seats="$SEATS" -v run="$RUN" -f "$HERE/registration-race.sql" >/dev/null

EVENT_ID="$("${PSQL[@]}" -c "select e.id from public.events e join public.clubs c on c.id = e.club_id where c.slug = 'race-test-$RUN'")"
echo "Event $EVENT_ID: $SEATS seats, $RACERS students registering at once..."

for i in $(seq 1 "$RACERS"); do
  uid="$(printf '00000000-0000-%s-7ace-%012d' "$RUN" "$i")"
  "${PSQL[@]}" -c "set role authenticated; set request.jwt.claim.sub = '$uid'; select public.register_for_event('$EVENT_ID')->>'status';" \
    > "$OUT/$i.txt" 2>&1 &
done
wait

echo "Answers the students got:"
cat "$OUT"/*.txt | sort | uniq -c

CONFIRMED="$("${PSQL[@]}" -c "select count(*) from public.event_registrations where event_id = '$EVENT_ID' and status = 'confirmed'")"
WAITLISTED="$("${PSQL[@]}" -c "select count(*) from public.event_registrations where event_id = '$EVENT_ID' and status = 'waitlisted'")"
echo "In the database: $CONFIRMED confirmed, $WAITLISTED waitlisted"

EXPECTED_CONFIRMED=$(( RACERS < SEATS ? RACERS : SEATS ))
if [ "$CONFIRMED" -eq "$EXPECTED_CONFIRMED" ] && [ $(( CONFIRMED + WAITLISTED )) -eq "$RACERS" ]; then
  echo "PASS: capacity held under concurrent registration. (Test rows tagged $RUN stay until: npx supabase db reset)"
else
  echo "FAIL: expected $EXPECTED_CONFIRMED confirmed and $(( RACERS - EXPECTED_CONFIRMED )) waitlisted." >&2
  exit 1
fi
