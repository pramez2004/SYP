# Sprint 2 Review — Festival Calendar and Checklist

## Deliverables by WBS Item

- **1.3.2.1 BS/AD date display**:
  - Replaced free-text `nepali_date` with structured Bikram Sambat fields (`bs_year` 2000–2100, `bs_month` 1–12, `bs_day` 1–32, and optional `bs_end_year`, `bs_end_month`, `bs_end_day`) alongside Gregorian `date_start` and `date_end`.
  - Serializers compute `date_ad`, `date_bs` (both English and Devanagari script, e.g. `"2083 Kartik 29"` / `"२०८३ कार्तिक २९"`), and `days_until`.
  - Fixed `/api/festivals/calendar/` to validate `year` (1900–2100) and optional `month` (1–12), returning `400 Bad Request` on invalid input instead of `500`.
- **1.3.2.2 Festival ritual guide**:
  - Added public endpoint `GET /api/festivals/{slug}/rituals/` returning `RitualStep` records ordered by `order` with bilingual `_en`/`_ne` titles and descriptions.
- **1.3.3.1 Checklist per festival**:
  - Added public endpoint `GET /api/festivals/{slug}/checklist/` splitting `PujaItem` records into `essential` and `optional` lists with `quantity`.
  - Temporarily removed `PujaItem.product` FK (`marketplace.Product`) so `apps.festivals` runs cleanly without `apps.marketplace` until Sprint 3.
- **1.3.3.2 Edit checklist items**:
  - Enabled `ModelViewSet` CRUD on `/api/festivals/`, `/api/festival-rituals/`, and `/api/festival-items/`.
  - Public read (`AllowAny`); create/update/delete restricted to `admin` role (`IsAdminUser` — anonymous gets `401`, customer/seller get `403`).
  - Preserved Django admin inlines (`RitualStepInline`, `PujaItemInline`).
- **1.3.4 Language toggle**:
  - Backend returns `*_en` and `*_ne` fields plus `date_bs.en` / `date_bs.ne` in all payloads (no backend `?lang=` parameter).
  - Client-side language switch (`en` / `ne`) is now implemented in `LanguageContext.tsx` (persisted via `AsyncStorage`), `en.ts`/`ne.ts`, `ProfileScreen.tsx`, `HomeScreen.tsx`, `LoginScreen.tsx`, and `ForgotPasswordScreen.tsx`, updating UI labels and festival content (`*_en`/`*_ne` and `date_bs.en`/`date_bs.ne`) immediately.
- **1.3.5 Feature testing**:
  - Backend: `APITestCase` coverage for all festival endpoints, RBAC, validation rules, timezone local-date handling, and seed idempotency (28 tests total: 16 auth + 12 festivals).
  - Mobile: TypeScript check (`npx tsc --noEmit`), Android bundle export (`npx expo export --platform android`), and manual mobile test script in `docs/sprint-2-mobile-test.md`.
- **1.3.6 Sprint review**:
  - This document (`docs/sprint-2-review.md`).
- **1.3.7 Retrospective**:
  - Recorded in `docs/sprint-2-retrospective.md`.

---

## Mobile App Files (Sprints 1 & 2 Subset on `sprint-2`)
- Root & config: `mobile/App.tsx`, `mobile/index.ts`, `mobile/app.json`, `mobile/package.json`, `mobile/package-lock.json`, `mobile/tsconfig.json`, `mobile/.env.example`, `mobile/.gitignore`
- Constants & types: `mobile/src/constants/config.ts`, `mobile/src/constants/theme.ts`, `mobile/src/types/api.ts`
- Context & navigation: `mobile/src/context/AuthContext.tsx`, `mobile/src/context/LanguageContext.tsx`, `mobile/src/navigation/AppNavigator.tsx`
- Services & utilities: `mobile/src/services/apiClient.ts`, `mobile/src/services/festivalService.ts`, `mobile/src/utils/dateUtils.ts`, `mobile/src/utils/errorMessages.ts`
- i18n dictionaries: `mobile/src/i18n/en.ts`, `mobile/src/i18n/ne.ts`
- Screens: `mobile/src/screens/LoginScreen.tsx`, `mobile/src/screens/RegisterScreen.tsx`, `mobile/src/screens/ForgotPasswordScreen.tsx`, `mobile/src/screens/HomeScreen.tsx`, `mobile/src/screens/CalendarScreen.tsx`, `mobile/src/screens/FestivalDetailScreen.tsx`, `mobile/src/screens/ProfileScreen.tsx`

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

