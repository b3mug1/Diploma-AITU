#!/usr/bin/env bash
# Installed on the server as ~/bin/aitu-deploy and started by the GitHub Actions key only.
# Reads a .tar.gz with backend/, frontend/ (including dist/) and docker-compose.prod.yml from stdin.
# Never touches Caddyfile, .env or the database volume.
set -euo pipefail

APP=${AITU_APP_DIR:-$HOME/aitu-lockers}
BACKUPS=${AITU_BACKUP_DIR:-$HOME/backups/aitu-lockers-auto}
KEEP=5
IMAGE=aitu-lockers-prod

exec 9>"$HOME/.aitu-deploy.lock"
flock -w 600 9

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
tar -xzf - --no-same-owner -C "$work"
for path in backend/Dockerfile frontend/Dockerfile.prod frontend/dist/index.html docker-compose.prod.yml; do
  [ -f "$work/$path" ] || { echo "The archive has no $path" >&2; exit 1; }
done

cd "$APP"
if ! cmp -s <(tr -d '\r' < docker-compose.prod.yml) <(tr -d '\r' < "$work/docker-compose.prod.yml"); then
  echo "docker-compose.prod.yml has changed. Review and update it on the server by hand, then run the deployment again." >&2
  exit 1
fi

changed=()
for part in backend frontend; do
  diff -rq "$part" "$work/$part" > /dev/null || changed+=("$part")
done
if [ ${#changed[@]} -eq 0 ]; then echo "Already up to date."; exit 0; fi
echo "Changed: ${changed[*]}"

dc() { docker compose -f docker-compose.prod.yml "$@" < /dev/null; }
has_changed() { [[ " ${changed[*]} " == *" $1 "* ]]; }

images=()
if has_changed backend; then images+=(backend migrate); fi
if has_changed frontend; then images+=(frontend); fi

backup="$BACKUPS/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$backup"
chmod 700 "$BACKUPS" "$backup"
if has_changed backend; then
  dc exec -T db pg_dump -U locker -d locker_management -Fc > "$backup/db.dump"
  [ -s "$backup/db.dump" ]
fi
for image in "${images[@]}"; do docker tag "$IMAGE-$image:latest" "$IMAGE-$image:rollback"; done

start() {
  if has_changed backend; then
    dc up -d --no-deps --no-build --wait --wait-timeout 120 backend || return 1
  fi
  # nginx resolves the backend address once at startup, so it restarts after a backend change too.
  dc up -d --no-deps --no-build --force-recreate --wait --wait-timeout 120 frontend
}

release() {
  dc build "${images[@]}" || return 1
  if has_changed backend; then dc run --rm --no-deps migrate || return 1; fi
  start
}

for part in "${changed[@]}"; do
  mv "$part" "$backup/$part"
  mv "$work/$part" "$part"
done

if ! release; then
  echo "Deployment failed, restoring the previous version." >&2
  for part in "${changed[@]}"; do rm -rf "${part:?}"; cp -a "$backup/$part" "$part"; done
  for image in "${images[@]}"; do docker tag "$IMAGE-$image:rollback" "$IMAGE-$image:latest"; done
  start || echo "The previous version did not start either. Check the server." >&2
  echo "Applied migrations are not reverted. Database copy, if the backend changed: $backup/db.dump" >&2
  exit 1
fi

find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d | sort | head -n "-$KEEP" | xargs -r rm -rf
echo "Deployed."
