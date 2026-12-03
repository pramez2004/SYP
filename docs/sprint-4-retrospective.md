# Sprint 4 Retrospective

## What Went Well
- Pulling `apps.orders` onto `sprint-4` cleanly with zero new pip dependencies (`no django-filter`) kept `INSTALLED_APPS` and test execution fast (`< 0.6s` on in-memory SQLite) with no pending migration drift.
- Locking referenced `Product` rows via `select_for_update()` ordered by `id` in both atomic COD checkout and order cancellation prevents deadlocks and partial stock mutations when stock or city checks fail.
- Splitting multi-shop carts into separate per-shop `Order` records with snapshotted `product_name` and effective `unit_price` guarantees past order totals never drift when sellers edit prices later.
- Enforcing strict seller state transitions (`placed` → `confirmed` → `packed` → `out_for_delivery` → `delivered`, plus `cancelled` from `placed`/`confirmed`) cleanly handles `delivered_at`, `is_paid=True`, and single-pass stock restoration.

## What Went Wrong
- In `full-system`, `POST /api/orders/cart/` allowed adding quantities above `product.stock` or inactive/unverified shop items without validation, so the original `test_checkout_rejections` relied on invalid cart insertion rather than simulating post-add stock drops. Adding strict cart validation in `CartItemCreateSerializer`/`CartItemUpdateSerializer` and adjusting the stale-stock checkout test resolved both layers cleanly.
- During `APITestCase` checkout snapshot testing, mutating an in-memory `Product` instance before `refresh_from_db()` temporarily overwrote deducted DB stock back to its pre-checkout value, highlighting why test fixtures should update targeted fields (`QuerySet.update`) or refresh first after transactional API calls.

## What to Improve in Sprint 5 (and Phase C)
- Complete Sprint 4 Phase C (Mobile Cart, Checkout, Order Tracking, and Seller Order Fulfillment screens) and test multi-shop & out-of-stock flows on Expo Go.
- Document and prototype eSewa/Khalti webhook verification safely without breaking existing `cod` defaults (`payment_method='cod'` vs future gateway callbacks).
- Consider supporting multi-city basket warnings or per-city delivery grouping if cross-city courier support is added post-SYP.

---

## Personal Reflection Notes (Student)
- _[Add your personal notes on Sprint 4 teamwork, challenges, or viva preparation here.]_
