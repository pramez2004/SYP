# Sprint 2 Review — Festival Calendar and Checklist

## Deliverables by WBS Item (1.3.2.1 – 1.3.5)

- **1.3.2.1 Festival Calendar & BS/AD Date Display**:
  - Replaced free-text `nepali_date` with structured Bikram Sambat fields (`bs_year` 2000–2100, `bs_month` 1–12, `bs_day` 1–32, and optional `bs_end_year`, `bs_end_month`, `bs_end_day`) alongside Gregorian `date_start` and `date_end`.
  - Serializers compute `date_ad`, `date_bs` (both English and Devanagari script, e.g. `"2083 Kartik 29"` / `"२०८३ कार्तिक २९"`), and `days_until`.
  - Fixed `/api/festivals/calendar/` to validate `year` (1900–2100) and optional `month` (1–12), returning `400 Bad Request` on invalid input instead of `500`.
- **1.3.2.2 Festival Ritual Guide**:
  - Added public endpoint `GET /api/festivals/{slug}/rituals/` returning `RitualStep` records ordered by `order` with bilingual `_en`/`_ne` titles and descriptions.
- **1.3.2.3 Puja Checklist per Festival**:
  - Added public endpoint `GET /api/festivals/{slug}/checklist/` splitting `PujaItem` records into `essential` and `optional` lists with `quantity`.
  - Temporarily removed `PujaItem.product` FK (`marketplace.Product`) so `apps.festivals` runs cleanly without `apps.marketplace` until Sprint 3.
- **1.3.2.4 Edit Festivals, Rituals & Checklist Items (RBAC CRUD)**:
  - Enabled `ModelViewSet` CRUD on `/api/festivals/`, `/api/festival-rituals/`, and `/api/festival-items/`.
  - Public read (`AllowAny`); create/update/delete restricted to `admin` role (`IsAdminUser` — anonymous gets `401`, customer/seller get `403`).
  - Preserved Django admin inlines (`RitualStepInline`, `PujaItemInline`).
- **1.3.3 – 1.3.5 Language Support, Seeding, Testing & Documentation**:
  - Bilingual `_en` and `_ne` fields returned in all payloads for client-side switching (no backend `?lang=` parameter).
  - Created idempotent festival-only `seed_data` command (8 festivals + Dashain rituals/items).
  - Added `APITestCase` coverage and documented endpoints in `README.md`.

---

## ERD Field Changes (from Sprint 1 / `full-system` baseline)

- **`Festival`**:
  - Removed: `nepali_date` (free-text `CharField`).
  - Added: `bs_year`, `bs_month`, `bs_day` (required structured `PositiveSmallIntegerField`s with validators), `bs_end_year`, `bs_end_month`, `bs_end_day` (optional `PositiveSmallIntegerField`s, all-or-none validated).
- **`PujaItem`**:
  - Removed: `product` (`ForeignKey` to `marketplace.Product` — deferred to Sprint 3).
  - Updated: `quantity` changed from `blank=True` to required non-empty `CharField(max_length=50)`.

---

## Automated Test Results

Command: `python manage.py test --settings=config.settings_test`

- **Total tests:** 27 (16 authentication tests + 11 festival tests)
- **Result:** `OK` (all 27 passed in ~0.24s on in-memory SQLite)

---

## Demo Script (`curl`)

Assuming server is running at `http://localhost:8000`:

```bash
# 1. Public read: list festivals, detail, rituals, checklist, calendar
curl -s http://localhost:8000/api/festivals/ | jq .
curl -s http://localhost:8000/api/festivals/dashain/ | jq '{name_en, date_ad, date_bs}'
curl -s http://localhost:8000/api/festivals/dashain/rituals/ | jq .
curl -s http://localhost:8000/api/festivals/dashain/checklist/ | jq .
curl -s "http://localhost:8000/api/festivals/calendar/?year=2026&month=10" | jq .

# 2. Bad calendar year -> 400 Bad Request
curl -i "http://localhost:8000/api/festivals/calendar/?year=abc"
curl -i "http://localhost:8000/api/festivals/calendar/?year=99999"

# 3. Customer write attempt -> 403 Forbidden
CUST_TOKEN=$(curl -s -X POST http://localhost:8000/api/token/ \
  -H "Content-Type: application/json" \
  -d '{"username":"customer1","password":"Password123!"}' | jq -r .access)

curl -i -X POST http://localhost:8000/api/festivals/ \
  -H "Authorization: Bearer $CUST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name_en":"Test","name_ne":"टेस्ट","slug":"test-fest","date_start":"2026-12-01","bs_year":2083,"bs_month":8,"bs_day":15}'

# 4. Admin CRUD: create, update, delete a festival
ADMIN_TOKEN=$(curl -s -X POST http://localhost:8000/api/token/ \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"Password123!"}' | jq -r .access)

curl -i -X POST http://localhost:8000/api/festivals/ \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name_en":"Demo Fest","name_ne":"डेमो चाड","slug":"demo-fest","date_start":"2026-12-01","bs_year":2083,"bs_month":8,"bs_day":15}'

curl -i -X PATCH http://localhost:8000/api/festivals/demo-fest/ \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"is_featured":true}'

curl -i -X DELETE http://localhost:8000/api/festivals/demo-fest/ \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

---

## Known Limitations
1. **Unverified festival dates:** Seed dates in `seed_data.py` are sourced from public holiday lists for 2083/2084 BS and must still be verified against the official Nepali Patro (Nepal Panchanga Nirnayak Samiti). **Buddha Jayanti (2027)** and **Maghe Sankranti (2083)** are omitted until confirmed.
2. **No backend `?lang=` parameter:** Both `_en` and `_ne` fields are returned together; language selection is handled client-side.
3. **Mobile app not yet wired in Phase B:** Mobile screens for Calendar, FestivalDetail, and Profile language toggle are deferred to Phase C.
4. **Optional `bs_end_*` when `date_end` is set:** Multi-day festivals allow `date_end` without `bs_end_*` (tested and documented; in that case `date_ad` shows the AD range and `date_bs` shows the BS start date).
