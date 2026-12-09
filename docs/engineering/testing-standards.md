# Testing standards

Select checks based on changed behavior and the approved workflow level. Define regressions before high-risk implementation. Cover happy paths, invalid input, role and object boundaries, state transitions, retries, failure recovery, and concurrency where relevant. Preserve meaningful assertions when a test fails. Record any skipped case and why.

## Local commands

Run backend commands from `backend/` and mobile commands from `mobile/`. Use the existing local environment. If a dependency or service is unavailable, record the blockage and get authorization before installing or changing configuration.

| Check | Command and scope |
| --- | --- |
| Django system check | `./venv/bin/python -B manage.py check --settings=config.settings_test` in the isolated environment below. This checks Django wiring. PostgreSQL configuration and behavior require separate evidence. |
| Model-to-migration drift | `./venv/bin/python -B manage.py makemigrations --check --dry-run --settings=config.settings_test` in the isolated environment below. This checks model drift. Record PostgreSQL history or migration application separately when needed. |
| Backend API regression suite | `./venv/bin/python -B manage.py test --settings=config.settings_test` in the isolated environment below. |
| Mobile TypeScript | `test -x node_modules/.bin/tsc && npm_config_offline=true npm_config_logs_max=0 npx --no-install tsc --noEmit` |
| Mobile static rules | Compare EN/NE leaf keys and per-key placeholders. Verify the exact AsyncStorage pin in manifest and lockfile. Inspect affected paths for static `COLORS`, hardcoded colors, and raw emoji. Record scope and existing exceptions. |
| Documentation and Git | `git diff --check`, `git diff --cached --check`, and whitespace/link checks for new untracked documents. Confirm the branch, HEAD, and [review snapshot](development-workflow.md#review-snapshots) at handoff. |

## Isolated backend verification

[`manage.py`](../../backend/manage.py) defaults to [`config.settings`](../../backend/config/settings.py), which resolves PostgreSQL and provider configuration through `python-decouple`. [`config.settings_test`](../../backend/config/settings_test.py) imports these base settings before selecting in-memory SQLite, temporary media, and in-memory email. It does not isolate credential discovery or centrally disable payment and Groq calls.

For the SQLite checks above, use an isolated process and workspace whose inherited environment and discovered configuration contain only synthetic credentials. Use synthetic fixtures and temporary test storage. Mock or disable external payment, email, and AI calls and prevent external network access during the run. Verify the selected settings and database target using nonsecret evidence. Keep development and production databases inaccessible to the test process. Avoid dumping configuration or environment values.

For migration application, locking, or concurrency evidence, use a disposable PostgreSQL instance with synthetic data and credentials. The existing `config.settings` can target it using `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_PORT` in an isolated environment. Verify the effective target before running database commands and keep provider calls isolated. SQLite evidence does not establish PostgreSQL results.

Obtain explicit authorization before any live integration or sandbox run. Record the integration, environment, and permitted data and actions. Use synthetic data and sandbox credentials for sandbox checks. Automated tests must never move real funds. If isolation cannot be established, record the check as `Unverified` and block a required gate. Propose a separate application configuration task for a self-contained test settings profile that prevents credential discovery from deployment configuration and disables external services by default.

## Evidence and environment

- **Static inspection:** Cite files, lines, and the inspected diff. For docs-only work, prefer link, scope, and format checks. Mark application runtime checks not applicable when no behavior changed.
- **Automated** — Record the exact command, exit code, counts, failures, and isolated environment. Report SQLite and PostgreSQL evidence separately.
- **Sandbox integration:** Record provider and environment, flows exercised, observed results, and remaining gaps. Use synthetic data and no live payments.
- **Physical device:** Record OS, device model, build/runtime, scenario, and result. For affected workflows, check wallet browser return/restart, camera/gallery permissions, SecureStore persistence, GPS denial/recovery including indoor fallback, and theme/EN/NE rendering.

Use **Pass**, **Fail**, **Not applicable**, or **Unverified** for each check. A check that could not run remains unverified. [Existing sprint device checklist](../sprint-5-mobile-test.md) · [Handoff evidence](handoff-template.md)
