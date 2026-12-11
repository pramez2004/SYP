#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
cb_setup

cb_image node \
    4bd6219054c8bebcd26a66bfd8ca0bd6e1024b4b97474c59bb7ee3bbcbef4fe8 \
    b3e8b37cd3102ef30c77d039f15baffe72c18fa23058c6e18b75a2e2faaad2e3
node_image=$cb_image_ref
mkdir -m 755 "$cb_scratch/npm"
for file in package.json package-lock.json; do
    [[ -f mobile/$file && ! -L mobile/$file ]]
    cp "mobile/$file" "$cb_scratch/npm/$file"
    chmod 644 "$cb_scratch/npm/$file"
done
verifier="$cb_scratch/verify-mobile.cjs"
[[ -f scripts/ci/verify-mobile.cjs && ! -L scripts/ci/verify-mobile.cjs ]]
cp scripts/ci/verify-mobile.cjs "$verifier"
chmod 644 "$verifier"
verify_mount="type=bind,src=$verifier,dst=/verify-mobile.cjs,readonly"
npm_mount="type=bind,src=$cb_scratch/npm,dst=/app/mobile"
common=(--user "$(id -u):$(id -g)" --workdir /app/mobile)

preflight=$(cb_create npm-lock "${common[@]}" --network none --mount "$npm_mount,readonly" --mount "$verify_mount" \
    --entrypoint /usr/local/bin/node "$node_image" /verify-mobile.cjs lock /app/mobile)
cb_verify_isolated "$preflight"
cb_attach "$preflight"

prepare=$(cb_create npm "${common[@]}" --network bridge --mount "$npm_mount" --entrypoint /bin/bash \
    "$node_image" -euo pipefail -c '
        test "$(node --version)" = v24.14.0
        test "$(npm --version)" = 11.9.0
        : > /tmp/npm-user.config
        : > /tmp/npm-global.config
        npm ci --ignore-scripts --no-audit --no-fund --engine-strict \
            --registry=https://registry.npmjs.org/ --cache=/tmp/npm-cache \
            --userconfig=/tmp/npm-user.config --globalconfig=/tmp/npm-global.config
    ')
cb_attach "$prepare"

cb_stage mobile
for file in package.json package-lock.json; do
    cmp -s "$cb_scratch/npm/$file" "$cb_scratch/source/mobile/$file"
done
# Assemble one read-only mount so Docker Desktop never creates a nested host mountpoint.
mv "$cb_scratch/npm/node_modules" "$cb_scratch/source/mobile/node_modules"
suite=$(cb_create mobile "${common[@]}" --network none --mount "$verify_mount" --entrypoint /bin/bash \
    --mount "type=bind,src=$cb_scratch/source/mobile,dst=/app/mobile,readonly" \
    "$node_image" -euo pipefail -c '
        test "$(node --version)" = v24.14.0
        node /verify-mobile.cjs locales "$PWD"
        node node_modules/typescript/bin/tsc --noEmit
        cd /app
        node --test --test-reporter=tap mobile/tests/*.test.cjs | tee /tmp/mobile.tap
        node /verify-mobile.cjs test-report /tmp/mobile.tap
    ')
cb_verify_isolated "$suite"
cb_attach "$suite"
