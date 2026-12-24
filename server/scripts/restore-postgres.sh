#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to the disposable restore-test database.}"
: "${RESTORE_TARGET:?Set RESTORE_TARGET to a human-readable target label.}"
: "${RESTORE_CONFIRM:?Set RESTORE_CONFIRM to the exact RESTORE_TARGET label to proceed.}"
backup="${1:?Usage: RESTORE_TARGET=staging RESTORE_CONFIRM=staging bash scripts/restore-postgres.sh backup.dump.gpg}"

if [[ "$RESTORE_CONFIRM" != "$RESTORE_TARGET" ]]; then
  echo "RESTORE_CONFIRM must exactly match RESTORE_TARGET." >&2
  exit 2
fi
if [[ ! -f "$backup" || "$backup" != *.gpg ]]; then
  echo "Provide an existing encrypted .gpg backup file." >&2
  exit 2
fi

echo "Restoring into the database labelled '$RESTORE_TARGET'. Existing objects in that database will be replaced."
gpg --batch --decrypt --output - "$backup" |
  pg_restore --dbname="$DATABASE_URL" --clean --if-exists --no-owner --no-acl --exit-on-error --single-transaction
