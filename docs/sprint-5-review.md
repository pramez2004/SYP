# Sprint 5 Review — Admin Moderation, Platform Reporting & Final System Hardening

## Deliverables Implemented (Phases A, B & C — Complete Final System Sprints 1–5)

- **Admin Shop Moderation Queue (`ShopViewSet.admin_list`)**:
  - Added `GET /api/marketplace/shops/admin-list/` (`ShopAdminSerializer`), strictly protected by `IsAdminUser` (`401` anonymous, `403` customer/seller).
  - Returns all shops (including unverified and inactive), ordered deterministically (`is_verified`, `-created_at`, `-id`) so pending shops surface first.
  - Supports `?is_verified=true|false`, `?is_active=true|false`, `?city=`, and `?search=`, exposing `owner_username`, `owner_email`, `owner_name`, `is_verified`, `is_active`, and `product_count`.

- **Platform Admin Summary & Commission Analytics (`OrderViewSet.admin_summary`)**:
  - Added `GET /api/orders/admin-summary/`, strictly protected by `IsAdminUser` (`401` anonymous, `403` customer/seller).
  - Computes real DB aggregates for `users` (`total`, `customers`, `sellers`, `admins`, `active`), `shops` (`total`, `verified`, `pending_verification`, `inactive`), `festivals` (`total`, `upcoming` using `timezone.localdate()` for `Asia/Kathmandu`), `products` (`total`, `available`, `out_of_stock`), `orders` (`total`, `by_status`, `delivered_revenue`, `estimated_commission_5pct`, `estimated_commission_10pct` formatted as `'0.00'` when empty), and top 5 `top_shops` ranked descending by delivered revenue.

- **Health Check, OpenAPI & Django Admin Polish**:
  - Added public unthrottled `GET /api/health/` returning `200` `{"status": "ok", "service": "chaad-baad-api"}`.
  - Updated `SPECTACULAR_SETTINGS` description in `backend/config/settings.py` to cover all 5 sprints.
  - Audited `admin.py` across all 4 apps (`authentication`, `festivals`, `marketplace`, `orders`) and added `slug` + `search_fields` to `CategoryAdmin` and `list_filter`/`search_fields` to `CartItemAdmin`.

- **Feature Testing & Mobile Admin Portal (Phase C)**:
  - Backend: Added `APITestCase` coverage in `backend/apps/marketplace/tests.py` and `backend/apps/orders/tests.py` covering `/api/health/`, `/api/marketplace/shops/admin-list/`, and `/api/orders/admin-summary/` (`48` total tests passing).
  - Mobile Admin UI (`role === 'admin'` only):
    - Admin API layer & types (`mobile/src/constants/config.ts`, `mobile/src/types/api.ts`, `mobile/src/services/adminService.ts`).
    - Admin Portal card in `ProfileScreen.tsx`, `AdminDashboardScreen.tsx` (2-column responsive KPI grid, orders breakdown, COD revenue, `5%–10%` commission range, ranked top shops), `AdminShopsScreen.tsx` (instant `All`/`Pending`/`Verified`/`Inactive` filters, search bar, approve/revoke/activate/deactivate actions), and `AdminUsersScreen.tsx` (user roles, active badges, `You` self-protection, deactivate/activate confirm dialogs).
    - Stack routes (`AdminDashboard`, `AdminShops`, `AdminUsers`) registered cleanly in `AppNavigator.tsx`, synchronized EN/NE translations, and manual QA checklist in `docs/sprint-5-mobile-test.md`.
    - Mobile checks: `npx tsc --noEmit` (0 errors) and `npx expo export --platform android` clean bundle.

---

## Automated Test Results

Command: `cd backend && ./venv/bin/python manage.py test --settings=config.settings_test`

- **Total tests:** `48` (`16` authentication + `13` festivals + `10` marketplace + `9` orders)
- **Result:** `OK` (`Ran 48 tests in 0.690s` on in-memory SQLite)
- **System check:** `manage.py check --settings=config.settings_test` → `0` issues
- **Migration check:** `manage.py makemigrations --check --dry-run --settings=config.settings_test` → `No changes detected`

---

## Demo Script (`curl`) & Observed Status Codes

### 0. Fresh Database Setup
From `backend/`:

```bash
python manage.py migrate
python manage.py seed_data
python manage.py seed_marketplace
python manage.py createsuperuser   # e.g. admin_demo (role becomes 'admin' automatically)
python manage.py runserver
```

### 1. Health Check, RBAC Enforcement, Shop Moderation Approval & Platform Summary

