#!/bin/sh
# One-time copy of the database from the Alpine cluster (volume "accounts") into the PostGIS cluster (volume "accounts_postgis").
# Run as root on the host, from anywhere:  sh /opt/vanishr/infra/postgres-postgis/migrate.sh
#
# It builds the new images first, then stops the relay (writes stop here), dumps, restores into the new volume and compares the
# number of rows in every table. The old volume is only read, so rolling back is starting without infra/compose.irl.yml.
# Afterwards start the stack with infra/compose.irl.yml as the last -f file, every time from then on. See docs/irl/BACKEND.md.
#
# COMPOSE_ENV (default: .secrets/local.env, plus .secrets/google.env if present) and COMPOSE_FILES (default: the Azure host's)
# can be overridden, for rehearsals.
set -eu
umask 077
cd "$(dirname "$0")/../.."

if [ -z "${COMPOSE_ENV:-}" ]; then
    COMPOSE_ENV=.secrets/local.env
    [ ! -f .secrets/google.env ] || COMPOSE_ENV="$COMPOSE_ENV .secrets/google.env"
fi
if [ -z "${COMPOSE_FILES:-}" ]; then
    COMPOSE_FILES='infra/compose.yml infra/compose.low-memory.yml infra/azure/compose.public.yml'
    [ ! -f .secrets/google.env ] || COMPOSE_FILES="$COMPOSE_FILES infra/compose.google.yml"
fi
env_flags=''
for file in $COMPOSE_ENV; do env_flags="$env_flags --env-file $file"; done
file_flags=''
for file in $COMPOSE_FILES; do file_flags="$file_flags -f $file"; done

# shellcheck disable=SC2086
old() { docker compose $env_flags $file_flags "$@"; }
# shellcheck disable=SC2086
new() { docker compose $env_flags $file_flags -f infra/compose.irl.yml "$@"; }

fail() { printf 'migrate: %s\n' "$1" >&2; exit 1; }

# Exact row count of every table outside the system schemas.
counts() {
    printf '%s\n' "SELECT format('SELECT %L, count(*) FROM %I.%I', table_schema || '.' || table_name, table_schema, table_name)
        FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
        ORDER BY table_schema, table_name \\gexec" |
        "$1" exec -T postgres psql -X -q -At -v ON_ERROR_STOP=1 -U vanishr -d vanishr
}

new config --quiet || fail 'the new configuration is incomplete; nothing was changed'
volume=$(new config --format json | tr -d ' \n' | sed -n 's/.*"accounts_postgis":{"name":"\([^"]*\)".*/\1/p')
[ -n "$volume" ] || fail 'could not determine the name of the new volume; nothing was changed'
! docker volume inspect "$volume" >/dev/null 2>&1 ||
    fail "volume $volume already exists, so this was run before. Nothing was changed. Remove it only if it holds nothing you need: docker volume rm $volume"
new build postgres relay || fail 'the images could not be built; nothing was changed'

services=$(old config --services)
for service in https relay; do
    if printf '%s\n' "$services" | grep -qx "$service"; then old stop "$service"; fi
done
old up -d --wait postgres

backup=".secrets/pg-before-postgis-$(date -u +%Y%m%dT%H%M%SZ).dump"
before=$(counts old)
[ -n "$before" ] || fail 'no tables found in the old database; restart the old stack'
old exec -T postgres pg_dump -U vanishr -d vanishr --format=custom >"$backup"
[ -s "$backup" ] || fail 'the dump is empty; restart the old stack'
old stop postgres

new up -d --wait postgres || fail "the new database did not start. Remove volume $volume and start the old stack again"
new exec -T postgres pg_restore -U vanishr -d vanishr --exit-on-error --single-transaction <"$backup" ||
    fail "the restore failed. Run 'docker volume rm $volume' after removing the container, then start the old stack again"
new exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U vanishr -d vanishr -c 'ANALYZE'
after=$(counts new)
if [ "$before" != "$after" ]; then
    printf 'old:\n%s\nnew:\n%s\n' "$before" "$after" >&2
    fail "row counts differ. Do not start the relay on the new volume; start the old stack again and remove volume $volume"
fi

touch .secrets/irl-enabled
printf '%s\n' "$after"
printf 'migrate: done, every table matches. The dump %s contains personal data: delete it once the new stack is verified.\n' "$backup"
printf 'migrate: now start the stack with "-f infra/compose.irl.yml" added after the other files (infra/azure/start-host.sh does this).\n'
