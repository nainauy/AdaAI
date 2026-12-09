# PostgreSQL Backup and Recovery Runbook

This runbook separates the existing local Compose database from any future production database. No backup target, schedule, key store, or production recovery environment is configured by this repository today.

## Production decision required

Before storing production data, the service owner must choose a managed PostgreSQL provider and record approved recovery objectives. Suggested starting targets, subject to approval:

- **RPO:** no more than 15 minutes of committed data loss.
- **RTO:** restore service within 4 hours.
- **Retention proposal:** 35 days of point-in-time recovery, plus periodic encrypted snapshots for a separately approved longer retention period.

These are proposals, not configured guarantees. A scheduled `pg_dump` alone cannot meet a 15-minute RPO; production needs provider-native continuous WAL/PITR backups or an equivalent managed service.

## Production setup checklist

1. Enable provider-managed encrypted backups and point-in-time recovery. Keep backup storage in a separate failure domain from the primary database.
2. Restrict restore and backup administration to named operators. Record retention, deletion, region, encryption-at-rest, and key-rotation settings.
3. Keep backup encryption keys separate from backup files. Store private keys in an approved secret manager; never commit keys, credentials, dumps, or checksums containing paths/hostnames.
4. Make a backup-success signal observable. Alert on the last successful recovery point exceeding the approved RPO, backup job failures, low storage, and key expiry/rotation failures.
5. Document the provider's point-in-time restore flow and who can approve a restore. Restore to a new isolated database first, run integrity/application checks, then switch traffic through the deployment process.
6. Perform a full restore exercise at least quarterly and after material schema/runtime changes. Record the source recovery point, elapsed restore time, row-count checks, migration status, application smoke-test result, and remediation actions.
7. Align deletion requests with backup retention. Account deletion removes primary rows immediately; encrypted backups may retain those rows until the approved backup expiry. Document and disclose that recovery copies age out on the backup schedule.

## Local Compose encrypted snapshot

The repository helper is for a manually initiated Compose PostgreSQL backup. It writes an encrypted custom-format dump and SHA-256 checksum to `.backups/` (ignored by Git). It does not upload, schedule, or provide off-site redundancy. It is not a substitute for the production managed-backup setup above.

Requirements: Docker Compose, `age`, `sha256sum`, a public `AGE_RECIPIENT`, and a protected backup destination. The database container must be named `postgres` in the selected Compose configuration.

```bash
AGE_RECIPIENT='age1…' BACKUP_DIR=/secure/adaai-backups \
  bash scripts/db/backup-postgres.sh -f docker-compose.yml
```

The backup is streamed from `pg_dump` through `age`; the script does not write a plaintext dump to disk. Do not point this local helper at production unless the provider/network/security owner has explicitly approved that operational path.

## Verify a snapshot by restoring into an isolated temporary database

The verifier checks the encrypted file checksum, decrypts it into an isolated PostgreSQL 17 container with a tmpfs data directory, restores the archive, and reports basic table counts. It does not mount or alter the Compose project database volume, publish a database port, or connect the temporary instance to the application network. Only run it on a backup file from a trusted source.

```bash
AGE_IDENTITY=/secure/keys/adaai-backup-identity.txt \
  bash scripts/db/verify-backup.sh /secure/adaai-backups/adaai-postgres-YYYYMMDDTHHMMSSZ.dump.age
```

The temporary restore requires enough Docker memory/tmpfs space for the database. Set `RESTORE_CHECK_TMPFS_SIZE` when the dump exceeds the 2 GiB default, for example `RESTORE_CHECK_TMPFS_SIZE=8g`.

A successful command verifies archive readability and that core tables can be queried; it does not prove production RTO, application compatibility, provider-side PITR, or that the chosen recovery point meets the RPO.

## Production recovery sequence

1. Declare an incident and pause writes through the normal deployment controls.
2. Restore the selected provider snapshot/PITR point to a **new** isolated database instance. Never restore over the existing primary as an exploratory step.
3. Verify migration ledger/checksums, representative user/conversation/message counts, and referential integrity. Run the application smoke checks against the isolated instance with a temporary secret set.
4. Confirm the recovery point and data-loss window with the incident owner. Preserve the original primary until recovery is accepted.
5. Switch application database configuration to the restored instance through the approved release process; monitor health, errors, latency, and provider spend.
6. Record actual RPO/RTO and follow-up actions. Remove temporary recovery infrastructure only after approval and evidence capture.

## Current status

- Encrypted local snapshot helper: implemented; not run against any database.
- Isolated restore verifier: implemented; not run.
- Managed production backup/PITR, off-site retention, alerts, scheduled execution, provider-specific restore procedure, and restore-drill evidence: still unconfigured.
- No production database has been created or accessed by this runbook work. No existing database volume was reset.
