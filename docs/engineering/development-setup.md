# Local development

Run these commands from the root of the authoritative `main` checkout. The qualified target uses a Linux ARM64 Docker Engine, Docker Compose 2.30 or newer for raw environment files, and local Node/npm for Expo. Docker Desktop on Apple Silicon supplies the Linux ARM64 engine. The backend image uses Python 3.12.16 and the existing hash-locked wheels. PostgreSQL 19.0 uses the qualified ARM64 digest. [Architecture decision](../decisions/ADR-001-development-environment.md) · [Docker Compose environment files](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)

## Active development environment

Run the development backend through Docker Compose. On the development Mac, `chaadbaad-dev19-fresh` runs one Django backend at `http://127.0.0.1:8000` and one PostgreSQL 19 database on its internal network. The 56 migrations and development seeds are already applied. This project uses the private `deploy/dev/.env.compose.fresh` and `deploy/dev/.env.runtime.fresh` files. The old Docker PostgreSQL 16 database and native Homebrew PostgreSQL 19 service, installation and data directory were retired. The PostgreSQL 16 CI image remains available for isolated verification. [Cleanup closure](../tasks/CB-ENV-002-development-environment-cleanup.md)

From the repository root, define this function in each terminal session.

```bash
cbfresh() {
  env -i HOME="$HOME" PATH="$PATH" docker --context desktop-linux compose \
    --project-name chaadbaad-dev19-fresh \
    --env-file deploy/dev/.env.compose.fresh -f docker-compose.yml "$@"
}
```

```bash
cbfresh up --no-build --pull never -d --wait
cbfresh ps -a
curl -fsS http://127.0.0.1:8000/api/health/
cbfresh logs --tail 100 backend
cbfresh exec backend python manage.py check
```

Rebuild after backend source or dependency changes.

```bash
cbfresh stop backend
cbfresh build backend
cbfresh up --no-build --pull never -d --wait
```

Use `cbfresh stop` when finished. The database and media volumes persist. For the Expo and optional worker sections below, use `cbfresh` and the corresponding `.fresh` configuration files when working with the active project.

Run Django management commands with `cbfresh exec backend python manage.py <command>`. Use the PostgreSQL clients bundled with the Compose database service. These version checks require no database credentials.

```bash
cbfresh exec -T db psql --version
cbfresh exec -T db pg_dump --version
cbfresh exec -T db pg_restore --version
```

On the development Mac, the ignored `backend/.env` uses `DB_HOST=host-db-disabled.invalid` to prevent accidental local PostgreSQL connections when running Django directly on the host. The isolated SQLite test profile remains available.

## First-time installation on another development machine

Create the two private files on a fresh setup. Generate a separate value for each of the five blank secrets in `.env.compose` with `openssl rand -hex 32`. Keep both files private and retain them for the lifetime of the development database.

```bash
umask 077
cp -n deploy/dev/compose.env.example deploy/dev/.env.compose
cp -n deploy/dev/runtime.env.example deploy/dev/.env.runtime
chmod 600 deploy/dev/.env.compose deploy/dev/.env.runtime
```

Define this shell function in each terminal session. The explicit project and config select the same containers and volumes from this checkout.

```bash
cbdev() {
  docker compose --project-name chaadbaad-dev19 --env-file deploy/dev/.env.compose \
    -f docker-compose.yml "$@"
}
cbdev config --quiet
cbdev build backend
cbdev up -d --wait
cbdev ps -a
```