```bash
BASE_URL="http://127.0.0.1:8000"

# 1) Public health check -> 200
curl -i "$BASE_URL/api/health/"

# 2) Register customer & seller, then obtain JWT tokens
curl -s -o /dev/null -X POST "$BASE_URL/api/auth/register/" \
  -H "Content-Type: application/json" \
  -d '{"username":"s5_cust","email":"s5_cust@example.com","password":"DemoPass123!","password2":"DemoPass123!","role":"customer","city":"Damak"}'

curl -s -o /dev/null -X POST "$BASE_URL/api/auth/register/" \
  -H "Content-Type: application/json" \
  -d '{"username":"s5_seller","email":"s5_seller@example.com","password":"DemoPass123!","password2":"DemoPass123!","role":"seller","city":"Itahari"}'

CUST_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" -H "Content-Type: application/json" \
  -d '{"username":"s5_cust","password":"DemoPass123!"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

SELLER_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" -H "Content-Type: application/json" \
  -d '{"username":"s5_seller","password":"DemoPass123!"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

ADMIN_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" -H "Content-Type: application/json" \
  -d '{"username":"admin_demo","password":"AdminPass123!"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

# 3) Seller creates a pending shop
SHOP_ID=$(curl -s -X POST "$BASE_URL/api/marketplace/shops/" \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"New Itahari Samagri","city":"Itahari","phone":"9842611111"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['id'])")

# 4) Customer & Seller blocked (403) on admin endpoints
curl -i -H "Authorization: Bearer $CUST_TOKEN" "$BASE_URL/api/marketplace/shops/admin-list/"
curl -i -H "Authorization: Bearer $SELLER_TOKEN" "$BASE_URL/api/marketplace/shops/admin-list/"
curl -i -H "Authorization: Bearer $CUST_TOKEN" "$BASE_URL/api/orders/admin-summary/"
curl -i -H "Authorization: Bearer $SELLER_TOKEN" "$BASE_URL/api/orders/admin-summary/"

# 5) Admin views pending shop queue
curl -i -H "Authorization: Bearer $ADMIN_TOKEN" "$BASE_URL/api/marketplace/shops/admin-list/?is_verified=false"

# 6) Admin approves pending shop
curl -i -X PATCH "$BASE_URL/api/marketplace/shops/$SHOP_ID/verify/" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"is_verified":true}'

# 7) Admin inspects platform summary & analytics
curl -i -H "Authorization: Bearer $ADMIN_TOKEN" "$BASE_URL/api/orders/admin-summary/"
```

### Observed Live `curl` Run Results (Fresh SQLite DB on `127.0.0.1:8125`)

| Step | Request | Expected | Observed | Notes |
|---|---|---|---|---|
| 1 | `GET /api/health/` | `200` | `200` | Returned `{"status":"ok","service":"chaad-baad-api"}` |
| 3 | `POST /api/marketplace/shops/` (`s5_seller`) | `201` | `201` | Created pending shop `id=4` |
| 4a | `GET /api/marketplace/shops/admin-list/` (customer & seller) | `403` | `403`, `403` | Blocked by `IsAdminUser` |
| 4b | `GET /api/orders/admin-summary/` (customer & seller) | `403` | `403`, `403` | Blocked by `IsAdminUser` |
| 5 | `GET /api/marketplace/shops/admin-list/?is_verified=false` (admin) | `200` | `200` | Listed `count=1` pending shop |
| 6 | `PATCH /api/marketplace/shops/4/verify/` (`is_verified: true`, admin) | `200` | `200` | Updated `is_verified=True` |
| 7 | `GET /api/orders/admin-summary/` (admin) | `200` | `200` | Returned `shops: {total: 4, verified: 4, pending_verification: 0}`, `festivals: {total: 8, upcoming: 3}`, `orders: {total: 0, delivered_revenue: '0.00', estimated_commission_5pct: '0.00', estimated_commission_10pct: '0.00'}` |

---

## Known Limitations
1. **Commission figures are reporting estimates:** `estimated_commission_5pct` and `estimated_commission_10pct` are computed read-only analytics on delivered COD order totals.
2. **External payment & SMS gateways remain Post-MVP:** eSewa/Khalti and Sparrow SMS remain outside the Sprints 1–5 SYP release (Cash on Delivery is implemented end-to-end).
3. **Physical-device mobile test checklist pending sign-off:** Automated TypeScript compilation and Expo Android bundle export passed cleanly; the manual phone walkthrough is recorded with open `Result` cells in `docs/sprint-5-mobile-test.md`.
