# Sprint 3 Retrospective

## What Went Well
- Branching `sprint-3` cleanly from `ui-redesign` kept the Sprints 1–2 redesigned mobile UI, theme tokens, and `docs/system-design.md` intact while isolating Sprint 3 marketplace backend work from `orders` (`full-system`).
- Separating `seed_marketplace` from `seed_data` preserved all existing Sprint 2 festival tests and counts while providing idempotent seeding for 6 categories, 3 verified shops (Damak, Birtamod, Itahari), 10 products, and Dashain `PujaItem` links.
- Restoring `PujaItem.product` as a nullable FK with serializer visibility checks (`_is_public_product`) cleanly masks product price and shop details whenever a linked item becomes unavailable or its shop is unverified/deactivated.
- Keeping manual query-parameter filtering (`?city=`, `?category=` by ID or slug, `?shop=`, `?in_stock=`) alongside DRF `SearchFilter` and `OrderingFilter` avoided pulling `django-filter` back into dependencies.
- All 38 automated tests (`16` auth + `13` festivals + `9` marketplace) pass in under 0.5 seconds on in-memory SQLite (`config.settings_test`).

## What Went Wrong
- Copying `apps/marketplace` directly from `full-system` initially included `django_filters` imports and queryset logic that exposed unverified shops and unavailable products on public list/retrieve endpoints.
- During `APITestCase` runs with `multipart/form-data`, `ShopVerifySerializer` (`BooleanField(required=False)` without `allow_null=True` or default `None`) treated an omitted `is_active` key as `False`, which silently deactivated a shop when an admin verified it with `{"is_verified": True}`. Adding `allow_null=True, default=None` and key-presence checks resolved the bug cleanly.
- `ShopViewSet` initially lacked an explicit `.order_by(...)` on `get_queryset()`, triggering DRF pagination `UnorderedObjectListWarning` until an explicit ordering was added.

## What to Improve in Sprint 4
- Test serializers containing boolean fields against both JSON and `multipart/form-data` payloads early (especially for upcoming image/receipt upload flows).
- Finish Sprint 3 Phase C (Mobile Marketplace browse, Shop detail, and Seller screens) and validate end-to-end API consumption from Expo Go before starting Cart and Orders (`apps.orders`) in Sprint 4.
- Keep admin moderation flows (`verify/`, `is_available`) tested alongside public read visibility whenever new marketplace models are introduced.

---

## Personal Reflection Notes (Student)
- _[Add your personal notes on Sprint 3 collaboration, challenges, or viva preparation here.]_
