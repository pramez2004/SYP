# CB-FE-006 Phase B1 · Celebration Planner readiness

The Product Owner authorized the backend foundation against published `main` at
`ece5d127bb4943944c3b155eb8c1e114aa625c1d`. This is a high-risk change because
package import shares cart locking with checkout, and booking evidence crosses an
ownership boundary. The candidate includes one additive migration and no data
migration. Phase B2 is a separate mobile assignment. Publication, deployment, and
application to a development or production database require separate authorization.

## Rules and compatibility

A valid saved plan counts as one completed step, including a plan without a package.
An unsaved plan earns zero credit even if draft controls contain confirmations.
An incomplete historical row keeps applicable evidence but earns no saved-plan step.
Final preparation always applies and remains explicitly reversible. Customers can
exclude the ceremony lead or supplies step separately. Each remaining step is
equally weighted. The server rounds half up with integer arithmetic. One, two,
and three of three applicable steps yield 33%, 67%, and 100%. Kathmandu dates
drive deadline urgency without completing any step.

Required supplies are ready when the customer says they are ready for this plan.
A cart, checkout, order, payment, or delivery never establishes supplies readiness.
Purchase and settlement outcomes remain in My Orders. A ceremony lead can be
confirmed independently or supported by an explicitly linked customer-owned ceremony
booking. The exact Kathmandu appointment date must match the plan. Festival
and life-ritual references present on the booking must match the saved plan.
Pending, expired, declined, canceled, legacy, and review-held appointments earn
no booking credit. A confirmed canonical ceremony, including awaiting service
acknowledgement, or a completed canonical ceremony earns credit. A consultation
never qualifies. Unlinking or canceling a booking preserves the customer's
independent arrangement. Excluding a lead clears the manual confirmation and
suppresses linked credit while preserving the underlying booking and link.

A material occurrence edit changes festival or life ritual, the normalized identity
of an unlinked custom event, or the AD date. This reopens prior lead evidence and
releases the active plan link. An occurrence change, package tier change, or
change in aggregated product IDs and quantities reopens prior supplies evidence.
A change to the ceremony or supplies applicability or required supplies basis
also reopens a checked final step. Price, descriptive item metadata, preferred
city, guest count alone, notes and display fields leave evidence intact.
The customer saves material changes first and then confirms again against the
returned version. Versionless material edits cannot invalidate authoritative
links, explicit applicability, or new protected readiness evidence. An affected
legacy positive stays fenced after its preparation requirements change.
An explicit versioned manual lead or final confirmation field establishes its
fence even when reversing or adopting an existing legacy value. The first
fence advances the version. Repeating the same value at the current version
is a no-op once the fence is established. A versionless already-false value
remains a no-op. Untouched legacy plans retain the prior explicit toggle
behavior. The server uses one owned-plan query and one Kathmandu time
observation for list grouping and all returned readiness metadata. Upcoming and
current rows sort by date and ID ascending. Past rows sort by date and ID descending.

## API and Phase B2 handoff

Existing authenticated URLs and owner scope are retained. Old response properties
remain. The deprecated `is_package_ordered` always projects false. The
deprecated `pandit_booking_id` projects the exposed canonical association only.
Writes to these legacy fields or calculated output are ignored and leave the
preserved raw database values untouched. The accepted mobile app sends neither
legacy claim. Personal plan operations require an active owner. Package import
keeps its existing buyer role policy. Creating a ceremony link requires the
customer role and an eligible appointment owned by that account. Plan and
package responses use private, no-store caching.

| Field | Shape and use |
| --- | --- |
| `readiness_version` | Integer starting at 1. For a saved plan, send the returned version with every B2 PATCH and versioned import. A change increments it. A repeated action using the current version and equal fields leaves it unchanged. A stale request returns 409 `readiness_version_changed`. Refresh before retrying. |
| `completed_steps`, `applicable_steps`, `readiness_percent` | Read-only values from one server projection. Show the counts and percentage together. Use a draft label without achieved progress before the first save. |
| `supplies_state` | Write `pending`, `ready`, or `not_required`. Also reads `review_required`. An explicit change resolves uncertainty. |
| `ceremony_lead_not_required`, `priest_arranged`, `final_check_done` | Reversible booleans. A positive manual lead cannot coexist with a not-required lead. Final remains applicable. |
| `ceremony_booking_id`, `ceremony_booking_state` | Set an eligible ID, or null to unlink. State is read-only and can be null, requested, accepted, confirmed, awaiting_acknowledgement, completed, canceled as `cancelled`, declined, expired, `review_required`, or `unavailable`. A missing or incompatible current association exposes no ID. Booking state can change independently of the saved plan version. |
| `milestones` | Retains the four old keys and status values `completed`, `upcoming`, `due_now` and `overdue`. Use `applicable`, `completed`, independent nullable `urgency`, and `review_required`. `source` is `saved_plan`, `manual`, `booking`, or null. `review_reason` is `legacy_purchase_unverified`, `legacy_booking_unverified`, `scope_changed`, `booking_needs_review`, or null. A not-required step is incomplete, outside the denominator, and has null urgency. |

Example PATCH on an existing saved plan at version 3.

