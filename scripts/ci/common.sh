# Shared setup for the repository-owned CI commands. Source from Bash.

cb_docker() {
    env -i PATH="$PATH" docker --config "$cb_scratch/docker" --host "unix://$cb_socket" "$@"
}

cb_cleanup() {
    local status=$? cleanup_failed=0 ids id identity name volumes
    trap - EXIT
    trap '' INT TERM
    set +e
    ids=$(cb_docker ps -a --no-trunc --filter "label=$cb_label=$cb_run" --format '{{.ID}}') || cleanup_failed=1
    while IFS= read -r id; do
        [[ -n $id ]] || continue
        identity=$(cb_docker container inspect --format '{{.Id}}|{{.Name}}|{{index .Config.Labels "org.chaadbaad.ci.run"}}' "$id")
        if [[ $identity == "$id|/$cb_run-"*"|$cb_run" ]]; then
            cb_docker rm --force "$id" >/dev/null || cleanup_failed=1
        else
            printf 'Refusing to remove a container with an unexpected CI identity.\n' >&2
            cleanup_failed=1
        fi
    done <<< "$ids"
    name="$cb_run-pgdata"
    volumes=$(cb_docker volume ls --filter "label=$cb_label=$cb_run" --format '{{.Name}}') || cleanup_failed=1
    if [[ $volumes == "$name" ]]; then
        identity=$(cb_docker volume inspect --format '{{.Name}}|{{index .Labels "org.chaadbaad.ci.run"}}' "$name")
        if [[ $identity == "$name|$cb_run" ]]; then
            cb_docker volume rm "$name" >/dev/null || cleanup_failed=1
        else
            printf 'Refusing to remove a volume with an unexpected CI identity.\n' >&2
            cleanup_failed=1
        fi
    elif [[ -n $volumes ]]; then
        printf 'Refusing to remove volumes with unexpected CI identities.\n' >&2
        cleanup_failed=1
    fi
    rm -rf -- "$cb_scratch" || cleanup_failed=1
    if ((cleanup_failed)); then
        printf 'CI resource cleanup failed for %s.\n' "$cb_run" >&2
        ((status != 0)) || status=1
    else
        printf 'Cleaned disposable resources for %s.\n' "$cb_run"
    fi
    exit "$status"
}

cb_setup() {
    local root
    root=$(git rev-parse --show-toplevel)
    cd -- "$root"
    python3 -I -B scripts/ci/verify-config.py --paths-only
    cb_socket=${CB_CI_DOCKER_SOCKET:-/var/run/docker.sock}
    if [[ $cb_socket != /* || ! -S $cb_socket ]]; then
        printf 'Set CB_CI_DOCKER_SOCKET to an accessible local Docker Unix socket.\n' >&2
        return 1
    fi
    umask 077
    cb_scratch=$(mktemp -d "${TMPDIR:-/tmp}/chaadbaad-ci.XXXXXXXX")
    cb_scratch=$(cd -- "$cb_scratch" && pwd -P)
    cb_run="chaadbaad-ci-$(basename -- "$cb_scratch" | cut -d. -f2 | tr '[:upper:]' '[:lower:]')"
    cb_label=org.chaadbaad.ci.run
    mkdir -- "$cb_scratch/docker" "$cb_scratch/source"
    # An explicit empty registry entry disables Docker's auto-detected credential store.
    printf '%s\n' '{"auths":{"https://index.docker.io/v1/":{}}}' > "$cb_scratch/docker/config.json"
    chmod 755 "$cb_scratch/source"
    cb_platform=$(cb_docker version --format '{{.Server.Os}}/{{.Server.Arch}}') || {
        rm -rf -- "$cb_scratch"
        return 1
    }
    trap cb_cleanup EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    case "$cb_platform" in
        linux/amd64|linux/arm64) ;;
        *) printf 'Unsupported Docker platform %s.\n' "$cb_platform" >&2; return 1 ;;
    esac
}

cb_image() {
    local repository=$1 amd64=$2 arm64=$3 digest identity
    case "$cb_platform" in
        linux/amd64) digest=$amd64 ;;
        linux/arm64) digest=$arm64 ;;
    esac
    cb_image_ref="docker.io/library/$repository@sha256:$digest"
    if ! cb_docker image inspect "$cb_image_ref" >/dev/null 2>&1; then
        cb_docker pull --platform "$cb_platform" "$cb_image_ref"
    fi
    identity=$(cb_docker image inspect --format '{{.Os}}/{{.Architecture}}{{range .RepoDigests}}{{println ""}}{{.}}{{end}}' "$cb_image_ref")
    if [[ ${identity%%$'\n'*} != "$cb_platform" ]] ||
        ! grep -Eq "^((docker\.io/)?library/)?$repository@sha256:$digest$" <<< "$identity"; then
        printf 'Image digest or platform did not match %s.\n' "$cb_image_ref" >&2
        return 1
    fi
    printf 'Verified %s for %s.\n' "$cb_image_ref" "$cb_platform"
}

cb_stage() {
    git ls-files -z -- "$@" > "$cb_scratch/source-paths"
    python3 -I -B - "$cb_scratch" <<'PY'
import os
from pathlib import Path
import shutil
import stat
import sys

scratch = Path(sys.argv[1])
root = Path.cwd()
for name in (scratch / "source-paths").read_bytes().split(b"\0"):
    if not name:
        continue
    relative = Path(os.fsdecode(name))
    if relative.name == ".env.example":
        continue
    if relative.parts[0] == "backend" and relative.suffix != ".py" and relative.as_posix() != "backend/requirements.txt":
        raise SystemExit("Backend CI source staging received an unexpected tracked file.")
    source = root / relative
    if source.resolve(strict=True) != source or not stat.S_ISREG(source.lstat().st_mode):
        raise SystemExit("CI source staging requires regular files without symbolic links.")
    target = scratch / "source" / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.parent.chmod(0o755)
    shutil.copyfile(source, target)
    target.chmod(0o644)
for path in (scratch / "source").rglob("*"):
    if path.is_dir():
        path.chmod(0o755)
PY
}

cb_create() {
    local name=$1
    shift
    cb_docker create --name "$cb_run-$name" --label "$cb_label=$cb_run" \
        --platform "$cb_platform" --pull never --read-only --cap-drop ALL \
        --security-opt no-new-privileges \
        --tmpfs /tmp:rw,nosuid,nodev,noexec,mode=1777,size=512m "$@"
}

cb_verify_isolated() {
    local identity
    identity=$(cb_docker container inspect \
        --format '{{.HostConfig.NetworkMode}}|{{.HostConfig.Privileged}}|{{.HostConfig.ReadonlyRootfs}}|{{len .HostConfig.PortBindings}}' "$1")
    if [[ $identity != 'none|false|true|0' ]]; then
        printf 'CI test container did not have the expected isolation settings.\n' >&2
        return 1
    fi
}

cb_attach() {
    # Waiting on a background client lets Bash handle INT and TERM during a run.
    cb_docker start --attach "$1" &
    local client=$!
    wait "$client"
}
