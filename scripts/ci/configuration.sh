#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
cb_setup

cb_image docker \
    14a8837a8e1500cc9378a70c99e92bbbef03c78f15d192120fd703e947d1538d \
    f38331965693027dd0032ad9625ad2317bad1837dfe9b3835aade38950888f51

worker="$cb_scratch/worker"
example=deploy/reset-email-worker.compose.example.yml
[[ -f $example && ! -L $example ]]
mkdir -m 755 "$worker"
cp "$example" "$worker/compose.yml"
probe=$(python3 -I -B -c 'from secrets import token_hex; print(token_hex(16))')
printf 'CB_CI_WORKER_PROBE=%s\n' "$probe" > "$worker/runtime.env"
cat > "$worker/interpolations.env" <<'ENV'
RESET_WORKER_IMAGE=registry.example.invalid/chaadbaad-backend@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
RESET_WORKER_ENV_FILE=/worker/runtime.env
RESET_WORKER_NETWORK=synthetic-ci-backend
ENV
chmod 644 "$worker/compose.yml" "$worker/runtime.env" "$worker/interpolations.env"

renderer=$(cb_create worker-config --network none --user "$(id -u):$(id -g)" \
    --mount "type=bind,src=$worker,dst=/worker,readonly" --workdir /worker \
    --entrypoint /usr/local/bin/docker-compose "$cb_image_ref" \
    --env-file /worker/interpolations.env -f /worker/compose.yml config --format json)
cb_verify_isolated "$renderer"
render_status=0
cb_attach "$renderer" > "$cb_scratch/model.json" 2> "$cb_scratch/compose-errors" || render_status=$?
if ((render_status != 0)); then
    printf 'Reset-email worker Compose configuration failed in the isolated renderer.\n' >&2
    exit "$render_status"
fi
python3 -I -B scripts/ci/verify-config.py --worker-model "$cb_scratch/model.json" "$probe"