The initial startup creates the `chaadbaad-dev19_postgres19` and `chaadbaad-dev19_media` volumes. PostgreSQL bootstraps the roles once in the versioned directory under `/var/lib/postgresql`. The `migrate` service runs with schema ownership and exits successfully before the non-root backend starts with `cb_app`. Check `cbdev logs db migrate backend` if startup fails. Keep rendered Compose config, full container inspection, and environment dumps private. Database password changes on a populated volume require coordinated PostgreSQL role and config rotation. Updating the local file alone leaves the existing verifiers in place. [PostgreSQL image volume layout](https://docs.docker.com/guides/postgresql/immediate-setup-and-data-persistence/)

If the database reports malformed or reused database passwords on a fresh setup, correct `.env.compose` and re-run startup. That check runs before database initialization. If a different error interrupts initialization after PostgreSQL has written data files, preserve the volume and inspect the `db` log. The image runs the bootstrap SQL only on empty storage. Confirm the volume identity and obtain approval for a recovery or fresh-volume plan before replacing any storage. [PostgreSQL image initialization behavior](https://github.com/docker-library/docs/blob/master/postgres/README.md#initialization-scripts)

The default health URL is `http://127.0.0.1:8000/api/health/`. If an existing service uses port 8000, set `CB_API_PORT` to a free port and use it in the health and Expo URLs. The backend container also checks its database access. To load built-in festival and ritual data or create a Django administrator for the fresh development database, use these commands.

```bash
cbdev exec backend python manage.py seed_data
cbdev exec backend python manage.py seed_rituals
cbdev exec backend python manage.py createsuperuser
```

## Daily startup and shutdown

Run `cbdev up -d --wait` to start with the existing image and volumes. After pulling source or dependency changes, run `cbdev build backend` and then `cbdev up -d --wait`. Changes from the checkout enter the containers through the build. During a planned schema change, stop web and any enabled reset worker first, then rebuild and start through Compose so migrations finish before serving requests. `cbdev --profile reset-email down` stops the stack and preserves both volumes. Keep `down -v` and volume pruning out of routine development.

`deploy/dev/.env.runtime` holds optional application settings. Its values are passed literally as `KEY=value`, without shell quotes. Leave `GROQ_API_KEY` empty for offline fallbacks. The local Compose payment endpoints are disabled. For synthetic LAN fixtures only, set `ISOLATED_DEMO=True` and a synthetic `DEMO_SEED_PASSWORD`, recreate the backend, and run the applicable `seed_marketplace`, `seed_riders`, or `seed_pandits` management command. The indoor GPS simulator uses normal delivery checks. Buyer PIN and COD confirmation still apply.

## Expo and LAN

Expo Go integration with the Docker backend was verified on the iOS simulator and a physical Android device. Both rendered the seeded Home screen and restored authentication after relaunch. The Android follow-up also verified logout and a signed-out relaunch. [Mobile integration closure](../tasks/CB-INT-003-mobile-application-integration.md#closure)

By default, Django is published on host loopback. Use `http://localhost:8000` on the iOS simulator or `http://10.0.2.2:8000` on the Android emulator. For Expo Go on a physical phone, put the phone and host on a trusted Wi-Fi network. Set `CB_API_BIND` to the host's specific LAN IPv4 address in `.env.compose`, then run `cbdev up -d --wait`. Compose publishes Django on that address and includes it in `ALLOWED_HOSTS`. Allow only that API port on the intended LAN and use synthetic accounts. PostgreSQL stays on the internal Compose network with no published port.

In `mobile/`, run `npm ci`, copy `.env.example` to `.env` if needed, and set `EXPO_PUBLIC_API_URL` to the matching API URL including the configured port. Start Metro with `npx expo start -c`. On a phone, open the API health URL in the browser before logging in through Expo Go. Restore the loopback bind and re-run `cbdev up -d --wait` after the LAN session. `npx tsc --noEmit` checks TypeScript. Expo Go uses the existing AsyncStorage `2.2.0` pin. [Mobile verification](../sprint-2-mobile-test.md)

## Optional reset-email worker

For synthetic reset tests, use the guarded Django tests or an intentionally configured private test mail sink. In `.env.runtime`, set a separate `OTP_VERIFIER_KEY` of at least 32 characters and configure the sink's `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` and `DEFAULT_FROM_EMAIL`. Use the same config for both services. Start the profile only when the sink is ready.

```bash
cbdev --profile reset-email up -d --wait
cbdev logs reset-email-worker
```

The worker runs the matching backend image and database role. A missing safe mail configuration makes the worker exit. Rotating the verifier key requires recreating web and worker together and asking for fresh codes for in-flight recoveries. Use `cbdev --profile reset-email stop reset-email-worker` after the session. [Deployment worker example](../../deploy/reset-email-worker.compose.example.yml) · [Reset rollout record](../tasks/CB-SEC-004-authentication-otp-hardening.md)

## Disposable testing and historical data

Use the guarded in-memory SQLite profile for everyday Django tests, for example `python -E -B manage.py test --noinput` from `backend/` with the existing dependencies installed. PostgreSQL CI uses a separately provisioned, disposable PostgreSQL 16 cluster. Keep the persistent Compose development database out of both test procedures. [Testing standards](testing-standards.md#isolated-backend-verification)

The fresh installation creates an empty database with `C` collation and UTF-8 encoding. The historical cutover plan is retained as engineering evidence. The Product Owner approved retiring the disposable legacy development databases. Retained qualification resources and archives remain under their existing retention terms. [Historical cutover plan](historical-data-cutover.md)
