# Sprint 5 Retrospective

## What Went Well
- Implementing the Admin Moderation Queue (`GET /api/marketplace/shops/admin-list/`), Platform Summary & Commission Report (`GET /api/orders/admin-summary/`), and `/api/health/` directly inside the existing 4 apps kept the project structure clean with zero new apps or pip dependencies.
- Testing `/api/orders/admin-summary/` immediately caught a Django ORM aggregation collision (`FieldError: Cannot compute Sum('total'): 'total' is an aggregate`), which was fixed cleanly by renaming the count alias to `total_orders`.
- Isolating moderation counts and delivered-only revenue aggregates (`Coalesce(Sum(...), Decimal('0.00'))`) ensures zero-state dashboards and commission calculations (`5%` and `10%`) never crash or divide on empty data.
- Reusing `ShopVerifySerializer`, `IsAdminUser`, and `timezone.localdate()` kept Sprint 5 consistent with Sprints 1–4 security and `Asia/Kathmandu` timezone guarantees.

## What Went Wrong
- Initial smoke verification of `Order.objects.aggregate(...)` raised `FieldError` because the `total=Count('id')` keyword shadowed the `Order.total` field referenced by `Sum('total')` within the same aggregate call.
- A few older `ModelAdmin` registrations (`CategoryAdmin`, `CartItemAdmin`) were missing `search_fields` or `list_filter` until audited during Sprint 5 hardening.

## Final Project Takeaways (Post-Sprint 5)
- Always run aggregation queries via `APITestCase` across empty and multi-status datasets so ORM alias collisions and zero-division/null-sum edge cases surface immediately.
- Enforcing strict RBAC (`401` anonymous, `403` wrong role, scoped owners elsewhere) and serializer/view separation across every sprint kept refactoring low-risk from Sprint 1 through Sprint 5.
- Maintaining synchronized EN/NE translation keys, theme tokens, and separate mobile verification scripts kept client releases reliable across Sprints 2–4 and prepared cleanly for Sprint 5 Phase C.

---

## Personal Reflection Notes (Student)
- _[Add your final reflection on the complete Chaad Baad SYP journey, viva prep, or lessons learned here.]_
