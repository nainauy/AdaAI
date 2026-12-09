#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -ne 1 ]]; then
  echo "Usage: AGE_IDENTITY=/path/to/identity.txt bash scripts/db/verify-backup.sh FILE.dump.age" >&2
  exit 2
fi
: "${AGE_IDENTITY:?Set AGE_IDENTITY to the private age identity for this backup}"
backup_file=$1
[[ -f "$backup_file" ]] || { echo "Backup file not found" >&2; exit 1; }
command -v age >/dev/null || { echo "age is required" >&2; exit 1; }
command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }

if [[ -f "$backup_file.sha256" ]]; then
  (cd "$(dirname "$backup_file")" && sha256sum -c "$(basename "$backup_file").sha256")
else
  echo "Checksum file is missing: $backup_file.sha256" >&2
  exit 1
fi

timestamp=$(date -u +%Y%m%dT%H%M%SZ)
container="adaai-restore-check-$$-$timestamp"
temporary_password="restore-check-$timestamp-$$"
cleanup() { docker rm -f "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

# This throwaway PostgreSQL instance uses tmpfs, has no published port, and is never
# attached to the project's Compose database volume.
docker run --rm --detach --network none --name "$container" \
  --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,size=${RESTORE_CHECK_TMPFS_SIZE:-2g} \
  --env POSTGRES_USER=postgres \
  --env POSTGRES_PASSWORD="$temporary_password" \
  --env POSTGRES_DB=adaai_restore \
  postgres:17-alpine >/dev/null

ready=false
for _ in $(seq 1 60); do
  if docker exec "$container" pg_isready -U postgres -d adaai_restore >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
[[ "$ready" == true ]] || { echo "Temporary PostgreSQL did not become ready" >&2; exit 1; }

age -d -i "$AGE_IDENTITY" "$backup_file" \
  | docker exec -i "$container" pg_restore -U postgres -d adaai_restore --no-owner --no-acl

migration_count=$(docker exec "$container" psql -U postgres -d adaai_restore -Atc "SELECT count(*) FROM schema_migrations")
user_count=$(docker exec "$container" psql -U postgres -d adaai_restore -Atc "SELECT count(*) FROM users")
conversation_count=$(docker exec "$container" psql -U postgres -d adaai_restore -Atc "SELECT count(*) FROM conversations")
message_count=$(docker exec "$container" psql -U postgres -d adaai_restore -Atc "SELECT count(*) FROM messages")
printf 'Restore check passed (migrations=%s users=%s conversations=%s messages=%s).\n' \
  "$migration_count" "$user_count" "$conversation_count" "$message_count"
