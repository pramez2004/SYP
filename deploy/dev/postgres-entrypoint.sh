#!/bin/sh
set -eu

invalid_passwords() {
    printf '%s\n' 'Use three distinct 64-character lowercase hex database passwords.' >&2
    exit 1
}

# Reject configuration errors before the image creates PG_VERSION and runs bootstrap SQL.
for password in "$POSTGRES_PASSWORD" "$CB_MIGRATE_PASSWORD" "$CB_APP_PASSWORD"; do
    [ "${#password}" -eq 64 ] || invalid_passwords
    case "$password" in
        *[!0123456789abcdef]*) invalid_passwords ;;
    esac
done

[ "$POSTGRES_PASSWORD" != "$CB_MIGRATE_PASSWORD" ] &&
    [ "$POSTGRES_PASSWORD" != "$CB_APP_PASSWORD" ] &&
    [ "$CB_MIGRATE_PASSWORD" != "$CB_APP_PASSWORD" ] || invalid_passwords

exec /usr/local/bin/docker-entrypoint.sh "$@"
