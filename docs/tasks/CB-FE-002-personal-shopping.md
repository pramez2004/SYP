# CB-FE-002 · Personal shopping across professional roles

Phase 2, high-risk, R1. Technical Lead /root coordinates sequential backend and mobile work on main at 6b0a7a5f7f8a5fbd0cda87dd46fbc2afa9a146a5. Slot acquired at 10:05 NPT on December 16, 2026 after CB-INT-004 release. Scope covers orders, package cart entry, mobile buyer screens, navigation, services, translations, tests and this record. Exclude pre-existing qualification scripts and CB-INT-002C evidence. Live review entries, manifests and release events stay in the task thread.

## Approved design and pre-implementation checks

The Product Owner authorizes Customer, Seller, Delivery Rider and Pandit personal shopping. Admin excluded. Resolve the CB-INT-004 Medium buyer journey finding. Preserve default professional queues. Reuse list, detail and tracking with scope=personal, constrained by authenticated buyer before staff or work access. Require eligible accounts for cart writes including packages and checkout. Reject own-shop lines even after ownership changes under existing locks. Baseline cart fingerprint included owner but validation lacked this rejection. Keep existing settlement, reservation, assignment, cancellation, PIN and location freshness rules. No migrations, new dependencies or financial changes. Deploy API first and roll back client first.

Exercise four-role COD, own and foreign receipts, work isolation, self-sale, admin denial, tracking and PIN privacy, wallet success and customer regressions on synthetic data. Reuse order cards, server actions, status filters, error retry, focus refresh and tracking. Professional buyers enter Personal purchases / व्यक्तिगत खरिद from Marketplace and return via native back. Keep existing work tabs.

## R1 writer handoff

READY_FOR_QA. The thread records the complete CB-SNAPSHOT-v1 manifest, digest and isolated capture. Personal receipts show order number, shop, date, delivery or pickup details, item quantities, line amounts, total and server payment state. Confirmed COD, verified wallet and View orders use the buyer destination. Customer retains OrdersTab. The other three roles replace Cart with PersonalPurchases. A separate stack header provides back navigation. The shared Button supplies localized accessible name, role, pressed and disabled states. Scope propagates to receipt enrichment and tracking. Admin retains the existing unscoped orders view.

| Definition of done | Writer evidence |
| --- | --- |
| Requirements and acceptance cases | Pass for implemented paths and synthetic scenarios below |
| Scope and preservation | Pass. Baseline exclusions unchanged, git diff --check and git diff --cached --check exit 0 |
| Architecture and compatibility | Pass. Optional query, existing response shapes and professional endpoints |
| Regression cases | Pass. Added four-role access, ownership, tracking, stock, self-sale, work routing and payment navigation checks |
| Automated suites | Pass. From backend, ./venv/bin/python -E -B manage.py test --noinput exited 0, 316 discovered, 227 passed and 89 PostgreSQL-only skipped. From mobile, node --test --test-reporter=tap tests/*.test.cjs exited 0 with 86 passes |
| Django system check | Pass. ./venv/bin/python -E -B manage.py check --settings=config.settings_test exited 0 |
| Migration and database | Pass for makemigrations --check --dry-run --settings=config.settings_test with same interpreter and manage.py, exit 0. Migration application and new locking tests not applicable, no schema or locking change. PostgreSQL concurrency unverified on SQLite |
| TypeScript | Pass. mobile/node_modules/.bin/tsc --noEmit from mobile using local binary, TypeScript 6.0.3, exit 0 |
| Localization, themes, icons and fallbacks | Pass for static and synthetic checks. Node 24.14.0, scripts/ci/verify-mobile.cjs modes locales and lock on mobile and test-report on TAP output exited 0. 1005 keys per language. Role tab mapping exercised across five palettes and both locales. Existing GPS fallback retained |
| Independent QA | Unverified at capture, see thread |
| Independent security | Unverified at capture, see thread |
| Independent code review | Unverified at capture, see thread |
| Physical devices | Unverified. Native back, large Nepali text and VoiceOver or TalkBack remain device checks. No new native capability |
| Documentation and evidence | Pass for writer handoff with review evidence kept separately |
| Dependency and lockfile scope | Pass. No changes, AsyncStorage 2.2.0 |
| Secrets and artifacts | Pass. Synthetic tests, local dependencies, no external integration or local environment files in capture |
| Final snapshot and evidence verification | Unverified at capture. Product Owner acceptance pending. No commit, push or release authorization |
