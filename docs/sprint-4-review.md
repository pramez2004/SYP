# Sprint 4 Review — Cart, Cash-on-Delivery Checkout & Orders (Backend & Mobile)

## Deliverables Implemented (Phases A, B & C)

## Deliverables Implemented (Phase A & Phase B)

- **Shopping Cart (`CartViewSet`, `/api/orders/cart/`)**:
  - Authenticated-only user-scoped cart (`GET /api/orders/cart/`, `POST /api/orders/cart/`, `PATCH/PUT /api/orders/cart/{id}/`, `DELETE /api/orders/cart/{id}/`, `DELETE /api/orders/cart/clear/`).
  - Validates `quantity >= 1`, `product.is_available=True`, `shop.is_active=True`, `shop.is_verified=True`, and `quantity <= product.stock` on both add and quantity update.
  - Computes item `line_total` (using `effective_price`) and `cart_total` cleanly; isolates carts strictly per user (`404` on accessing another user's cart item).

- **Atomic COD Checkout (`POST /api/orders/cart/checkout/`)**:
  - Executes inside `transaction.atomic()`, rejects empty carts (`400`), validates non-empty `delivery_city`, `delivery_address`, and `delivery_phone`.
  - Locks all referenced `Product` rows via `select_for_update()` ordered by `id` (preventing deadlocks).
  - Re-validates every item against locked DB stock, product availability, verified/active shop status, and case-insensitive `delivery_city == shop.city`, rolling back the entire transaction on any violation (`400`, never silently clamping stock to `0`).
  - Groups cart items by `shop` to create one Cash-on-Delivery `Order` per shop (`payment_method='cod'`, `is_paid=False`, `status='placed'`), snapshots `OrderItem` (`product_name`, effective `unit_price`, `quantity`, `line_total`), atomically deducts `product.stock`, and clears the user's cart (`201`).

- **Role-Scoped Order Tracking (`OrderViewSet`, `/api/orders/`)**:
  - Scoped read access: customers see only `customer=request.user`; sellers see only orders for shops they own via `GET /api/orders/` and `GET /api/orders/seller-orders/`; admins (`IsAdminUser`) can view all orders.
  - Supports manual query filters (`?status=`, `?shop=`) and deterministic `-placed_at, -id` ordering without `django-filter`.

- **Seller Status State Machine & Cancellation Stock Restoration**:
  - `POST /api/orders/{id}/update_status/`: strictly enforces `placed` → `confirmed`/`cancelled`, `confirmed` → `packed`/`cancelled`, `packed` → `out_for_delivery`, `out_for_delivery` → `delivered` (`delivered` and `cancelled` are terminal). Invalid transitions return `400` with `allowed_transitions`; setting `delivered` records `delivered_at` and `is_paid=True`.
  - `POST /api/orders/{id}/cancel/`: customers can cancel their own order only while `status == 'placed'`.
  - Both customer and seller cancellations lock the order and product rows via `select_for_update()` (ordered by `id`) inside `transaction.atomic()` and restore `product.stock += item.quantity` without double restoration.

- **Django Admin & Feature Testing**:
  - `Order` (with `OrderItemInline`) and `CartItem` registered in `backend/apps/orders/admin.py`.
  - Comprehensive DRF `APITestCase` coverage in `backend/apps/orders/tests.py` (`45` total backend tests passing).

- **Mobile Cart, Checkout & Orders (Phase C)**:
  - API types & service (`mobile/src/constants/config.ts`, `mobile/src/types/api.ts`, `mobile/src/services/orderService.ts`).
  - Add-to-Cart controls (`ProductDetailScreen.tsx` quantity stepper + inline feedback + header Cart icon; `FestivalDetailScreen.tsx` checklist quick-add alongside product link & local `AsyncStorage` ticks; `MarketplaceScreen.tsx` header Cart button with live item count badge).
  - Customer `CartScreen.tsx`: quantity steppers, item removal, Clear Cart confirm, and `KeyboardAvoidingView` COD checkout card (city chips, address/phone/note inputs, `Place COD Order`).
  - Customer `OrdersScreen.tsx` and Seller `SellerOrdersScreen.tsx`: status filter chips, order item summaries, visual 5-step progress tracker, customer cancel (`placed` only with confirm), seller state-machine progression (`placed` -> `confirmed` -> `packed` -> `out_for_delivery` -> `delivered`), and role-aware `OrdersTab` + **Profile -> Seller Portal -> Incoming Orders** entry.
  - Synchronized EN/NE translations (`mobile/src/i18n/en.ts`, `mobile/src/i18n/ne.ts`) and manual phone QA checklist (`docs/sprint-4-mobile-test.md`).
  - Mobile checks: `npx tsc --noEmit` (0 errors) and `npx expo export --platform android` clean bundle.

---

## ERD & Schema Updates

Sprint 4 completes the **full 12-table MVP relational schema** across `authentication`, `festivals`, `marketplace`, and `orders`:

- **`CartItem`** (`orders.CartItem`): `user` (FK to `User`), `product` (FK to `marketplace.Product`), `quantity`, `added_at`, unique `(user, product)`.
- **`Order`** (`orders.Order`): `customer` (FK to `User`), `shop` (FK to `marketplace.Shop`), `status`, `delivery_city`, `delivery_address`, `delivery_phone`, `subtotal`, `delivery_fee`, `total`, `payment_method`, `is_paid`, `customer_note`, `placed_at`, `confirmed_at`, `delivered_at`, `updated_at`.
- **`OrderItem`** (`orders.OrderItem`): `order` (FK to `Order`), `product` (nullable FK to `Product`, `SET_NULL`), `product_name`, `unit_price`, `quantity`, `line_total`.

---

## Automated Test Results

Command: `cd backend && ./venv/bin/python manage.py test --settings=config.settings_test`

- **Total tests:** `45` (`16` authentication + `13` festivals + `9` marketplace + `7` orders)
- **Result:** `OK` (`Ran 45 tests in 0.681s` on in-memory SQLite)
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

### 1. Customer Cart, COD Checkout, Seller Status Progression & Cancel Stock Restoration

```bash
BASE_URL="http://127.0.0.1:8000"
CUST_USER="order_cust"
CUST_EMAIL="order_cust@example.com"
CUST_PASS="DemoPass123!"

# 1) Register customer & obtain customer + seeded Damak seller tokens
curl -i -X POST "$BASE_URL/api/auth/register/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$CUST_USER\",\"email\":\"$CUST_EMAIL\",\"password\":\"$CUST_PASS\",\"password2\":\"$CUST_PASS\",\"role\":\"customer\",\"city\":\"Damak\"}"

CUST_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"$CUST_USER\",\"password\":\"$CUST_PASS\"}" | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

SELLER_TOKEN=$(curl -s -X POST "$BASE_URL/api/token/" \
  -H "Content-Type: application/json" \
  -d '{"username":"seller_damak","password":"SellerPass123!"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['access'])")

# 2) Pick a Damak product (initial stock=150) & add qty=3 to cart
PROD_ID=$(curl -s "$BASE_URL/api/marketplace/products/?city=Damak" | python3 -c "import sys, json; print(json.load(sys.stdin)['results'][0]['id'])")

curl -i -X POST "$BASE_URL/api/orders/cart/" \
  -H "Authorization: Bearer $CUST_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"product\":$PROD_ID,\"quantity\":3}"

curl -i -H "Authorization: Bearer $CUST_TOKEN" "$BASE_URL/api/orders/cart/"

# 3) Checkout Order #1 (Damak COD) -> verify stock deducted (150 -> 147)
ORDER1_ID=$(curl -s -X POST "$BASE_URL/api/orders/cart/checkout/" \
  -H "Authorization: Bearer $CUST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"delivery_city":"Damak","delivery_address":"Ward 6, Damak","delivery_phone":"9842600001"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['orders'][0]['id'])")

curl -s "$BASE_URL/api/marketplace/products/$PROD_ID/" | python3 -c "import sys, json; print('stock_after_checkout:', json.load(sys.stdin)['stock'])"

# 4) Seller views seller-orders/, tests invalid skip placed -> delivered (400), then completes delivery
curl -i -H "Authorization: Bearer $SELLER_TOKEN" "$BASE_URL/api/orders/seller-orders/"

curl -i -X POST "$BASE_URL/api/orders/$ORDER1_ID/update_status/" \
  -H "Authorization: Bearer $SELLER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"delivered"}'

for ST in confirmed packed out_for_delivery delivered; do
  curl -i -X POST "$BASE_URL/api/orders/$ORDER1_ID/update_status/" \
    -H "Authorization: Bearer $SELLER_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"status\":\"$ST\"}"
done

# 5) Customer places Order #2 (qty=2, stock 147 -> 145) and cancels while 'placed' -> stock restored (145 -> 147)
curl -s -o /dev/null -X POST "$BASE_URL/api/orders/cart/" \
  -H "Authorization: Bearer $CUST_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"product\":$PROD_ID,\"quantity\":2}"

ORDER2_ID=$(curl -s -X POST "$BASE_URL/api/orders/cart/checkout/" \
  -H "Authorization: Bearer $CUST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"delivery_city":"Damak","delivery_address":"Ward 6, Damak","delivery_phone":"9842600001"}' | python3 -c "import sys, json; print(json.load(sys.stdin)['orders'][0]['id'])")

curl -i -X POST "$BASE_URL/api/orders/$ORDER2_ID/cancel/" \
  -H "Authorization: Bearer $CUST_TOKEN"

curl -s "$BASE_URL/api/marketplace/products/$PROD_ID/" | python3 -c "import sys, json; print('stock_after_cancel:', json.load(sys.stdin)['stock'])"
```

### Observed Live `curl` Run Results (Fresh SQLite DB on `127.0.0.1:8124`)

| Step | Action | Expected | Observed | Notes |
|---|---|---|---|---|
| 1 | `POST /api/auth/register/` (`role: "customer"`) | `201` | `201` | Customer `order_cust` registered |
| 2a | `POST /api/orders/cart/` (`product: 4`, `quantity: 3`) | `201` | `201` | Added `Sacred Cotton Kalava (Raksha Sutra)` (stock `150`) |
| 2b | `GET /api/orders/cart/` | `200` | `200` | Returned cart item & computed total |
| 3 | `POST /api/orders/cart/checkout/` (Order #1) | `201` | `201` | Order `id=1` created; product stock dropped `150` → `147` |
| 4a | `GET /api/orders/seller-orders/` (`seller_damak`) | `200` | `200` | Listed Order `id=1` |
| 4b | `POST /api/orders/1/update_status/` (`"delivered"` skip) | `400` | `400` | Rejected invalid transition from `placed` |
| 4c | `POST /api/orders/1/update_status/` (`confirmed` → `packed` → `out_for_delivery` → `delivered`) | `200` each | `200`, `200`, `200`, `200` | `delivered` set `is_paid=True` and `delivered_at` |
| 5a | `POST /api/orders/cart/checkout/` (Order #2, `qty=2`) | `201` | `201` | Order `id=2` created; product stock dropped `147` → `145` |
| 5b | `POST /api/orders/2/cancel/` (by customer) | `200` | `200` | Cancelled; product stock restored `145` → `147` |

---

## Known Limitations
1. **Digital payments (eSewa / Khalti) & SMS alerts deferred:** Orders support Cash on Delivery (`payment_method='cod'`) only in the Sprint 4 MVP; digital payment gateways and SMS alerts remain future/Sprint 5 integrations.
2. **Single-city checkout restriction:** All shops in a single checkout must match the selected `delivery_city` (case-insensitive); cross-city baskets return `400` with the conflicting shop/city name.
3. **Physical-device mobile test checklist pending sign-off:** Automated TypeScript compilation and Expo Android bundle export passed cleanly; the manual phone walkthrough is recorded with open `Result` cells in `docs/sprint-4-mobile-test.md`.
