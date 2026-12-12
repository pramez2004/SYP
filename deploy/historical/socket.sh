#!/bin/sh
# Offline candidate handoff only. The operator attests the named volume and
# exclusive custody first. Never call prepare as part of service startup.
set -eu
socket=/var/run/postgresql
test "$#" -eq 2
test "$(id -u):$(id -g)" = 999:999

verify_empty() {
    test -d "$socket"
    test ! -L "$socket"
    test "$(stat -c %u:%g "$socket")" = 999:999
    test "$(stat -c %d:%i "$socket")" = "$identity"
    entries=$(ls -A "$socket")
    test -z "$entries"
}

identity=$2
test -n "$identity"
verify_empty
case "$1" in
    prepare)
        # Five digits explicitly clear special bits on a GNU directory.
        chmod 00770 "$socket"
        verify_empty
        ;;
    check) ;;
    *) exit 1 ;;
esac
test "$(stat -c %a "$socket")" = 770
printf '%s\n' 'socket verified 999:999:770 empty'
