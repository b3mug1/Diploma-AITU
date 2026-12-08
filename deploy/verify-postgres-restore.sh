#!/usr/bin/env bash
set -euo pipefail

fail() {
    printf 'PostgreSQL restore check failed: %s\n' "$*" >&2
    exit 1
}

[[ $# -eq 1 ]] || fail "usage: $0 /path/to/archive.dump"
archive=$1
[[ -f "$archive" && -r "$archive" && -s "$archive" ]] || fail "archive must be readable and nonempty"

container=$(docker run --detach --network none --tmpfs /var/lib/postgresql/data     --env POSTGRES_HOST_AUTH_METHOD=trust --env POSTGRES_DB=locker_restore     postgres:16-alpine) || fail "cannot start the isolated PostgreSQL container"
trap 'docker rm -f "$container" >/dev/null' EXIT
trap 'exit 1' HUP INT TERM

test_db=(docker exec -i "$container")
for ((attempt = 1; attempt <= 60; attempt++)); do
    if "${test_db[@]}" pg_isready -q -h 127.0.0.1 -U postgres -d locker_restore; then
        break
    fi
    sleep 1
done
((attempt <= 60)) || fail "isolated PostgreSQL did not become ready"

if ! "${test_db[@]}" pg_restore --exit-on-error --single-transaction     --no-owner --no-privileges -U postgres -d locker_restore     <"$archive" >/dev/null 2>&1; then
    fail "pg_restore failed in the isolated database"
fi

if ! "${test_db[@]}" psql -X -At -v ON_ERROR_STOP=1 -U postgres -d locker_restore <<'SQL'
SELECT version_num AS alembic_revision FROM public.alembic_version
WHERE version_num <> ''
\gset
\echo Restored Alembic revision: :alembic_revision
\echo Restored row counts (students|lockers|assignments):
SELECT (SELECT count(*) FROM public.students) AS students,
       (SELECT count(*) FROM public.lockers) AS lockers,
       (SELECT count(*) FROM public.assignments) AS assignments;
SQL
then
    fail "restored migration metadata or registry tables could not be verified"
fi

printf 'PostgreSQL restore verified in the isolated database.\n'
