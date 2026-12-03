# Sprint 3 Review — Marketplace (Backend & Mobile)

## Deliverables Implemented (Phases A, B & C)

- **Categories (`CategoryViewSet`, `/api/marketplace/categories/`)**:
  - Public read (`list`, `retrieve` by `slug`) with annotated `product_count` counting only public products (`is_available=True`, `shop__is_active=True`, `shop__is_verified=True`).
  - Admin-only `POST`, `PATCH`, `DELETE` protected by `IsAdminUser` (`401` anonymous, `403` customer/seller).
  - DRF `SearchFilter` (`name_en`, `name_ne`, `slug`) and `OrderingFilter` (`order`, `name_en`).

- **Shops & Seller Verification (`ShopViewSet`, `/api/marketplace/shops/`)**:
  - Public `list` and `retrieve` strictly return `is_active=True, is_verified=True` shops, supporting `?city=` (case-insensitive) and `?search=` (`name`, `city`).
  - Authenticated sellers (`IsSeller`) can create shops (`POST /api/marketplace/shops/`) which always force `owner=request.user` and `is_verified=False`.
  - Authenticated sellers can inspect their own shops (including unverified/inactive ones) on `GET /api/marketplace/shops/my-shop/` (and `my-shops/`).
  - Owners (`IsShopOwner`) can edit or delete their own shop (`PATCH` / `DELETE`), while `perform_update` blocks sellers from self-verifying (`is_verified` stays unchanged).
  - Admins (`IsAdminUser`) can verify/unverify or activate/deactivate shops via `PATCH /api/marketplace/shops/{id}/verify/` (`ShopVerifySerializer`) as well as Django Admin (`list_editable = ('is_verified', 'is_active')`).

- **Products (`ProductViewSet`, `/api/marketplace/products/`)**:
  - Public `list` and `retrieve` strictly return `is_available=True, shop__is_active=True, shop__is_verified=True` products.
  - Manual query-parameter filtering (`?city=`, `?category=` by ID or slug, `?shop=`, `?in_stock=true|false`) alongside DRF `SearchFilter` (`name_en`, `name_ne`, `description_en`, `description_ne`) and `OrderingFilter` (`price`, `created_at`, `name_en`) — with no `django-filter` dependency.
  - Product creation (`POST /api/marketplace/products/`) requires `IsSeller` + `IsVerifiedShopSeller` and validates that the target shop belongs to `request.user` and is both `is_verified=True` and `is_active=True` (`403` otherwise).
  - Validation rejects `price <= 0`, `stock < 0`, `discount_price <= 0`, and `discount_price >= price`.
  - Sellers can inspect all of their own products (including unavailable or inactive-shop products) via `GET /api/marketplace/products/my-products/` with optional `?is_available=`, `?shop=`, `?category=`, `?city=`, and `?in_stock=` filters.

- **Festival Checklist ↔ Product Linking**:
  - Restored nullable `PujaItem.product` (`ForeignKey` to `marketplace.Product`, `on_delete=SET_NULL`, `null=True, blank=True`, `related_name='puja_items'`) in migration `festivals/migrations/0002_pujaitem_product.py`.
  - `PujaItemSerializer` exposes `product`, `product_name`, `product_price` (`effective_price`), and `shop_name` when the linked product is available and its shop is active and verified, and masks all four fields to `null` otherwise.

- **Marketplace Seed Command (`seed_marketplace`)**:
  - Separate idempotent management command `python manage.py seed_marketplace` (`backend/apps/marketplace/management/commands/seed_marketplace.py`) leaving `seed_data.py` untouched.
  - Seeds 6 categories, 3 demo seller accounts (`seller_damak`, `seller_birtamod`, `seller_itahari`, password `SellerPass123!`), 3 verified active shops in Damak, Birtamod, and Itahari, 10 sample puja products, and links matching `PujaItem` entries when `seed_data` festivals exist.