```json
{"readiness_version": 3, "supplies_state": "ready"}
```

An unexpected version, missing version for new controls or fenced attestations,
or combined positive confirmation and material edits returns a conflict. Preserve
the draft, refresh proof, save requirements first, then let the customer make
a fresh choice. If historical duplicate festival plans make POST ambiguous,
the server returns `multiple_saved_plans`. Reassigning another plan to an
already tracked festival returns `festival_already_tracked` and preserves both
records. Ask the customer to open the exact plan ID. Use GET/detail and refresh authoritative booking status on return.
An unavailable refresh leaves the last saved result visibly stale. The
subsequent native phase owns copy, assistive technology, screen states and
device checks.

### Package cart import

POST `/api/festivals/tracked/<id>/add-package-to-cart/` with
`{"readiness_version": 4}` to use the reviewed saved list. The deployed
client may still post `{}`. Unversioned callers can provide an optional
positive `items` array. An omitted or empty array uses the saved list.
Malformed input is rejected. Keys are positive product IDs, with up to 100
lines and an aggregate of up to 100,000 units per product. Duplicate entries
are combined. The action tops up to each requested quantity, capped by current
eligible stock. Existing cart quantities count toward coverage. The server
never reduces the cart through import, and a no-op leaves the cart revision
unchanged. The cart is shared across the customer's plans. No item, inventory
reservation, or preparation credit is attributed to any plan through import.

The existing `cart`, `added_count`, `total_units_added`, `skipped_items`
and `tracked_celebration_id` fields are retained. `added_count` counts
distinct product lines with a positive delta. `skipped_items` includes
shortfall lines, including partially added stock-capped lines. Also use
`total_units_requested`, `total_units_shortfall`, and `outcome`
(`none_added`, `already_sufficient`, `partial`, `full`).
Each element of `lines` includes product ID and its safe display label,
`requested_quantity`, `previous_quantity`, `added_quantity`,
`covered_quantity`, `shortfall_quantity`, and `reason`.
Reasons include `missing`, `unavailable`, `out_of_stock`,
`stock_capped`, `already_sufficient`, and `added`.
An unknown response calls for a cart refresh before any deliberate retry.

## Historical records, rollout and rollback

The raw purchase flag may represent a successful cart addition. Existing cart,
checkout and order rows have no reliable provenance for linking a historical
purchase to a plan. Existing booking IDs were unvalidated numeric values.
New nullable supply state and ceremony link leave these fields untouched.
Raw claims alone earn no verified credit. Explicitly confirming supplies or
marking them pending or not needed resolves their warning. The customer can
resolve a legacy booking warning through an eligible explicit link, removal,
independent confirmation, or explicit applicability. Historical manual lead and
final flags retain credit until changed by the customer or invalidated by a
material edit. The Django admin treats saved plan records as view-only.

Migration 0007 adds nullable state, a nullable unique booking FK, transitional
review/fence fields, the version and consistency constraints. It also protects
catalog occurrences referenced by saved plans. The existing admin deletion
workflow respects the protection and the API returns 409
`occasion_has_saved_plans` for a referenced festival or ritual. Unreferenced
catalog records can still be deleted. Persistent database
defaults keep old ORM inserts structurally valid during rollout. There is no
historical inference, merge, rewrite, or backfill. Remove old app-server writers
before enabling the new controls so cart adds and old booking claims cannot
write legacy fields concurrently with the safe service. Disable B2 controls to
roll back the client. Retain the schema and the server-side legacy fence when
rolling the application back to a safe compatible build. Reversing the schema
after new attestations or links were written would discard those new fields.
Test operational rollback separately before deployment and preserve the
existing development and production databases until explicitly authorized.

## Candidate inventory and verification

- `backend/apps/festivals/models.py`, `readiness.py`, `serializers.py`,
  `views.py`, and `admin.py`
- `backend/apps/festivals/migrations/0007_readiness_evidence.py`
- `backend/apps/festivals/tests.py`, `test_readiness_migration.py`,
  `backend/apps/orders/test_checkout_concurrency.py` and
  `backend/apps/pandits/test_booking_migration.py`
- This task record

The old arbitrary booking ID and package-order assertion now check that those
claims cannot earn credit. The positive progression uses explicit supplies
attestation. The checkout race still verifies generation fencing and stock
reservation, with requested targets reflecting top-up. The Pandit rollback
tests use the historical 0002 model so the test deletion collector uses the
historical schema. The migration reversal and historical value assertions
are retained. Final confirmation coverage still checks list/detail equivalence,
time boundaries and reversible explicit writes. Current tests also cover version conflicts, migration
round-trip, historical claim resolution and stock shortfalls.

Corrective writer verification from `backend/` used the isolated SQLite profile.
`./venv/bin/python -E -B manage.py test --settings=config.settings_test --noinput apps.festivals apps.pandits.test_booking_migration`
exited 0 with 71 passes. Django system and migration drift checks exited 0.
The coordinator maintains the exact candidate snapshot and applicable full SQLite, PostgreSQL,
mobile and configuration gate results, including named independent review
dispositions and evidence hashes, in the private handoff. Runtime migration,
mobile changes and physical-device interaction await their separately approved
work.
