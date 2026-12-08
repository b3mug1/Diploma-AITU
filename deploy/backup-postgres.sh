#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() {
    printf 'PostgreSQL backup failed: %s\n' "$*" >&2
    exit 1
}

[[ $# -eq 1 && $1 == /* ]] || fail "usage: $0 /absolute/backup-directory"
backup_dir=$1
[[ ! -L "$backup_dir" && -d "$backup_dir" && -O "$backup_dir" ]] ||
    fail "backup directory must exist and be owned by the backup user"
[[ $(stat -c '%a' -- "$backup_dir") == 700 ]] ||
    fail "backup directory must have mode 0700"

repo_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
cd -- "$repo_dir"
database=(docker compose -f docker-compose.prod.yml exec -T db)
exec 9>"$backup_dir/.backup.lock" || fail "cannot open backup lock"
flock -n 9 || fail "cannot acquire backup lock"

timestamp=$(date -u +%Y%m%dT%H%M%SZ)
temp_archive=$(mktemp "$backup_dir/.locker-$timestamp-XXXXXXXX") ||
    fail "cannot create temporary archive"
archive_name=${temp_archive##*/}
archive="$backup_dir/${archive_name#.}.dump"
trap 'rm -f -- "$temp_archive"' EXIT
trap 'exit 1' HUP INT TERM

if ! "${database[@]}" sh -c     'exec pg_dump --no-password --format=custom -U "$POSTGRES_USER" -d "$POSTGRES_DB"'     >"$temp_archive" 2>/dev/null; then
    fail "pg_dump failed; check that the deployment database is running and reachable"
fi

if [[ ! -s "$temp_archive" ]] || ! "${database[@]}" pg_restore --file=/dev/null     <"$temp_archive" >/dev/null 2>&1; then
    fail "pg_restore could not read the complete archive"
fi

mv -- "$temp_archive" "$archive" || fail "cannot publish the verified archive"
printf 'PostgreSQL backup created: %s\n' "${archive##*/}"

find "$backup_dir" -maxdepth 1 -type f     -name 'locker-????????T??????Z-????????.dump' -mtime +6 -delete ||
    fail "archive saved, but expiration of old backups failed"
