# Testing standards

Select checks based on changed behavior and the approved workflow level. Define regressions before high-risk implementation. Cover happy paths, invalid input, role and object boundaries, state transitions, retries, failure recovery, and concurrency where relevant. Preserve meaningful assertions when a test fails. Record any skipped case and why.

## CI quality gates

[CI quality gates](../../.github/workflows/ci.yml) defines four independent GitHub-hosted Ubuntu 24.04 jobs for pushes to `main`, pull requests and manual dispatch. The workflow has read-only repository contents access and disables checkout credential persistence. It uses no repository secrets, shared dependency caches, uploaded artifacts or deployment steps.

Run the equivalent gates from a clean checkout on a supported workstation with Bash, Git, Python 3 and Docker Engine. Compose is supplied by a pinned image. The container commands support Linux amd64 and arm64 daemons. Use a local Docker Unix socket authorized for disposable resources. The default is `/var/run/docker.sock`. On Docker Desktop, supply the local daemon's absolute socket path using `CB_CI_DOCKER_SOCKET` and allow the daemon to read the selected temporary directory. No development database or Compose project is needed.

```bash
bash scripts/ci/backend.sh sqlite
bash scripts/ci/backend.sh postgres
bash scripts/ci/mobile.sh
bash scripts/ci/configuration.sh
```

- The backend commands use Python 3.12.16 and the complete [CI wheel lock](../../backend/requirements-ci.lock). Dependency preparation downloads only binary wheels with required SHA-256 checks. The isolated test container uses an offline virtual environment, verifies the application requirements against the installed set and runs `pip check`. Keep the CI lock aligned with approved application dependency decisions.
- The SQLite job runs Django system checks, migration drift detection and the full isolated suite, including the 14 isolation checks. Only the qualified PostgreSQL-only suites and their documented skip reasons listed in the backend command may skip.
- The PostgreSQL job retains the disposable PostgreSQL 16.15 topology described below. It uses two network-isolated containers and a new owner-only Unix socket. The Django runner verifies the cluster before creating, migrating and dropping its fresh database. The gate checks stock database inventory and active test connections again after test execution and allows zero skips. Full logs identify the applied migrations and executed concurrency cases.
- The mobile command uses Node 24.14.0 and npm 11.9.0. It validates the lock in an offline container before a separate preparation container runs `npm ci --ignore-scripts`. An offline container runs the repository's TypeScript compiler with `--noEmit` and `node --test --test-reporter=tap mobile/tests/*.test.cjs` from the root of the staged project. It fails for regression failures, skipped or todo tests, and duplicate reported names. The equivalent development command is `node --test mobile/tests/*.test.cjs` from the repository root.
- The localization verifier checks EN/NE object and array structure, duplicate explicit properties, string leaves and named placeholder multiplicity. Use `node scripts/ci/verify-mobile.cjs locales mobile` with clean installs already present. TypeScript checks references where they use the typed language context. Dynamic strings and runtime lookups are outside the static verifier's coverage.
- The configuration job checks tracked filenames and synthetic Git ignore probes. These checks cover specific credential filename patterns. They provide no content-based secret scanning. Compose renders the reset-email worker example in an unprivileged offline container with only a read-only directory of synthetic input files. The host validates the JSON model and its run-specific marker without printing the rendered contents. The worker's mocked runtime tests remain in Django's full regression suite.

The Docker invocation uses a task-local client configuration and run-specific labels. Test containers have read-only roots, no network interface beyond loopback, no published ports, no host Docker socket, and only the required source and scratch mounts. Exit and normal interrupt handling remove the labeled containers, the PostgreSQL scratch volume, and private temporary data. The public base images may remain in the local image cache. After a forced process or daemon stop, use the reported run identity and exact resource labels for targeted recovery.

For failures, rerun the failing job's command from the same revision. Inspect the first failing command and its test output. A drift failure requires a review of the model and migration change. A package error requires comparing the pinned artifact or lock, runner architecture and registry availability. A PostgreSQL initialization or cleanup error requires verifying the unique task resource identity before recovery. The [task record](../tasks/CB-OPS-001-automated-ci-quality-gates.md) lists runtime image seals and the hosted verification gate.

## Local commands

Run backend commands from `backend/` and mobile commands from `mobile/`. Use the existing local environment. If a dependency or service is unavailable, record the blockage and get authorization before installing or changing configuration.

