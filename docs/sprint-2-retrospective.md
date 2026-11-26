# Sprint 2 Retrospective

## What Went Well
- Isolating `apps.festivals` from `apps.marketplace` (removing `PujaItem.product` FK and `django-filter`) allowed Sprint 2 to build cleanly on top of Sprint 1 (`main`) without pulling in unready marketplace/orders code.
- Regenerating `festivals/migrations/0001_initial.py` after updating the models kept migrations clean (`makemigrations --check` passes with no pending changes).
- Reusing `IsAdminUser` from `apps.authentication.permissions` kept RBAC consistent across the backend (401 for anonymous, 403 for customer/seller, 2xx for admin).
- All 27 backend tests (16 auth + 11 festivals) run fast (~0.24s) on in-memory SQLite via `config.settings_test`.

## What Went Wrong
- The earlier `full-system` build stored Nepali BS dates as an unvalidated free-text string (`nepali_date`), which had to be replaced with structured `bs_year`, `bs_month`, `bs_day` (and optional end fields).
- The `/api/festivals/calendar/` endpoint previously crashed with `500` on invalid or out-of-range `year` query parameters (`year=abc`, `year=99999`) because there was no integer/range validation.
- Dashain's `bs_end_*` fields were initially left blank in `seed_data.py` until Ashwin 2083's 31-day length was confirmed (`2083 Kartik 8`).

## What to Improve in Sprint 3
- Verify all 2083/2084 BS festival dates (including missing Buddha Jayanti 2027 and Maghe Sankranti) against the official Nepal Panchanga Nirnayak Samiti calendar before adding marketplace bundles.
- Add the nullable `PujaItem.product` FK back cleanly once `apps.marketplace` is introduced in Sprint 3, so checklist items link directly to purchasable puja products.
- Wire the mobile subset (Phase C) and keep API contract tests aligned with mobile screen expectations.
