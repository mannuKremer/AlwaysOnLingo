#!/usr/bin/env bash
# Proves that consume_quota holds under concurrent requests, which pgTAP
# cannot show from a single session. Fires many requests at the same moment
# against the local database and checks that exactly the limit gets through.
# Needs the local database running (`supabase db start`).
set -euo pipefail

container="supabase_db_$(sed -n 's/^project_id = "\(.*\)"/\1/p' "$(git rev-parse --show-toplevel)/supabase/config.toml")"
requests=40
limit=10

sql() {
  docker exec "$container" psql -U postgres -d postgres -tAq -c "$1"
}

# Prints how many of $requests parallel calls were allowed.
race() {
  local caller_expr=$1 caller_limit=$2 system_limit=$3
  sql "delete from public.usage"
  for i in $(seq "$requests"); do
    sql "select allowed from public.consume_quota(${caller_expr//\{i\}/$i}, $caller_limit, $system_limit)" &
  done | grep -c '^t$' || true
  wait
}

check() {
  local name=$1 got=$2
  if [ "$got" -eq "$limit" ]; then
    echo "ok: $name ($got of $requests allowed)"
  else
    echo "FAILED: $name ($got of $requests allowed, expected $limit)"
    exit 1
  fi
}

check 'one caller at its limit' "$(race "'race:one'" "$limit" 1000)"
check 'many callers at the system limit' "$(race "'race:{i}'" 1000 "$limit")"

sql "delete from public.usage"