- **Total tests:** 28 (16 authentication tests + 12 festival tests)
- **Result:** `OK` (all 28 passed in ~0.27s on in-memory SQLite under both `TZ=UTC` and `TZ=Asia/Kathmandu`)

### Found During Testing
- **Timezone local-date bug fixed:** Running tests at `01:24 +05:45` (still `19:39 UTC` of the previous calendar day) exposed that `festivals/views.py` (`upcoming`, `today`, `calendar`) and `festivals/serializers.py` (`get_days_until`) used `timezone.now().date()` / `timezone.now().year` (UTC) instead of `Asia/Kathmandu` local date (`timezone.localdate()`). Updated `views.py`, `serializers.py`, and `tests.py` to use `timezone.localdate()`, and added a mocked-clock regression test (`2026-11-28 20:00 UTC` = `2026-11-29 01:45 +05:45`).

---

## Demo Script (`curl`)

### 0. Fresh Database Setup
From `backend/`:

```bash
python manage.py migrate
python manage.py seed_data
python manage.py createsuperuser   # note: its role becomes 'admin' automatically
python manage.py runserver
```

### 1. Variables & User Registration / Login

```bash
BASE_URL="http://127.0.0.1:8000"
ADMIN_USER="your_admin_username"
ADMIN_PASS="your_admin_password"
CUST_USER="demo_customer"
CUST_EMAIL="demo_customer@example.com"
CUST_PASS="DemoPass123!"

# Register a customer
curl -i -X POST "$BASE_URL/api/auth/register/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$CUST_USER\",\"email\":\"$CUST_EMAIL\",\"password\":\"$CUST_PASS\",\"password2\":\"$CUST_PASS\",\"role\":\"customer\"}"

# Log in as customer and admin
CUST_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$CUST_USER\",\"password\":\"$CUST_PASS\"}" | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

ADMIN_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\"}" | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")
```

### 2. Public Read & Calendar Validation

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$BASE_URL/api/festivals/"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE_URL/api/festivals/dashain/"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE_URL/api/festivals/dashain/rituals/"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE_URL/api/festivals/dashain/checklist/"
curl -s -o /dev/null -w "%{http_code}\n" "$BASE_URL/api/festivals/calendar/?year=2026&month=10"

# Bad calendar year -> 400 Bad Request
curl -i "$BASE_URL/api/festivals/calendar/?year=abc"
curl -i "$BASE_URL/api/festivals/calendar/?year=99999"
```

### 3. Customer Write Attempt -> `403 Forbidden`

```bash
curl -i -X POST "$BASE_URL/api/festivals/" \
  -H "Authorization: Bearer $CUST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name_en":"Test","name_ne":"टेस्ट","slug":"test-fest","date_start":"2026-12-01","bs_year":2083,"bs_month":8,"bs_day":15}'
```

### 4. Admin CRUD (Create, Update, Delete)

```bash
curl -i -X POST "$BASE_URL/api/festivals/" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name_en":"Demo Fest","name_ne":"डेमो चाड","slug":"demo-fest","date_start":"2026-12-01","bs_year":2083,"bs_month":8,"bs_day":15}'

curl -i -X PATCH "$BASE_URL/api/festivals/demo-fest/" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"is_featured":true}'

curl -i -X DELETE "$BASE_URL/api/festivals/demo-fest/" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

---

## Known Limitations
1. **2083/2084 festival dates verified:** All 2083 BS seed dates in `seed_data.py` have been verified against Hamro Patro / Saral Patro, and 2084 BS dates against AstroFusion / Sacred Trails (pending final Nepal Gazette 2084 public-holiday notice). **Udhauli Parva / Yomari Punhi**, **Maghe Sankranti**, **Saraswati Puja**, and **Buddha Jayanti (2027)** have been added alongside the existing 8 festivals (`12` seeded festivals total).
2. **No backend `?lang=` parameter:** Both `_en` and `_ne` fields are returned together; language selection is handled client-side.
3. **Expo Go AsyncStorage compatibility:** `@react-native-async-storage/async-storage` must stay pinned at `2.2.0` (3.x is not bundled in Expo Go and fails at runtime).
4. **Marketplace / cart deferred to Sprint 3:** Marketplace, cart, orders, and seller shop/product mobile screens remain on `full-system` until Sprint 3.
5. **Optional `bs_end_*` when `date_end` is set:** Multi-day festivals allow `date_end` without `bs_end_*` (tested and documented; in that case `date_ad` shows the AD range and `date_bs` shows the BS start date).
