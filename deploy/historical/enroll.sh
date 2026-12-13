#!/bin/sh
# Offline only. Expected identities come from independent custody, never discovery here.
set -eu
umask 077
export LC_ALL=C
test "$#" -eq 6
action=$1 kind=$2 root_id=$3 project=$4 system=$5 pair=$6
test "${#project}:${#system}:${#pair}" = 31:19:64
printf '%s\n' "$project" | grep -Exq 'cbhist-[a-f0-9]{24}'
printf '%s\n' "$system" | grep -Exq '[1-9][0-9]{18}'
printf '%s\n' "$pair" | grep -Exq '[a-f0-9]{64}'
case "$kind" in
    data) root=/var/lib/postgresql owner=999:999 ;;
    media) root=/app/media owner=10001:10001 ;;
    *) exit 1 ;;
esac
test "$(id -u):$(id -g)" = "$owner"
test -d "$root"
test ! -L "$root"
test "$(stat -c %d:%i "$root")" = "$root_id"
test "$(stat -c %u:%g "$root")" = "$owner"
cd "$root"
if test "$kind" = data; then
    test -d historical
    test ! -L historical
    test "$(stat -c %u:%g:%a historical)" = 999:999:700
    test "$(cat historical/PG_VERSION)" = 19
    control=$(pg_controldata historical)
    printf '%s\n' "$control" | grep -Eq "^Database system identifier: +$system$"
    printf '%s\n' "$control" | grep -Eq '^Database cluster state: +shut down$'
else
    test -d uploads
    test ! -L uploads
    test "$(stat -c %u uploads)" = 10001
    unsafe=$(find uploads ! -type d ! -type f -printf x -quit)
    test -z "$unsafe"
fi

marker() { printf '%s %s %s\n' "$project" "$system" "$pair"; }
case "$action" in
    preflight|enroll-once)
        test ! -e .cb-pair
        test ! -L .cb-pair
        if test "$action" = preflight; then exit 0; fi
        set -C
        marker > .cb-pair
        chmod 0444 .cb-pair
        ;;
    check) ;;
    *) exit 1 ;;
esac
test -f .cb-pair
test ! -L .cb-pair
test "$(stat -c %u:%g:%a:%h .cb-pair)" = "$owner:444:1"
marker | cmp -s - .cb-pair
