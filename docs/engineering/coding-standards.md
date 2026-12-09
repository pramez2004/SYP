# Coding standards

## Git and scope

- Work on `main`. Preserve historical branches, unrelated user changes, and ignored-file protections. Switching, creating, or deleting branches, rewriting history, force-pushing, and discarding user work are prohibited. Commit and push each require explicit Product Owner authorization and [snapshot verification](development-workflow.md#review-snapshots).
- Keep changes in approved paths. Reuse existing services, components, serializers, and API shapes where possible. Document compatibility, backfill, and rollback needs when a schema or contract changes. Keep dependency and lockfile changes within explicit scope.

## Django and PostgreSQL

- Enforce role, object ownership, and state rules in the backend. Validate payloads and transitions server-side. Mobile navigation is a usability control.
- Use precise monetary arithmetic, such as `Decimal` or integer minor units, with explicit currency conversion at provider boundaries. Verify provider settlement before marking online payments paid. Keep fulfillment and payment state separate.
- Protect cross-row invariants and retries with appropriate transactions, constraints, locking, and idempotency. Verify lock-sensitive behavior on disposable PostgreSQL. Use isolated SQLite for the broad API suite.
- Preserve compatibility for existing clients and stored data. For approved schema changes record the migration, existing-data impact, application order, and verification. Dry-run migration drift checks do not establish that migrations apply successfully.

## Expo and React Native

- Keep `@react-native-async-storage/async-storage` exactly `2.2.0` in the manifest and lock resolution. Preserve supported native and demonstration paths, including indoor GPS simulation. [GPS sharing hook](../../mobile/src/components/orders/useRiderGps.ts)
- Keep EN/NE translation leaf keys and named placeholders in parity. Use the language context, confirm interpolation, and check long Nepali labels and accessibility text on affected screens.
- Use theme tokens with the active palette and vector icons for controls. Avoid new static `COLORS` imports in screens. Existing exceptions include fixed embedded map CSS, a transparent ghost-button background, and an order-status helper with a static default whose current callers pass the active palette. Recheck exceptions when touching them. [Theme](../../mobile/src/constants/theme.ts) · [Map](../../mobile/src/components/orders/LiveRiderMap.tsx) · [Button](../../mobile/src/components/ui/Button.tsx) · [Order status](../../mobile/src/components/orders/OrderCards.tsx)
- Preserve API compatibility, error and loading handling, and accessibility across supported sizes and all five themes. Record checks on physical devices separately from compilation.

See [security standards](security-standards.md) and [testing standards](testing-standards.md) for controls and evidence.
