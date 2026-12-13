#!/bin/sh
# Read-only precondition on the already identified, exclusively held Linux volume.
set -eu
export LC_ALL=C
test "$#" = 1
test "${#1}" = 19
printf '%s\n' "$1" | grep -Eq '^[1-9][0-9]{18}$'
cd /var/lib/postgresql
test -d historical && test ! -L historical || exit 1
control=$(pg_controldata historical 2>&1)
case "$control" in *'WARNING:'*|*'warning:'*) exit 1 ;; esac
printf '%s\n' "$control" | grep -Eq "^Database system identifier: +$1$"
printf '%s\n' "$control" | grep -Eq '^Database cluster state: +shut down$' || {
    echo 'Unclean control state' >&2
    exit 1
}
