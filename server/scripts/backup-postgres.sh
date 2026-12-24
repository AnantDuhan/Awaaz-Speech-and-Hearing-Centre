#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${DATABASE_URL:?Set DATABASE_URL to the PostgreSQL database to back up.}"
: "${BACKUP_RECIPIENT:?Set BACKUP_RECIPIENT to the verified GPG recipient fingerprint.}"
output="${1:?Usage: bash scripts/backup-postgres.sh /secure/path/backup.dump.gpg}"

if [[ "$output" != *.gpg ]]; then
  echo "The backup output must use the .gpg extension." >&2
  exit 2
fi
if [[ -e "$output" ]]; then
  echo "Refusing to overwrite an existing backup: $output" >&2
  exit 2
fi

mkdir -p "$(dirname "$output")"
temporary="$(mktemp "$(dirname "$output")/.aawaz-backup.XXXXXX")"
trap 'rm -f "$temporary"' EXIT
pg_dump --dbname="$DATABASE_URL" --format=custom --no-owner --no-acl |
  gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_RECIPIENT" --output "$temporary"
if [[ -e "$output" ]]; then
  echo "Refusing to overwrite an existing backup: $output" >&2
  exit 2
fi
mv -n -- "$temporary" "$output"
if [[ -e "$temporary" ]]; then
  echo "Backup output was created by another process: $output" >&2
  exit 2
fi
trap - EXIT
echo "Encrypted PostgreSQL backup written to $output"
