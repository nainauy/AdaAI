#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${AGE_RECIPIENT:?Set AGE_RECIPIENT to the age public recipient used by your approved backup key}"
command -v docker >/dev/null || { echo "docker is required" >&2; exit 1; }
command -v age >/dev/null || { echo "age is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }

backup_dir=${BACKUP_DIR:-./.backups}
pg_user=${PGUSER:-adaai}
pg_database=${PGDATABASE:-adaai}
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$backup_dir"
chmod 700 "$backup_dir"

output="$backup_dir/adaai-postgres-$timestamp.dump.age"
if [[ -e "$output" ]]; then
  output="$backup_dir/adaai-postgres-$timestamp-$$.dump.age"
fi
temporary=$(mktemp "$backup_dir/.adaai-backup.XXXXXX")
trap 'rm -f "$temporary"' EXIT

# Pass any Docker Compose options (for example, -f compose.prod.yml) before this command.
# Encryption happens in the pipeline; no plaintext dump is written to disk.
docker compose "$@" exec -T postgres pg_dump -U "$pg_user" -d "$pg_database" -Fc \
  | age -r "$AGE_RECIPIENT" -o "$temporary"

chmod 600 "$temporary"
mv "$temporary" "$output"
sha256sum "$output" > "$output.sha256"
chmod 600 "$output.sha256"
printf 'Encrypted PostgreSQL backup created: %s\n' "$output"
