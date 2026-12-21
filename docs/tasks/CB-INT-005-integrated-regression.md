# CB-INT-005 · Integrated regression and development synchronization

21 December 2026 · Technical Lead `/root` · Functional verification with independent QA, security and documentation review. **Regression passed. Proceed to the UI/UX audit.** No application correction or schema change required.

The Product Owner authorized one bounded development synchronization and assessment of [all eight findings](CB-INT-004-five-role-functional-verification.md). On `main`, HEAD and local `origin/main` at `pramez2004/SYP` both resolved to `f8a381d03929ada03b1ab038be2b9d68de0afddb`. The accepted chain includes [personal shopping](CB-FE-002-personal-shopping.md), [booking](CB-BE-003-pandit-booking.md), [delivery](CB-FE-003-delivery-workflow.md) and [Admin reporting](CB-FE-004-admin-role-reporting.md). The index was clean. Backend, mobile and deployment sources matched Git.

## Development runtime

**Medium · Resolved before acceptance.** Compare hashes in the healthy backend with the accepted Git blobs. The image matched the older CB-INT-004 baseline `8693785` exactly, with 13 differences across festivals, orders and Pandit files versus HEAD. All five roles could encounter outdated API behavior. The image contains build-time copies. HTTP 200 alone missed the drift. Refreshing only the backend resolved the blocker.