| Check | Command and scope |
| --- | --- |
| Django system check | `./venv/bin/python -E -B manage.py check --settings=config.settings_test` in the isolated environment below. This checks Django wiring. PostgreSQL configuration and behavior require separate evidence. |
| Model-to-migration drift | `./venv/bin/python -E -B manage.py makemigrations --check --dry-run --settings=config.settings_test` in the isolated environment below. This checks model drift. Record PostgreSQL history or migration application separately when needed. |
| Backend API regression suite | `./venv/bin/python -E -B manage.py test --noinput` with in-memory SQLite. |
| Mobile TypeScript | `test -x node_modules/.bin/tsc && npm_config_offline=true npm_config_logs_max=0 npx --no-install tsc --noEmit` |
| Mobile static rules | Compare EN/NE leaf keys and per-key placeholders. Verify the exact AsyncStorage pin in manifest and lockfile. Inspect affected paths for static `COLORS`, hardcoded colors, and raw emoji. Record scope and existing exceptions. |
| Documentation and Git | `git diff --check`, `git diff --cached --check`, and whitespace/link checks for new untracked documents. Confirm the branch, HEAD, and [review snapshot](development-workflow.md#review-snapshots) at handoff. |

## Isolated backend verification

### SQLite

From `backend/`, use the existing project virtual environment. A fresh checkout needs the dependencies from `backend/requirements.txt` and needs no local environment file or real credentials. On Windows, use `.\venv\Scripts\python.exe` for the SQLite commands below.

| Scope | Command |
| --- | --- |
| Fast isolation checks | `./venv/bin/python -E -B manage.py test config.tests --noinput` |
| Individual test | `./venv/bin/python -E -B manage.py test config.tests.ProviderSafetyTests.test_email_stays_in_memory --noinput` |
| Complete backend suite | `./venv/bin/python -E -B manage.py test --noinput` |
| Explicit SQLite profile | `./venv/bin/python -E -B manage.py test --settings=config.settings_test --noinput` |
| Django system checks | `./venv/bin/python -E -B manage.py check --settings=config.settings_test` |
| Local migration drift | `./venv/bin/python -E -B manage.py makemigrations --check --dry-run --settings=config.settings_test` |

The test command pins its settings before Django loads applications, ignoring an inherited `DJANGO_SETTINGS_MODULE`. SQLite and PostgreSQL test settings share environment-free application settings. The test profiles configure synthetic keys and provider endpoints directly, with Groq disabled until a test opts in with a synthetic key. Runtime commands continue to use the normal settings and python-decouple discovery. Explicitly select the SQLite test profile when running `check` or the migration drift check.

Django uses an in-memory database, local-memory cache and email outbox. Media, static output and spilled uploads use a private per-process directory under `/tmp` on POSIX and under Python's selected temporary directory on other platforms. The directory is removed on normal process exit, including test failure. An abrupt process kill can prevent that cleanup. Clean up only the known temporary directory from that process if needed. The filesystem tests for the optional PostgreSQL profile require POSIX and are skipped on other platforms. The mocked PostgreSQL safety checks still run there.

### Provider tests

Mock eSewa status, Khalti initiation and lookup, and Groq chat and vision before transport. Patch the provider's `urllib.request.urlopen` or its request helper and assert the request fields and response handling. Use `django.core.mail.outbox` to verify captured email. A test can use `override_settings` for synthetic provider configuration.

The test process installs a Python audit hook before application startup. It rejects unmocked `urllib` requests, Python socket connections and datagram sends, and socket DNS lookup events. It raises `UnexpectedNetworkCall` so provider fallback handlers cannot silently consume the failure. The guard leaves existing mocks effective and does not install a system firewall. Native networking such as libpq, independently launched subprocesses, and a browser opening provider forms, remote images, or API documentation CDN URLs are outside the guard.

If a test reports `UnexpectedNetworkCall`, use the reported audit event to find the call and add a mock at the provider boundary. If the settings guard rejects a flag, rerun with the documented test profile and Django's configured runner. For media or dotenv isolation failures, rerun `config.tests.EntrypointTests` and inspect the failing assertion without dumping environment values. Live or sandbox integrations require separate authorization.

### Opt-in PostgreSQL 16

Use this profile after the Product Owner authorizes and an operator verifies a dedicated, fresh PostgreSQL 16 cluster reserved for this task. The development Compose project uses persistent application storage. Local server and client versions can be checked with `postgres --version` and `psql --version` before choosing tooling. Provisioning and starting the test cluster require separate authorization.

The operator supplies these properties before connecting:

- Use a fresh owner-only directory on a POSIX host. Supply its canonical absolute path, with no symlinks, as `CB_TEST_PG_ROOT`. Use subdirectories `data/` and `socket/`, all owned by the test process user with mode `0700`.
- Initialize PostgreSQL 16 in `data/` with only the stock `postgres`, `template0` and `template1` databases. Start it with `listen_addresses = ''`, `unix_socket_directories` set to the absolute `socket/` path, and `cluster_name = 'chaadbaad-disposable-test'`. Use synthetic authentication limited to this private socket.
- Set `CB_TEST_PG_PORT` to the cluster socket port, `CB_TEST_PG_USER` to its dedicated bootstrap role, and `CB_TEST_PG_PASSWORD` only if authentication calls for it. An alternative role needs `CREATEDB` and permission to read server identity settings such as `data_directory`. Set `CB_TEST_PG_DISPOSABLE=1` after verifying the instance and authorization.
- Keep the private root and socket exclusively assigned for the test run. Check the data directory and socket lock metadata against the authorized instance before invoking the runner.

```bash
./venv/bin/python -E -B manage.py test --settings=config.settings_test_postgres --noinput
```

Supply a Django label after `test` for a focused run. The profile checks the PostgreSQL 16 cluster metadata and socket before any connection. Its first connection uses `postgres` for a read-only identity and freshness check. The runner locks out a second test runner, creates one random database, lets Django apply migrations there, and drops only that database through the same verified control connection. The runner handles creation and cleanup itself, so its internal Django `keepdb` prevents duplicate creation or deletion by Django. The command rejects a user-supplied `--keepdb` or more than one Django worker. The runner strips ambient libpq `PG*` settings and uses explicit socket credentials. It has no runtime database or database URL fallback.

If the preflight fails, verify ownership, permissions, socket files, server version, the cluster marker, and the required role without printing credentials. If process termination interrupts cleanup, the remaining database makes future runs fail the freshness check. Have the authorized operator verify the disposable cluster and resolve cleanup before retrying. Never reuse an application cluster based on a database-name prefix.

### Disposable Docker PostgreSQL 16

The CI entrypoint above is the maintained automation for clean checkouts. The procedure below documents the original CB-QA-001 verification and remains available for reproducing that historical setup.

R4 verified this topology on Docker Desktop Engine 29.8.0 with a Linux ARM64 daemon. Use Bash, Git, a host Python 3 with its standard library, Docker Engine with BuildKit, and an authorized local Docker context. On Docker Desktop, allow the daemon to read the selected scratch directory. Start from the repository root in a clean checkout of the approved, published revision containing the CB-QA-001 runner. The candidate under review remains unstaged. An older clone needs the published revision before these steps can run. The procedure below uses only the checkout, the pinned images, and the public package artifacts. R5 reviewed the procedure against R4 evidence without a new execution from a fresh clone. Windows runtime remains unverified.

Obtain authorization for the disposable containers and volume, image acquisition if needed, and wheel downloads. Use the existing PostgreSQL 16.15 Alpine ARM64 image if present. A clean Docker Engine can acquire that same immutable image with separate permission. Keep the development Compose project and its volumes out of this procedure. Use a local Docker client context without credential-bearing proxy or daemon defaults. The build and container commands explicitly clear Docker proxy injection.

In a new Bash session, replace the two placeholders with your authorized local Docker context and the full approved Git commit ID. Keep the same session for the preparation commands.

```bash
set -euo pipefail
context=AUTHORIZED_DOCKER_CONTEXT
revision=APPROVED_FULL_COMMIT_ID
d() { docker --context "$context" "$@"; }

test "$(git rev-parse HEAD)" = "$revision"
test -z "$(git status --porcelain --untracked-files=all)"
test "$(d version --format '{{.Server.Os}}/{{.Server.Arch}}')" = linux/arm64
d buildx version
umask 077
scratch="$(mktemp -d /tmp/cbqa.XXXXXXXX)"
scratch="$(cd "$scratch" && pwd -P)"
run="cbqa-$(basename "$scratch" | LC_ALL=C tr '[:upper:]' '[:lower:]' | cut -d. -f2)"
[[ "$run" =~ ^cbqa-[a-z0-9]{8}$ ]]
proxy_vars=(HTTP_PROXY HTTPS_PROXY FTP_PROXY ALL_PROXY NO_PROXY http_proxy https_proxy ftp_proxy all_proxy no_proxy)
mkdir "$scratch/build" "$scratch/source"
chmod 755 "$scratch/source"

pg_ref='docker.io/library/postgres@sha256:f4610795587492cd4fb887c2dc3de301b813278bb6f616992061141b5f15ac36'
pg_id='sha256:7a8050e52090c5f77effbe7e0cbed4a0587306776c3f26dc99933a63c619eaf1'
base='docker.io/library/python@sha256:209c477b2d5268b578d813ae5a4668682b55252a5b32ad1148dd49e937119101'

# On an authorized Engine that lacks the exact PostgreSQL image:
# d pull --platform linux/arm64 "$pg_ref"
test "$(d image inspect --platform linux/arm64/v8 --format '{{.Id}}|{{.Os}}|{{.Architecture}}' "$pg_ref")"     = "$pg_id|linux|arm64"
```

For a rebuild, create the scratch lock below. R4 captured the full dependency graph. The 20 versions from the verified host environment stayed pinned, and `typing-extensions==4.15.0` satisfies the existing psycopg and referencing dependency markers on Python 3.12. The host virtual environment and host package configuration are outside the build context.

```bash
cat > "$scratch/build/requirements.lock" <<'LOCK'
asgiref==3.13.0 --hash=sha256:f9596a2434512686473d50f96ff6207fbba49ae1a785dfac614df4aeb085674d
attrs==26.1.0 --hash=sha256:c647aa4a12dfbad9333ca4e71fe62ddc36f4e63b2d260a37a8b83d2f043ac309
django==5.2.19 --hash=sha256:5965d974a5218a2b68a11dd1276434707f23886525c23f0598eccedaf4f4ca00
django-cors-headers==4.9.0 --hash=sha256:15c7f20727f90044dcee2216a9fd7303741a864865f0c3657e28b7056f61b449
djangorestframework==3.18.3 --hash=sha256:8544bb674846731b1e3c9b309236ee1dc412905a0aa725be2ec193ca950a7d12
djangorestframework-simplejwt==5.5.1 --hash=sha256:2c30f3707053d384e9f315d11c2daccfcb548d4faa453111ca19a542b732e469
drf-spectacular==0.30.0 --hash=sha256:006cf5921ebe20a9bd24f7c846261ebbf78780be5961b0d6e87afaa82afd62ff
inflection==0.5.1 --hash=sha256:f38b2b640938a4f35ade69ac3d053042959b62a0f1076a5bbaa1b9526605a8a2
jsonschema==4.26.0 --hash=sha256:d489f15263b8d200f8387e64b4c3a75f06629559fb73deb8fdfb525f2dab50ce
jsonschema-specifications==2025.9.1 --hash=sha256:98802fee3a11ee76ecaca44429fda8a41bff98b00a0f2838151b113f210cc6fe
pillow==10.4.0 --hash=sha256:f5b92f4d70791b4a67157321c4e8225d60b119c5cc9aee8ecf153aace4aad4ef
psycopg==3.3.9 --hash=sha256:d2d7d04a1ce6dab4f5b27316bea3b52585cafa2f2d631e5b09dd69823f5c26f6
psycopg-binary==3.3.9 --hash=sha256:b081348d8992af26e9b252f04876c286428418a6b7845d8d4caae2044b259668
pyjwt==2.15.1 --hash=sha256:42d59d631f7768a1028a64c7ff581a9bf7519804daf91fc5b6c56e30eec5e193
python-decouple==3.8 --hash=sha256:d0d45340815b25f4de59c974b855bb38d03151d81b037d9e3f463b0c9f8cbd66
pyyaml==6.0.4 --hash=sha256:45e37dd647db9d67b757444c74060c064ace5fdaa08f42bf4fda3812275d423e
referencing==0.37.0 --hash=sha256:381329a9f99628c9069361716891d34ad94af76e461dcb0335825aecc7692231
rpds-py==2026.9.1 --hash=sha256:2693b2728bbcc48d09a981a356954b0c47c53ff25b545856f28a889ea619f69a
sqlparse==0.6.1 --hash=sha256:3be5a72d04c873d690d7c6dedd33d6fae2ef82759881ceec02fc2efd0cba564f
typing-extensions==4.15.0 --hash=sha256:f0fa19c6845758ab08074a0cfa8b7aecb71c999ca73d62883bc25cc018c4e548
uritemplate==4.2.0 --hash=sha256:962201ba1c4edcab02e60f9a0d3821e82dfc5d2d6662a21abd533879bdb8a686
LOCK
```

Acquire only wheels matching the pinned hashes from public PyPI release metadata. This runs on the host before the offline build and needs no host Python packages. The hashes select the exact R4 artifacts, including Linux ARM64 wheels for native packages. Stop if an artifact is unavailable or its digest differs.

```bash
python3 -I -B - "$scratch/build" <<'PY'
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit
from urllib.request import ProxyHandler, build_opener

build = Path(sys.argv[1])
wheelhouse = build / "wheels"
wheelhouse.mkdir(mode=0o700)
opener = build_opener(ProxyHandler({}))


def read_https(url, host, limit):
    endpoint = urlsplit(url)
    if endpoint.scheme != "https" or endpoint.netloc != host:
        raise SystemExit(f"Unexpected download endpoint for {host}")
    with opener.open(url, timeout=30) as response:
        effective = urlsplit(response.geturl())
        if effective.scheme != "https" or effective.netloc != host:
            raise SystemExit(f"Unexpected response endpoint for {host}")
        content = response.read(limit + 1)
    if len(content) > limit:
        raise SystemExit(f"Oversize download from {host}")
    return content


for line in (build / "requirements.lock").read_text().splitlines():
    match = re.fullmatch(r"([a-z0-9-]+)==([0-9.]+) --hash=sha256:([0-9a-f]{64})", line)
    if not match:
        raise SystemExit("Malformed wheel pin")
    name, version, expected = match.groups()
    url = f"https://pypi.org/pypi/{name}/{version}/json"
    release = json.loads(read_https(url, "pypi.org", 4 * 1024 * 1024))
    matches = [
        file for file in release["urls"]
        if file["packagetype"] == "bdist_wheel" and file["digests"]["sha256"] == expected
    ]
    if len(matches) != 1:
        raise SystemExit(f"Pinned wheel missing or ambiguous for {name} {version}")
    entry = matches[0]
    filename = entry["filename"]
    if not re.fullmatch(r"[A-Za-z0-9_.+-]+\.whl", filename):
        raise SystemExit(f"Unexpected wheel name for {name}")
    data = read_https(entry["url"], "files.pythonhosted.org", entry["size"])
    if len(data) != entry["size"] or sha256(data).hexdigest() != expected:
        raise SystemExit(f"Wheel integrity check failed for {name}")
    with (wheelhouse / filename).open("xb") as output:
        output.write(data)
PY

cat > "$scratch/build/.dockerignore" <<'DOCKERIGNORE'
**
!Dockerfile
!requirements.lock
!wheels/
!wheels/*.whl
DOCKERIGNORE
cat > "$scratch/build/Dockerfile" <<'DOCKERFILE'
FROM docker.io/library/python@sha256:209c477b2d5268b578d813ae5a4668682b55252a5b32ad1148dd49e937119101
LABEL com.chaadbaad.task="CB-QA-001-R4"
COPY requirements.lock /opt/cbqa/
RUN --mount=type=bind,source=wheels,target=/wheelhouse,ro \
    python -I -m pip --isolated install --no-index --disable-pip-version-check --no-cache-dir \
        --only-binary=:all: --find-links=/wheelhouse --require-hashes --requirement=/opt/cbqa/requirements.lock \
    && python -I -m pip --isolated check \
    && test -r /usr/share/zoneinfo/Asia/Kathmandu
WORKDIR /app
DOCKERFILE
d pull --platform linux/arm64 "$base"
build_proxy_args=()
for key in "${proxy_vars[@]}"; do build_proxy_args+=(--build-arg "$key="); done
d build --network none --platform linux/arm64 --progress plain "${build_proxy_args[@]}" \
    --iidfile "$scratch/runner.iid" --tag "cbqa-runner:$run" "$scratch/build"
runner="$(cat "$scratch/runner.iid")"
```

If reusing the retained R4 runner, skip wheel acquisition and the build. Verify the immutable ID even when using the original local tag. The R4 runner OCI index is the ID below and its Linux ARM64 platform manifest is `sha256:7a45b2777c594d0368d787a46aa37e8a1bdc967b63a10f772dc72ea006f3ec89`. A fresh rebuild can produce a different OCI ID. Record its image ID and platform with the pinned base and wheel hashes.

```bash
runner='sha256:38d8e2d465cfed938e305d8066e5569e9bb5f2ea77d10db750406f5095cb9291'
test "$(d image inspect --format '{{.Id}}|{{.Os}}|{{.Architecture}}' "$runner")" \
    = "$runner|linux|arm64"
```

Capture only the runner's source files from the reviewed Git tree. The allowlist accepts Python source under `backend/apps/` and `backend/config/` plus the entrypoint and dependency declarations. It excludes local databases, environment files, media, host virtual environments, caches and ignored artifacts by construction. Review the selected names and abort if an unexpected tracked file appears. Bind the resulting per-file hashes and modes to the approved revision. For an uncommitted candidate, prepare a verified source capture using the [review snapshot workflow](development-workflow.md#capture-and-inspect-review-content) before mounting it.

```bash
git archive --format=tar "$revision" backend/apps backend/config backend/manage.py \
    backend/requirements.txt > "$scratch/backend.tar"
python3 -I -B - "$scratch" <<'PY'
from hashlib import sha256
from pathlib import Path, PurePosixPath
import sys
import tarfile

scratch = Path(sys.argv[1])
root = scratch / "source"
records = []
with tarfile.open(scratch / "backend.tar") as archive:
    for entry in archive:
        path = PurePosixPath(entry.name)
        if entry.isdir():
            continue
        fixed = path.as_posix() in {"backend/manage.py", "backend/requirements.txt"}
        python_source = path.parts[:2] in {("backend", "apps"), ("backend", "config")} and path.suffix == ".py"
        if (not entry.isfile() or not (fixed or python_source)
                or any(part.startswith(".") or part in {"venv", "media", "__pycache__"} for part in path.parts)
                or any(not part.replace("_", "").replace("-", "").replace(".", "").isalnum() for part in path.parts)):
            raise SystemExit(f"Unexpected backend archive entry: {entry.name}")
        relative = path.relative_to("backend")
        data = archive.extractfile(entry).read()
        output = root / relative
        output.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        with output.open("xb") as handle:
            handle.write(data)
        mode = 0o755 if entry.mode & 0o100 else 0o644
        output.chmod(mode)
        records.append(f"{mode:o}\t{sha256(data).hexdigest()}\t{relative.as_posix()}")
for directory in root.rglob("*"):
    if directory.is_dir():
        directory.chmod(0o755)
manifest = root / ".cbqa-source"
manifest.write_text("\n".join(sorted(records)) + "\n", encoding="ascii")
manifest.chmod(0o644)
PY
```

Use a fresh labeled volume and two labeled containers. Both use `--network none`, read-only root filesystems, and no published ports, Compose mounts, or Docker socket mount. Only PostgreSQL writes to the scratch volume. The PostgreSQL image's declared default volume is covered by tmpfs. Initialization briefly uses only the filesystem and UID capabilities needed to prepare the new cluster, then drops to the PostgreSQL user. The cluster uses local peer authentication and only the three stock databases before testing. The dedicated test role has `LOGIN`, `CREATEDB`, and `pg_read_all_settings`. Bootstrap access is closed before testing.

The subshell scopes resource creation and cleanup. It records identities, validates the new resources, checks the stock database inventory after Django exits even on failure, and removes only resources whose exact IDs or volume name and task labels still match. Preserve the sanitized output before deleting the private scratch directory.

```bash
(
set -euo pipefail
label=com.chaadbaad.cbqa.run
label_format='{{index .Config.Labels "com.chaadbaad.cbqa.run"}}'
volume_label_format='{{index .Labels "com.chaadbaad.cbqa.run"}}'
volume="$run-data"
pg_name="$run-pg"
app_name="$run-django"
pg=''
app=''
created_volume=''
failed_cleanup=0
volumes() { d volume ls --format '{{.Name}}' | LC_ALL=C sort; }
inventory() {
    ids="$(d ps -aq --no-trunc)"
    if test -n "$ids"; then
        while IFS= read -r existing; do
            d container inspect --format '{{.Id}}|{{.Name}}|{{.Image}}|{{.State.Status}}|{{.State.StartedAt}}|{{.RestartCount}}' "$existing"
        done <<< "$ids" | LC_ALL=C sort
    fi
    volumes
}
inventory > "$scratch/before.txt"
volumes > "$scratch/volumes-before.txt"
for name in "$pg_name" "$app_name"; do
    test -z "$(d ps -a --filter "name=^/$name$" --format '{{.ID}}')"
done
test -z "$(d volume ls --filter "name=^$volume$" --format '{{.Name}}')"

cleanup() {
    status=$?
    trap - EXIT
    set +e
    for id in "$app" "$pg"; do
        test -n "$id" || continue
        if test "$(d container inspect --format "{{.Id}}|$label_format" "$id")" != "$id|$run"; then
            printf 'Container identity mismatch: %s\n' "$id" >&2
            failed_cleanup=1
            continue
        fi
        if test "$(d container inspect --format '{{.State.Running}}' "$id")" = true; then
            d stop --time 12 "$id" || failed_cleanup=1
        fi
        if test "$(d container inspect --format '{{.State.Running}}' "$id")" != false ||
            ! d container rm "$id"; then
            failed_cleanup=1
        fi
    done
    if test -n "$created_volume"; then
        if test "$(d volume inspect --format "{{.Name}}|$volume_label_format" "$volume")" != "$volume|$run"; then
            printf 'Volume identity mismatch: %s\n' "$volume" >&2
            failed_cleanup=1
        elif ! d volume rm "$volume"; then
            failed_cleanup=1
        fi
    fi
    inventory > "$scratch/after.txt" || failed_cleanup=1
    cmp "$scratch/before.txt" "$scratch/after.txt" || failed_cleanup=1
    test "$failed_cleanup" = 0 || exit 1
    exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

created_volume="$(d volume create --label "$label=$run" "$volume")"
test "$created_volume" = "$volume"
test "$(d volume inspect --format "$volume_label_format" "$volume")" = "$run"
common=(--platform linux/arm64 --pull never --network none --read-only
    --security-opt no-new-privileges --cap-drop ALL
    --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=128m)
for key in "${proxy_vars[@]}"; do common+=(--env "$key="); done
shared="type=volume,src=$volume,dst=/cbqa,volume-nocopy"
pg="$(d create --name "$pg_name" --label "$label=$run" "${common[@]}" \
    --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add SETUID --cap-add SETGID \
    --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,noexec,mode=0700,size=16m \
    --mount "$shared" --entrypoint /bin/sh "$pg_ref" -ec '
test -z "$(ls -A /cbqa)"
chown postgres:postgres /cbqa
chmod 700 /cbqa
if command -v su-exec >/dev/null 2>&1; then drop=su-exec; else drop=gosu; fi
"$drop" postgres mkdir -m 700 /cbqa/socket
"$drop" postgres initdb -D /cbqa/data --username=postgres --encoding=UTF8 --locale=C --auth-local=peer --auth-host=scram-sha-256
printf "local all postgres peer\nlocal all all reject\n" > /cbqa/data/pg_hba.conf
exec "$drop" postgres postgres -D /cbqa/data -c listen_addresses= \
    -c unix_socket_directories=/cbqa/socket -c unix_socket_permissions=0700 \
    -c cluster_name=chaadbaad-disposable-test -c port=55432')"
printf 'run=%s\nvolume=%s\npostgres=%s\n' "$run" "$volume" "$pg"
d start "$pg"
pgexec() { d exec --user postgres "$pg" "$@"; }
psql_as() {
    pgexec env -i PATH=/usr/local/bin:/usr/bin:/bin PGCONNECT_TIMEOUT=5 \
        psql -X -w -v ON_ERROR_STOP=1 -qAt -h /cbqa/socket -p 55432 -U "$1" -d postgres -c "$2"
}

check_container() {
    test "$(d container inspect --format '{{.HostConfig.NetworkMode}}|{{.HostConfig.Privileged}}|{{.HostConfig.ReadonlyRootfs}}|{{len .HostConfig.PortBindings}}' "$1")" = 'none|false|true|0'
    d exec "$1" /bin/sh -ec '
active=""
for interface in /sys/class/net/*; do
  test -r "$interface/flags" || continue
  flags="$(cat "$interface/flags")"
  if test "$((flags & 1))" = 1; then active="$active ${interface##*/}"; fi
done
test "$active" = " lo"
test -z "$(tail -n +2 /proc/net/route)"
awk '\''$NF != "lo" {exit 1}'\'' /proc/net/ipv6_route'
}

ready=''
for attempt in {1..70}; do
    if pgexec test -S /cbqa/socket/.s.PGSQL.55432 &&
        d logs "$pg" 2>&1 | grep 'database system is ready to accept connections' >/dev/null; then
        ready=1
        break
    fi
    sleep 0.5
done
test "$ready" = 1
check_container "$pg"
test "$(volumes)" = "$( { cat "$scratch/volumes-before.txt"; printf '%s\n' "$volume"; } | LC_ALL=C sort )"
test "$(d container inspect --format '{{range .Mounts}}{{if eq .Type "volume"}}{{index . "Name"}}|{{.Destination}}|{{.RW}}{{println}}{{end}}{{end}}' "$pg")" = "$volume|/cbqa|true"
test -n "$(d container inspect --format '{{index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}' "$pg")"
pgexec /bin/sh -ec '
test "$(cat /cbqa/data/PG_VERSION)" = 16
test "$(head -n 5 /cbqa/data/postmaster.pid)" = "$(head -n 5 /cbqa/socket/.s.PGSQL.55432.lock)"
test "$(head -n 1 /cbqa/data/postmaster.pid)" = 1
test "$(sed -n "2p;4p;5p" /cbqa/data/postmaster.pid)" = "$(printf "/cbqa/data\n55432\n/cbqa/socket")"
test -z "$(sed -n "6p" /cbqa/data/postmaster.pid)"
for path in /cbqa /cbqa/data /cbqa/socket /cbqa/socket/.s.PGSQL.55432; do
  test "$(stat -c %a:%u "$path")" = "700:$(id -u)"
done'
identity_sql="SELECT current_setting('server_version_num'), current_setting('cluster_name'), current_setting('data_directory'), current_setting('unix_socket_directories'), current_setting('listen_addresses'), inet_server_addr() IS NULL, datcollate, datctype, pg_is_in_recovery() FROM pg_database WHERE datname=current_database()"
expected_identity='160015|chaadbaad-disposable-test|/cbqa/data|/cbqa/socket||t|C|C|f'
test "$(psql_as postgres "$identity_sql")" = "$expected_identity"
stock="$(printf 'postgres\ntemplate0\ntemplate1')"
list_databases='SELECT datname FROM pg_database ORDER BY datname'
test "$(psql_as postgres "$list_databases")" = "$stock"

psql_as postgres 'CREATE ROLE cbqa_r4_runner LOGIN CREATEDB NOSUPERUSER NOCREATEROLE NOREPLICATION NOBYPASSRLS; GRANT pg_read_all_settings TO cbqa_r4_runner'
pgexec /bin/sh -ec '
printf "cbqa_r4 postgres cbqa_r4_runner\n" > /cbqa/data/pg_ident.conf
printf "local all cbqa_r4_runner peer map=cbqa_r4\nlocal all all reject\n" > /cbqa/data/pg_hba.conf
pg_ctl -D /cbqa/data reload'
test_role_ready=''
for attempt in {1..50}; do
    if test "$(psql_as cbqa_r4_runner "$identity_sql" 2>/dev/null)" = "$expected_identity"; then
        test_role_ready=1
        break
    fi
    sleep 0.2
done
test "$test_role_ready" = 1
if psql_as postgres 'SELECT 1' >/dev/null 2>&1; then
    printf 'Bootstrap login should be denied after reload\n' >&2
    exit 1
fi
role_sql="SELECT rolcreatedb, rolsuper, rolcreaterole, rolreplication, rolbypassrls, pg_has_role(current_user, 'pg_read_all_settings', 'MEMBER') FROM pg_roles WHERE rolname=current_user"
test "$(psql_as cbqa_r4_runner "$role_sql")" = 't|f|f|f|f|t'
user="$(pgexec id -u):$(pgexec id -g)"
test "${user%%:*}" != 0

app="$(d create --name "$app_name" --label "$label=$run" "${common[@]}" --user "$user" \
    --mount "$shared,readonly" --mount "type=bind,src=$scratch/source,dst=/app,readonly" \
    --entrypoint /bin/sleep "$runner" infinity)"
printf 'django=%s\n' "$app"
d start "$app"
check_container "$app"
test "$(volumes)" = "$( { cat "$scratch/volumes-before.txt"; printf '%s\n' "$volume"; } | LC_ALL=C sort )"
test "$(d container inspect --format '{{range .Mounts}}{{if eq .Type "volume"}}{{index . "Name"}}|{{.Destination}}|{{.RW}}{{println}}{{end}}{{end}}' "$app")" = "$volume|/cbqa|false"
test "$(d container inspect --format '{{range .Mounts}}{{if eq .Type "bind"}}{{.Destination}}|{{.RW}}{{println}}{{end}}{{end}}' "$app")" = '/app|false'
test "$(d exec "$app" id -u)" = "${user%%:*}"

appexec() {
    d exec "$app" env -i HOME=/tmp PATH=/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 \
        CB_TEST_PG_DISPOSABLE=1 CB_TEST_PG_ROOT=/cbqa CB_TEST_PG_PORT=55432 \
        CB_TEST_PG_USER=cbqa_r4_runner "$@"
}
source_digest="$(python3 -I -B -c 'from hashlib import sha256; from pathlib import Path; import sys; print(sha256(Path(sys.argv[1]).read_bytes()).hexdigest())' "$scratch/source/.cbqa-source")"
appexec python -B -I -c '
from hashlib import sha256
from pathlib import Path
from psycopg import pq
import sys
root = Path("/app")
manifest = root.joinpath(".cbqa-source").read_bytes()
assert sha256(manifest).hexdigest() == sys.argv[1]
records = manifest.decode("ascii").splitlines()
expected = dict((name, (mode, digest)) for mode, digest, name in (row.split("\t") for row in records))
actual = {}
for file in root.rglob("*"):
    assert not file.is_symlink()
    if file.is_file() and file.name != ".cbqa-source":
        actual[file.relative_to(root).as_posix()] = (f"{file.stat().st_mode & 0o777:o}", sha256(file.read_bytes()).hexdigest())
assert actual == expected
assert sys.version_info[:3] == (3, 12, 16) and pq.__impl__ == "binary"
' "$source_digest"
verify_stock() {
    test "$(psql_as cbqa_r4_runner "$list_databases")" = "$stock"
    test "$(psql_as cbqa_r4_runner "
        SELECT count(*) FROM pg_stat_activity
        WHERE datname LIKE 'cb_test_%' OR (usename = current_user AND pid <> pg_backend_pid())
    ")" = 0
}
verify_stock
suite_status=0
appexec python -B -E manage.py test --settings=config.settings_test_postgres --noinput --verbosity=2 \
    > "$scratch/postgres-tests.log" 2>&1 || suite_status=$?
cat "$scratch/postgres-tests.log"
verify_stock
exit "$suite_status"
)
```

The test runner verifies cluster identity again before Django migrations. Django prints `Using existing test database` because the runner creates a fresh random database first, then lets Django migrate it with internal `keepdb=True`. The process restores the stock database list by dropping its own database in a finally block. Keep the command free of a user-supplied `--keepdb` flag. If the suite exits with a failure, the same stock database and session checks still run before the containers stop. In R4, a separate `TransactionTestCase` created a synthetic row and deliberately failed with exit 1 to verify that path. To reproduce that check, run an approved test-only probe which writes a synthetic row and calls `self.fail`, expect exit 1, and verify the stock database list and zero lingering sessions before disposing of the environment.

If the orchestrating shell is forcibly terminated, recover only from the recorded resource identities. Verify the task label and full container ID or exact volume name again before targeted cleanup. Avoid Compose teardown and prune commands. Keep the runner image if needed. After verifying the results, remove only the private scratch directory created above.

For future concurrency tests, keep Django at one worker and use separate database connections inside a `TransactionTestCase`. Record the runner image, PostgreSQL image and locale along with the reviewed source revision and wheel hashes. Use the synchronization and timeout guidance in [Future transaction and row-locking checks](#future-transaction-and-row-locking-checks).

### Future transaction and row-locking checks

Use a PostgreSQL-only `TransactionTestCase` against the disposable profile. Put a committed fixture row in the test database before launching workers, then open independent Django connections in separate threads. Use `transaction.atomic()` in both workers. Use a bounded `threading.Event` or barrier to signal when the first worker holds `select_for_update()` and let the second worker verify the lock using `nowait=True` or a short PostgreSQL `lock_timeout`. Assert the expected SQLSTATE and prove the second connection can acquire the lock after the first transaction exits.

Use explicit timeouts for synchronization and worker completion, plus bounded lock and statement timeouts. Return each worker's exception to the main test thread. Release synchronization signals and close each worker's connection in `finally` blocks before test cleanup. Record the PostgreSQL version, independent connection evidence, observed lock result, and post-run database cleanup separately from the SQLite results. R4 verified this pattern on PostgreSQL 16.15. The contender received SQLSTATE `55P03` while the lock was held, reacquired it after release, and observed the original value after the holder rolled back.

## Evidence and environment

- **Static inspection:** Cite files, lines, and the inspected diff. For docs-only work, prefer link, scope, and format checks. Mark application runtime checks not applicable when no behavior changed.
- **Automated** — Record the exact command, exit code, counts, failures, and isolated environment. Report SQLite and PostgreSQL evidence separately.
- **Sandbox integration:** Record provider and environment, flows exercised, observed results, and remaining gaps. Use synthetic data and no live payments.
- **Physical device:** Record OS, device model, build/runtime, scenario, and result. For affected workflows, check wallet browser return/restart, camera/gallery permissions, SecureStore persistence, GPS denial/recovery including indoor fallback, and theme/EN/NE rendering.

Use **Pass**, **Fail**, **Not applicable**, or **Unverified** for each check. A check that could not run remains unverified. [Existing sprint device checklist](../sprint-5-mobile-test.md) · [Handoff evidence](handoff-template.md)