- **Feature Testing & Mobile QA**:
  - Backend: Expanded DRF `APITestCase` suites in `backend/apps/marketplace/tests.py` and `backend/apps/festivals/tests.py` (`38` total tests passing).
  - Mobile (Phase C):
    - API layer & types (`mobile/src/constants/config.ts`, `mobile/src/types/api.ts`, `mobile/src/services/marketplaceService.ts`, `mobile/src/utils/marketplaceUtils.ts`).
    - Customer screens: `MarketplaceScreen.tsx` (Products/Shops instant toggle, search, City & Category chips, skeletons/pull-to-refresh/retry/empty states), `ShopDetailScreen.tsx`, `ProductDetailScreen.tsx`, and `FestivalDetailScreen.tsx` checklist product chip navigation to `ProductDetail`.
    - Seller screens (`role === 'seller'` only): Seller Portal card in `ProfileScreen.tsx`, `MyShopScreen.tsx` (create/edit shop + verification banner), and `MyProductsScreen.tsx` (verification gate + list/add/edit/delete products).
    - Bilingual EN/NE dictionaries (`mobile/src/i18n/en.ts`, `mobile/src/i18n/ne.ts`) with synchronized key sets and manual mobile test checklist in `docs/sprint-3-mobile-test.md`.
    - Mobile checks: `npx tsc --noEmit` (0 errors) and `npx expo export --platform android` clean bundle.

---

## ERD & Schema Updates

- **`Category`** (`apps.marketplace`): implemented with `name_en`, `name_ne`, `slug` (unique), `icon`, `image`, `order`.
- **`Shop`** (`apps.marketplace`): implemented with `owner` (FK to `authentication.User`), `name`, `description`, `phone`, `city`, `address`, `logo`, `banner`, `is_verified` (default `False`), `is_active` (default `True`), `rating`, `total_reviews`, `created_at`, `updated_at`.
- **`Product`** (`apps.marketplace`): implemented with `shop` (FK to `Shop`), `category` (nullable FK to `Category`, `SET_NULL`), `name_en`, `name_ne`, `description_en`, `description_ne`, `price`, `discount_price` (nullable), `unit`, `image`, `stock`, `is_available`, `created_at`, `updated_at`.
- **`PujaItem`** (`apps.festivals`): restored nullable `product` (`ForeignKey` to `marketplace.Product`, `null=True, blank=True, on_delete=models.SET_NULL, related_name='puja_items'`) via `backend/apps/festivals/migrations/0002_pujaitem_product.py`.

---

## Automated Test Results

Command: `cd backend && ./venv/bin/python manage.py test --settings=config.settings_test`

- **Total tests:** `38` (`16` in `apps.authentication` + `13` in `apps.festivals` + `9` in `apps.marketplace`)
- **Result:** `OK` (`Ran 38 tests in 0.468s` on in-memory SQLite)
- **Migration check:** `python manage.py makemigrations --check --dry-run --settings=config.settings_test` → `No changes detected`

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

### 1. Public Browse, Festival Linking, Seller Verification & Product Creation

```bash
BASE_URL="http://127.0.0.1:8000"
ADMIN_USER="admin_demo"
ADMIN_PASS="AdminPass123!"
SELLER_USER="demo_seller"
SELLER_EMAIL="demo_seller@example.com"
SELLER_PASS="DemoPass123!"

# 1) Public browse: categories, verified active shops, filtered products
curl -i "$BASE_URL/api/marketplace/categories/"
curl -i "$BASE_URL/api/marketplace/shops/"
curl -i "$BASE_URL/api/marketplace/shops/?city=Damak"
curl -i "$BASE_URL/api/marketplace/products/?category=puja-samagri&in_stock=true"

# 2) Dashain checklist showing linked product_name, product_price, and shop_name
curl -i "$BASE_URL/api/festivals/dashain/checklist/"

# 3) Register seller and log in (seller + admin)
curl -i -X POST "$BASE_URL/api/auth/register/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$SELLER_USER\",\"email\":\"$SELLER_EMAIL\",\"password\":\"$SELLER_PASS\",\"password2\":\"$SELLER_PASS\",\"role\":\"seller\",\"city\":\"Damak\"}"

SELLER_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$SELLER_USER\",\"password\":\"$SELLER_PASS\"}" | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

ADMIN_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\"}" | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

# 4) Create shop (is_verified=True in payload is ignored -> defaults to False)
SHOP_ID=$(curl -s -X POST "$BASE_URL/api/marketplace/shops/" \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Demo Damak Puja Shop","city":"Damak","phone":"9842699999","is_verified":true}' | python3 -c "import sys, json; d=json.load(sys.stdin); print(d['id'])")

# 5) Unverified shop is hidden publicly (404) but visible via my-shop/ (200)
curl -i "$BASE_URL/api/marketplace/shops/$SHOP_ID/"
curl -i -H "Authorization: Bearer $SELLER_TOKEN" "$BASE_URL/api/marketplace/shops/my-shop/"

# 6) Unverified seller cannot create products (403) and cannot self-verify (remains False)
CAT_ID=$(curl -s "$BASE_URL/api/marketplace/categories/" | python3 -c "import sys, json; print(json.load(sys.stdin)['results'][0]['id'])")

curl -i -X POST "$BASE_URL/api/marketplace/products/" \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"shop\":$SHOP_ID,\"category\":$CAT_ID,\"name_en\":\"Brass Bell\",\"price\":\"350.00\",\"stock\":12}"

curl -i -X PATCH "$BASE_URL/api/marketplace/shops/$SHOP_ID/" \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"is_verified":true}'

# 7) Admin verifies shop (200, is_verified=True) -> seller can now create product (201)
curl -i -X PATCH "$BASE_URL/api/marketplace/shops/$SHOP_ID/verify/" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"is_verified":true}'

PROD_ID=$(curl -s -X POST "$BASE_URL/api/marketplace/products/" \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"shop\":$SHOP_ID,\"category\":$CAT_ID,\"name_en\":\"Brass Bell\",\"name_ne\":\"पित्तलको घण्टी\",\"price\":\"350.00\",\"stock\":12}" | python3 -c "import sys, json; print(json.load(sys.stdin)['id'])")

# 8) Newly verified shop & product now appear publicly (200) and in my-products/ (200)
curl -i "$BASE_URL/api/marketplace/shops/$SHOP_ID/"
curl -i "$BASE_URL/api/marketplace/products/$PROD_ID/"
curl -i -H "Authorization: Bearer $SELLER_TOKEN" "$BASE_URL/api/marketplace/products/my-products/"
```