Using only [cbfresh](../engineering/development-setup.md#active-development-environment) for `chaadbaad-dev19-fresh`, the Lead verified configuration and identities, then ran `cbfresh stop backend`, `cbfresh build backend` and `cbfresh up --no-build --pull never --no-deps -d --wait backend`. The pinned ARM64 Python base and hash-locked dependency layer were reused. Recovery before replacement was to restart the stopped backend. No database recovery or migration run was needed. The unchanged migration container `8fba4c9fca60` remains exited 0 on its prior image.

| Evidence from scoped inspection and Django shell | Before | After |
| --- | --- | --- |
| Backend container / image ID prefixes | `295a960c4ea0` / `dd9235f9cbbd` | `c97de7f148b0` / `7ff2daf956b6` |
| Accepted files matching under apps, config, container, manage.py and requirements-ci.lock | 126 of 139 | 139 of 139, no extras |
| PostgreSQL 19.0 ARM64, internal only | Healthy `4a4c6fd7bd7a`, started Dec 18 | Same ID and start time, healthy |
| Project volumes | `chaadbaad-dev19-fresh_postgres19` and `chaadbaad-dev19-fresh_media`, both created 2026-12-16T02:23:25Z | Same names, creation times and mounts |
| All 43 table counts | 18 users, 5 shops, 37 products, 8 orders, 0 Pandit bookings | All counts identical |
| Migration ledger vs disk, consistent history and leaf plan | 56 exact identities, 0 pending | Same 56, 0 pending |
| Published API and GET `/api/health/` | 127.0.0.1:8000 only, 200 | Same, 200 |

SHA-256 of the sorted JSON map of relative paths to file hashes changed from `346d8c5ae45d547af065839e47258495d4dc6c2128fe15057662296afdcd3cdd` to the accepted `3d792f3132a93da3473ec6e39471b9cf755afbb06f3c6573b076d7c6fe126136`. The sorted newline-joined `app.name` ledger hash stayed `1dd21950dae8f89c7d0fdb60a220a77c0b92455862472013ea0a423d18bba574`.

Runtime checks passed before and after for restricted `cb_app` privileges, including no elevated role flags, migrator membership, database CREATE/TEMP, public schema CREATE, migration ledger writes or access to advance its ID sequence. Dummy email, disabled OTP and demo, no Groq or Khalti key, invalid payment hosts and no optional worker. No provider calls. Only read-only transactions against development data. No fixture, sequence, account, media or configuration changes there.

## Five-role results and eight corrections

| Role | Passing checks and evidence |
| --- | --- |
| Customer | **1. Personal shopping** covers four buyers. Isolated COD checkout, own list, detail, tracking and foreign denials passed. Mobile keeps OrdersTab for Customer and uses PersonalPurchases for professionals with `scope=personal`. Work tabs remain separate. |
| Seller | Self-sale blocked before stock reservation. Other shops cannot complete pickup. **2. Shop pickup** follows confirmation, packing, ready for pickup and one seller COD collection. Server returns delivered. Mobile omits dispatch. |
| Rider | **3. Idle refresh** consumes the assigned list and respects focus, foreground and session changes. **4. PIN entry** preserves leading zeroes across English, Nepali and mixed paste. Isolated checkout through seller confirmation, packing, assignment and authorized pickup produced matching buyer tracking. Wrong rider, invalid PIN and missing COD failed. Completion ended tracking and marked paid. Only the buyer saw the PIN. |
| Pandit | **5. Discovery** excludes inactive or ineligible profiles and intake rejects stale selections. **6. Expiry** puts unprotected unanswered requests in history at Nepal start time on refresh. Accepted holds and confirmed appointments keep their own rules. Authorized history remains scoped. **7. Availability** is advisory. Overlap checks remain authoritative. Isolated request, consultation, quote, schedule, confirmation, completion, acknowledgement and review passed. |
| Admin | **8. Reporting** reconciled below. Personal cart and checkout denied. Isolated moderation preserved registered roles and rejected deactivated sessions. Public elevated signup and profile self-promotion controls held. |

**Live PostgreSQL reconciliation.** A repeatable-read, read-only transaction compared grouped SQL by stored role and activity with `GET /api/orders/admin-summary/` in the rebuilt container. DRF used unsaved synthetic actors, including an Admin because the development database has none. No existing session or identity was used. Both returned **18 registered, 12 active**, hence **6 inactive**. Customers **3**, Sellers **5**, Riders **5**, Pandits **5**, Admins **0** sum to 18. Inactive counts in that order were 2, 2, 2, 0, 0. Null and unrecognized or legacy roles were both zero. The response includes `riders` and `pandits`. All four non-admin roles received 403 and anonymous access returned 401, also confirmed anonymously over HTTP.

## Verification and limits

Successful commands exited 0. Exact selectors, probes and review evidence are in the task thread. The Lead was the sole runtime operator. Named DevOps, Backend and Mobile Engineers independently checked deployment scope, fixtures and contracts.

- **Live** · `cbfresh ps -a`, targeted Docker inspection, loopback curl, and `cbfresh exec -T backend python -B manage.py` with `check`, `migrate --check` and shell probes. Django reported zero issues. 22 in-process GET checks covered summary, personal pagination, rider assignment access and empty grouped booking lists. These used forced authentication for role checks.
- **Isolated** · From backend, `./venv/bin/python -E -B manage.py test --settings=config.settings_test --noinput` with 23 selected shopping, tracking, delivery, pickup, summary, booking and authorization cases passed. Two in-memory shell probes under the same settings checked JWT rotation, replay and post-moderation denial, then stable counts across three professional purchases, rider availability and Pandit verification. Migration drift check with `makemigrations --check --dry-run` passed. Python 3.14.3 locally and 3.12.16 in Docker, Django 5.2.19 and DRF 3.18.3. Mutating workflows ran in isolation. PostgreSQL concurrency relies on the Product Owner's accepted [CI run 50853976359](https://github.com/pramez2004/SYP/actions/runs/50853976359), four green jobs including 319 PostgreSQL tests.
- **Mobile** · Node 24.14.0, 21 selected mock tests passed across adminDashboard, checkoutRecovery, fulfillment, panditBooking and riderTracking. TypeScript 6.0.3 `--noEmit --incremental false` and CI locales and lock checks passed. 1,023 EN/NE leaves with matching placeholders, AsyncStorage 2.2.0. Static service, screen, serializer and route comparisons agreed on scopes, order states, actions, Nepal intervals, booking groups, five counters and session refresh. No theme, icon or GPS fallback changes.
- **Prior physical evidence** · CB-FE-003 R3 final Galaxy S24 handoff covers idle and resumed refresh, pickup, indoor GPS, three paste forms, successful COD retry, customer tracking and shop pickup. The customer endpoint then differed. No new device run. Audit keyboard obstruction of Cash Collected, large Nepali text, full TalkBack traversal and speech, native back navigation, five themes and iOS. A device Admin walkthrough needs a separately authorized fixture.

## Handoff and definition of done

The Lead acquired the available slot at 17:19 UTC for `docs/tasks/CB-INT-005-integrated-regression.md` alone and released it at 17:25 UTC. The two modified monitor scripts, untracked capacity probe and seven untracked CB-INT-002C records remain excluded. Their combined checksum was unchanged.

**CB-INT-005-R1** · QA **Pass**, Security **Clear**, Code Review **Approve** on CB-SNAPSHOT-v1 `f39f296a38799e5b5b59f8d10a115bfdf570812bd798703298a93bf468fddd1f`. No open findings. The Lead reacquired the slot at 17:28 UTC to record dispositions and clarify the migration sequence check. The thread records release to Available, the final capture, evidence identities and renewed independent dispositions.

**Pass** for bounded acceptance checks, scope and preservation, architecture and contracts, relevant automation, Django, migration history and drift, TypeScript, localization and design invariants, documentation, dependency integrity and privacy. **Not applicable** for permanent new tests or fresh physical verification given unchanged application source and prior coverage. **Unverified** for final Product Owner approval binding. No staging, commit, push, release or design implementation authorized.