### Observed Live `curl` Run Results (Fresh SQLite DB on `127.0.0.1:8123`)

| Step | Endpoint | Expected | Observed | Notes |
|---|---|---|---|---|
| 1a | `GET /api/marketplace/categories/` | `200` | `200` | Returned 6 seeded categories |
| 1b | `GET /api/marketplace/shops/` | `200` | `200` | Returned 3 verified active seeded shops |
| 1c | `GET /api/marketplace/shops/?city=Damak` | `200` | `200` | Filtered to Damak shop |
| 1d | `GET /api/marketplace/products/?category=puja-samagri&in_stock=true` | `200` | `200` | Filtered by slug + stock |
| 2 | `GET /api/festivals/dashain/checklist/` | `200` | `200` | Linked items returned `product_name`, `product_price` (e.g. `'95.00'`), `shop_name` |
| 3 | `POST /api/auth/register/` (`role: "seller"`) | `201` | `201` | Seller user registered |
| 4 | `POST /api/marketplace/shops/` (`is_verified: true`) | `201` | `201` | Created shop `id=4` with `is_verified=False` |
| 5a | `GET /api/marketplace/shops/4/` (unverified) | `404` | `404` | Hidden from public endpoint |
| 5b | `GET /api/marketplace/shops/my-shop/` (owner) | `200` | `200` | Visible to shop owner |
| 6a | `POST /api/marketplace/products/` (unverified shop) | `403` | `403` | Blocked by `IsVerifiedShopSeller` |
| 6b | `PATCH /api/marketplace/shops/4/` (`is_verified: true` by seller) | `200` | `200` | `is_verified` remained `False` |
| 7a | `PATCH /api/marketplace/shops/4/verify/` (`is_verified: true` by admin) | `200` | `200` | `is_verified` updated to `True` |
| 7b | `POST /api/marketplace/products/` (verified shop) | `201` | `201` | Created product `id=11` |
| 8a | `GET /api/marketplace/shops/4/` (after verification) | `200` | `200` | Shop now visible publicly |
| 8b | `GET /api/marketplace/products/11/` (after verification) | `200` | `200` | Product now visible publicly |
| 8c | `GET /api/marketplace/products/my-products/` | `200` | `200` | Listed seller's own products |

---

## Known Limitations
1. **Cart and Orders deferred to Sprint 4:** Shopping cart, *Add to Cart* actions, checkout, order lifecycle, and payment integrations remain on `full-system` until Sprint 4.
2. **Seeded products have no uploaded image files (`image: null`):** `seed_marketplace` creates text/price metadata only; media file uploads are handled separately in Admin/future media support.
3. **Physical-device mobile test checklist pending sign-off:** Automated TypeScript compilation and Expo Android bundle export passed; the manual Expo Go phone walkthrough is recorded with open `Result` cells in `docs/sprint-3-mobile-test.md`.
