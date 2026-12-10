# CB-FE-001 Search, Pagination and Mobile Data Reliability

| Field | Entry |
| --- | --- |
| Workflow | Medium risk, Standard with assigned independent security review. |
| Baseline | `main` at `e80b2dabb2920a3b2e89bb11e99dd3fb7399e7fc`, clean tree and index, zero commits ahead or behind local `origin/main`. The live GitHub ref returned the same SHA. |
| Coordinator | `/root`, Technical Lead. |
| State | Implementation and writer checks completed after workspace authentication recovery. Exact-candidate reviews and acceptance evidence are recorded under ignored `.vscode/evidence/CB-FE-001/recovery/`. |
| Approval | The Product Owner authorized straightforward corrections within existing contracts, authorization and business rules. Acceptance and commit authorization are separate. |
| Write slot | The original slot log is preserved at `.vscode/evidence/CB-FE-001/write-slot.json`. Recovery slot transfers are recorded in `recovery/write-slot.json`. |

## Confirmed findings and approved implementation scope

Mobile first-page extraction limits marketplace discovery and inventory, order histories, moderation, ritual discovery and ritual selection. Shop detail calls the complete scoped product endpoint but its service discards the page metadata. The separate shop-detail serializer embeds an intentional preview of up to 20 products. Global search filters unfiltered first-page data for four categories and a complete Pandit array, then reports matches in those inputs as totals. Several search and filter flows can let old requests overwrite newer results. Several backing collections lack a unique ordering tie-breaker. Pandit directory and booking history currently return full arrays. The proposed mobile client will opt into existing fixed-size page semantics while callers without a page may continue using the array contract.

The proposed implementation retains DRF page metadata and constructs each next request from its fixed local endpoint and original parameters. Global search will use opt-in matching on the existing collections and preserve category grouping, filters, match semantics and ranking. Pandit dashboard tabs will use scoped counts and keep the authoritative financial summary. The rider dashboard uses its complete assignment response for ongoing GPS eligibility and complete tab counts. Scoped culture references and bounded previews stay intact.

### Prioritized findings

| Priority | Confirmed behavior | Planned correction |
| --- | --- | --- |
| High impact | Marketplace products and shops, shop products, seller inventory, customer and seller orders, admin shops and users, rituals and both selectors stop at the first server page. | Retain page metadata, provide bounded continuation and keep the current page context. |
| High impact | Global search filters four unfiltered first pages, plus the whole Pandit directory. Its counts reflect those inputs. | Search server-side per collection, render category counts and independently load each category. Preserve bilingual terms and dates, marketplace display fields and Pandit specialties and aliases. |
| Medium | Marketplace, rituals, Pandit discovery, admin shops and seller dispatch filters can commit responses in completion order. Customer order deep-link reload can override a newer filtered response. | Associate payload and errors with an account/session, focused screen and full filter/search/resource context. |
| Medium | Products, categories, festivals and rituals lack a unique tie-breaker on some ordering paths. An explicit sort on shops can also drop the default tie-breaker. | Append a primary key only after the existing ordering. Orders and users already have stable ordering. |
| Medium | Individual order detail requests hydrate each page through `Promise.all`. A single failed detail discards the page. Seller dispatch error recovery checks a refreshed list that can omit a selected order from a later page. | Keep the existing authorized detail shape, pin hydration to the same session, retry the affected page and revalidate dispatch against its specific order detail. |
| Medium | The marketplace's bounded fallback omits the selected product category. | Preserve category constraints within the fallback and keep the fallback preview distinct from normal results. |

Offset pagination can omit or repeat records when rows are inserted, removed or reordered between requests. Client deduplication can suppress repeated entries. Snapshot-consistent enumeration remains outside the existing page-number protocol. The audit established no material account leak or change to the existing role or privacy boundaries. Account switching, logout, continuation validation and stale-response handling are required regression cases for the new client mechanism.

## Audited mobile consumers and endpoint contracts

Conventional pages below use DRF `count`, `next`, `previous`, and `results`, with 20 items per page. The server does not expose a `page_size` override. Lists currently shown from an extracted first page have no route to the next page in that consumer.

| Screen and service | Endpoint and baseline contract | Filters, ordering, access and current interaction | Finding or intended treatment |
| --- | --- | --- | --- |
| Marketplace, `getProducts` | `/api/marketplace/products/`, conventional page | Public available products from active verified shops. Bilingual names/descriptions, city, category, shop and stock. Price, creation or name sort. Default newest. Screen shows skeleton, error and refresh. | Preserve metadata and filters, stabilize ordering and bound empty-result fallback. |
| Marketplace, `getShops` | `/api/marketplace/shops/`, conventional page | Public active verified shops. Name/city search and exact city filter. Rating, creation, name or verification sort. Default rating then newest and ID. Shared loading and refresh with product mode. | Independent request context per mode and page. |
| Marketplace and MyProducts, `getCategories` | `/api/marketplace/categories/`, conventional page | Public bilingual names and slug, sorted by order and name. Product counts respect public visibility. Category chips or selector use only the returned slice. | Allow extra categories on demand. Add stable ordering. |
| ShopDetail, `getShopDetail` and `getProducts` | `/api/marketplace/shops/{id}/` detail with bounded product preview, plus conventional `/api/marketplace/products/?shop={id}` page | Public scoped detail and available products. Initial load and refresh jointly fetch both; one failed request surfaces a screen error. | Page the existing product collection keyed by shop. Preserve shop detail shape. |
| MyProducts, `getMyProducts` and `getMyShop`; MyShop, `getMyShop` | `/api/marketplace/products/my-products/`, conventional page; `/api/marketplace/shops/my-shop/` and unused mobile wrapper for `/my-shops/`, complete arrays | Seller-owned records. Inventory supports catalog filters plus availability. MyProducts loads shops, inventory and categories together. MyShop opens one shop for editing. Shop details embed bounded previews. | Page inventory and selector. Keep the owned-shop array and editor. |
| Orders, `getOrdersWithDetails`; SellerOrders, `getSellerOrdersWithDetails` | `/api/orders/` and `/api/orders/seller-orders/`, conventional pages; detail via `/api/orders/{id}/` | List status/shop filters and newest placement then descending ID. Customer view gets owned records, seller view requires seller and owned shops. The general route additionally scopes rider assignments and privileged staff/admin access. Filter, initial load and refresh request list then up to 20 details. | Retain metadata, preserve actions and same-session details and retry the affected page. |
| SellerOrders dispatch, `fetchDeliveryPartners` | `/api/orders/delivery-partners/`, complete availability array | Seller/admin/staff. Active available riders, optional city, ordered by workload then ID. City/all switch and errors are local to the sheet. | Guard city/all responses by dispatch order and filter. Keep action contract and scopes. |
| RiderDashboard, `fetchRiderDeliveries` and `fetchRiderProfile` | `/api/orders/rider/deliveries/`, complete assignment array; `/api/orders/rider/profile/`, one object | Active delivery partner and current assignments, active first then assignment date/ID. Foreground and focused renewal, refresh, strict session and tracking scope. | Retain the eligibility response and current accurate active/history counts. |
| AdminShops and AdminUsers, `getAdminShops` and `getAdminUsers` | `/api/marketplace/shops/admin-list/` and `/api/auth/users/`, conventional pages | Admin-only. Shop moderation filters include city, state and verification, with name/city search, pending-first default and requested sort. Users order by ID. Existing retry and refresh. | Page both; stabilize custom shop sort and prevent stale shop filters. |
| AdminDashboard, `getAdminSummary` | `/api/orders/admin-summary/`, one aggregate with top-five shop preview | Admin-only. Server computes totals across eligible records and booking-only summaries. | Retain authoritative totals and bounded preview. |
| Rituals and PanditDetail selector, `getLifeRituals` | `/api/rituals/`, conventional page | Public bilingual name/timing search, category/tradition, needs-Pandit and featured filters, featured/name default. Rituals screen loads and refreshes filters; picker inside detail loads an unfiltered first page and falls back to empty on error. | Preserve header input focus, paginate the catalog and expose further picker entries and retry. |
| GlobalSearch, `getFestivals`, `getLifeRituals`, `getProducts`, `getShops`, `fetchPandits` | `/api/festivals/`, `/api/rituals/`, `/api/marketplace/products/`, `/api/marketplace/shops/`, conventional pages; `/api/pandits/`, complete array | Public. Festival default date ordering, bilingual names, tradition and feature/holiday filters. Global search downloads on mount, uses per-category token matching and independent success results, and has no explicit failed-category retry. | Search and page each category independently. Use actual category/filter counts. |
| Pandits, `fetchPandits`; RitualDetail, `fetchRecommendedPandits` | `/api/pandits/`, complete array; `/api/pandits/recommended/`, ranked preview up to five | Public verified profiles. Directory applies city/service area, specialty ritual, availability, tradition and search; location can affect ranking. RitualDetail shows three recommendations and links to the directory. | Add an opt-in bounded directory response preserving rank. Keep the recommendation preview. |
| PanditBookings and PanditDashboard, `fetchPanditBookings`; dashboard `fetchMyPanditProfile` | `/api/pandits/bookings/`, complete array; `/api/pandits/my-profile/`, one authoritative aggregate/profile | Customer-owned, assigned Pandit or admin scope, status filter, newest then ID. Focus/foreground/refresh can reload. Dashboard groups whole-list active/history counts; profile response supplies financial summary. | Opt into fixed pages and existing lifecycle grouping with server counts. Keep current booking-only finance. |
| Home, `getUpcomingFestivals`, `getTodayFestivals`; Calendar, `getCalendarFestivals` | `/api/festivals/upcoming/`, max ten; `/today/`, complete day; `/calendar/`, complete year/month window | Public date scope. Upcoming and calendar support tradition. Home uses optional unfiltered hero fallback. Calendar batches and caches month results. | Retain previews and complete reference arrays. |
| Home, FestivalDetail, RitualDetail and CelebrationPlanner, `fetchTrackedCelebrations` | `/api/festivals/tracked/`, complete owner array | Authenticated owner, ordered upcoming then past. Home renders tracked items, detail screens match by source, planner can choose a source. | Retain the data contract for the verified usage. |
| FestivalDetail and RitualDetail, `getFestivalRituals`, `getFestivalChecklist`, `getLifeRitualChecklist` | `/api/festivals/{slug}/rituals/`, scoped ordered steps; `/api/festivals/{slug}/checklist/` and `/api/rituals/{slug}/checklist/`, objects with grouped items | Public per-record subresources. Existing detail load and error handling. Linked marketplace data is visibility-filtered. | Retain complete reference data and masking. |
| Marketplace, `smartSearchMarketplace`; Saathi and CelebrationPlanner AI responses | `/api/ai/search/`, independent bounded product/festival previews; recommendations, scan and celebration-package endpoints return bounded nested data | Marketplace uses lexical fallback when normal search is empty. Other AI flows have their own loading states and actions. | Keep preview protocol and ranking. Preserve marketplace category constraint in the caller. |
| Marketplace and Cart, `getCart`; detail screens and checkout | `/api/orders/cart/`, cart with lines and authoritative count; shop/product/Pandit/booking/order/tracking/celebration detail and checkout responses, individual objects | Scoped public or authorized object reads with their existing item, message, status or tracking arrays. | Retain single-resource and aggregate contracts. |

Django admin changelists already have framework pagination plus staff and model permissions. The conventional public festival-ritual, festival-item, ritual-step and ritual-item collections have no mobile consumer. Their parent filters and existing public-read and admin-write scopes remain relevant to backend ordering. The `/api/ai/search/` preview and the mobile GlobalSearch screen have independent contracts.

## Preimplementation QA matrix

| Check | Evidence |
| --- | --- |
| Q1 Page contract and bounds | Empty, below/exact/above 20, partial final page, out-of-range and fixed page size. |
| Q2 Search and ordering | Synthetic tied rows beyond two pages, filters and order across pages, English and Nepali tokens, dates, legacy search and public eligibility. |
| Q3 Authorization and shape | Scoped second pages for customer, seller, Pandit and admin, unchanged legacy arrays and sensitive serializer behavior. |
| Q4 Mobile pages | Local parameters, duplicate triggers and IDs, malformed/foreign/repeated metadata, terminal, failed next page and successful retry. |
| Q5 Async state | Out-of-order search/filter, refresh during load-more, navigation, unmount, session replacement and logout. |
| Q6 Global and selectors | Independent category pages and errors, typed identities, truthful counts and access to eligible records beyond previews. |
| Q7 Presentation | Initial/empty/incremental/refresh states, existing actions, accessibility, theme and bilingual parity. |
| Q8 Runtime | Isolated SQLite, Django check and migration drift, disposable PostgreSQL, TypeScript, historical and compatible mobile harnesses, focused tracking and pagination checks. |

## Proposed implementation manifest

- `backend/config/{list_queries,test_list_pagination}.py`
- `backend/apps/{marketplace,festivals,pandits}/views.py`
- `backend/apps/pandits/booking_lifecycle.py`
- `mobile/src/screens/{Marketplace,ShopDetail,MyProducts,Orders,SellerOrders,AdminShops,AdminUsers,Rituals,PanditDetail,GlobalSearch,Pandits,PanditBookings,PanditDashboard}Screen.tsx`
- `mobile/src/services/{marketplaceService,ritualService,festivalService,panditService,orderService,adminService,fetchPage}.ts`
- `mobile/src/hooks/usePagedCollection.ts`
- `mobile/src/components/ui/PaginationFooter.tsx`
- `mobile/src/types/api.ts`
- `mobile/src/i18n/{en,ne}.ts`
- `mobile/tests/listPagination.test.cjs`
- This task record.

## Interim implementation and handoff

The native `mobile-engineer` (`/root/mobile`), `backend-engineer` (`/root/backend`) and `qa-engineer` (`/root/qa`) completed their audit or planning handoffs. The backend specialist held the only implementation slot and made the two changes below. The coordinator's separate write slots cover this record and the ignored evidence directory. All three specialist sessions lost access. Follow-up attempts and a fresh native `backend-engineer` launch (`/root/backend_recovery`) failed because the workspace token refresh was revoked. No implementation was reassigned to the coordinator.

| Actual worktree path | Interim change |
| --- | --- |
| `backend/apps/marketplace/views.py` | Uses stable sort tie-breakers for categories, shops and products. Adds opt-in `global_search` matching to public shop and product collections after their existing eligibility filters. Preserves the conventional page envelope and the ordinary `search` parameter. |
| `backend/config/list_queries.py` | Supplies stable ordering, bounded search token parsing, token conjunction across result fields and an optional DRF page adapter. The adapter remains unconnected to the Pandit endpoints. |
| `docs/tasks/CB-FE-001-search-pagination.md` | Audit, QA plan, scope and blocked handoff. |

The interim SQLite suite exposed two failing entrypoint isolation tests. Their subprocess builds a synthetic copy of `config` from an explicit allowlist that excludes the new module. Django's URL checks then fail importing `config.list_queries` before those tests reach their assertions. All four entrypoint checks passed in a scratch-only diagnostic that added the module to the fixture's allowlist. The backend writer can make that fixture correction or move the helper into the application namespace. The release candidate must preserve both isolation assertions and pass the whole suite. Any extra tracked path requires a slot manifest update. No mobile code or new tracked regression tests entered the interim diff.

Before the next implementation handoff, resume the backend writer against the recorded interim capture, resolve the fixture dependency and complete the approved festival/ritual and Pandit changes. The mobile writer then owns the page transport, request hook, footer and named consumers. Each response must still match the active auth session, account, focused screen, resource and normalized filters. Each continuation must resolve to the known API collection and the expected sequential page before the client makes a call using locally retained parameters. This design must be exercised with deferred responses, changed filters, changed accounts, refresh/load-more collisions and failed page retry. No first-page inference is sufficient for a later-page order action or a dashboard total.

If the planned server behavior is completed, deploy the compatible backend before the mobile build. Pending device evidence includes scrolling and refresh, five theme palettes, both locales, text scaling and VoiceOver/TalkBack announcements. Existing provider safeguards, booking calculations and rider tracking require their current automated regressions on the final candidate.

## Interim verification and definition of done checkpoint

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | Unverified. Mobile and remaining backend work is pending. |
| Diff stays in scope and preserves unrelated work | Pass for interim capture. The actual delta is the three paths listed above. |
| Architecture, API contracts, and compatibility maintained or changed with approval | Unverified for final candidate. Interim marketplace pages keep the same response envelope and permission checks. |
| Relevant regression tests added where needed | Unverified. Planned backend and controlled mobile tests remain pending. |
| Existing relevant automated tests pass | Fail on interim SQLite. Exit 1 with 195 passed, 2 failed and 71 PostgreSQL-only skips. The verified baseline had 197 passes and 71 skips. |
| Django system check passes where applicable | Pass on interim source, exit 0 using `config.settings_test`. |
| Migration drift, history, application and PostgreSQL behavior verified as applicable | Interim drift check passed, exit 0. The baseline evidence recorded 268 PostgreSQL passes and 53 migrations. The interim or final PostgreSQL run requires fresh evidence. Automatic approval review rejected the isolated run because its own authentication could not refresh. The run did not start. |
| TypeScript compilation passes where applicable | Pass on unchanged baseline mobile source, exit 0. A final implementation compile is pending. |
| EN/NE parity, theme tokens, vector icons, and device fallbacks preserved where applicable | Baseline 991 keys with placeholder parity. Mobile source and dependencies match the baseline. Final review pending. |
| Independent QA recorded `Pass` on the verified capture with identified evidence where required | Unverified. QA completed the matrix and baseline checks. Final review pending. |
| Independent security review recorded `Clear` on the verified capture with identified evidence where required and no open Critical or High release risks | Unverified. No final security review was launched. |
| Independent Code Reviewer recorded `Approve` on the verified capture with identified evidence and findings are resolved | Unverified. No final code review was launched. |
| Physical-device verification recorded where necessary | Unverified. No physical-device run was performed. |
| Documentation and evidence reflect actual behavior | Interim handoff records audit, partial implementation and verified limitations. |
| No unauthorized dependency, lockfile, or unrelated changes | Pass on interim capture. Manifest and lockfile are unchanged and AsyncStorage is pinned at `2.2.0`. |
| No tracked secrets, private data, or local artifacts in the diff | Pass on interim capture. Test data is synthetic and evidence is Git-ignored. |
| Working-tree snapshot and required evidence identities re-verified before final Product Owner approval, with approval binding both | Unverified. The interim manifest supports the blocked handoff. Final snapshot and acceptance manifest require completed implementation and review. |

QA ran the baseline suite using pinned Git source and isolated settings. The 43 compatible mobile checks and 17 focused tracking checks passed. The historical harness recorded 41 passes and two missing-navigation-mock failures before behavior assertions. The earlier CB-SEC-003 capture was reconstructed from the published commit, and its runtime, acceptance and push records were rechecked before this implementation began. Exact interim commands, evidence identities, and the slot release are recorded under ignored `.vscode/evidence/CB-FE-001/`.

## Authentication recovery and backend handoff

The coordinator reverified the three interim paths and all 26 bound artifacts without modifying the original evidence. The recovered backend, mobile and QA specialists completed a read-only execution probe. The narrowly approved Docker version probe succeeded, and the two pinned OCI platform images matched before runtime verification. The prior PostgreSQL attempt was rejected during approval review before it executed.

Backend Engineer `/root/backend_recovery` inherited the verified partial marketplace edits and held the write slot through the backend handoff. The scope added `backend/config/tests.py` to include `list_queries.py` in the deliberately isolated Django configuration fixture. Both previously failing assertions and their synthetic runtime, provider blocking and cleanup guarantees remained in place. All four actual-candidate entrypoint checks passed.

Conventional lists retain the DRF envelope and fixed size of 20. Product, category, shop, festival and ritual ordering now has a unique tie-breaker after existing sort fields. The five global collections apply separate opt-in `global_search` filtering with bounded input, preserved group ordering and filtered counts. Pandit directory and booking GETs accept an explicit page for the 20-record envelope. Omitting the page keeps the existing array. Opt-in previous links retain `page=1`. Booking groups use existing lifecycle and hold expiry rules, and counts are evaluated within the requesting account's existing role scope. Existing booking actions and serializer fields remain available. Paginating the directory bounds serialization and transfer. The existing Python ranking still evaluates eligible candidates before slicing, so this evidence does not establish a database-level scan bound for that path.

| Backend check | Result on the verified implementation source |
| --- | --- |
| Focused pagination and isolation fixture | 11 passed, exit 0. |
| Full isolated SQLite | 204 passed, 71 PostgreSQL-only skips, exit 0. |
| Django system and migration drift | Both exit 0. No migration changes detected. |
| Fresh disposable PostgreSQL 16.15 | 275 passed, 53 migrations, exit 0. Both images used their pinned Linux ARM64 identities. Backend source matched all 126 mounted runtime records. |
| PostgreSQL cleanup | Three stock databases and zero runner/test sessions after execution. Both task containers and the scratch volume removed, with existing Docker inventories matching before and after. |

## Mobile implementation handoff

Native Mobile Engineer `/root/mobile` took the slot after the backend contract stabilized. The writer used the installed Chaad Baad mobile design skill and kept the current screens, typed routes and theme system. Marketplace product and shop discovery, shop products, seller inventory, user and seller orders, admin users and shops, ritual discovery and selection, Pandit discovery, Pandit booking history and dashboard, and independent global search categories can each request subsequent pages. The shared page reader validates the endpoint, origin, filter context and next sequential page, then constructs the call from the local endpoint and original parameters. The shared hook identifies the account, role, auth session, focused screen, collection, search, filters and resource; it aborts retired requests and checks result identity before committing. It merges stable numeric IDs within each collection. Global categories retain independent identities and counts, and omit counts for requests that have yet to succeed.

Page controls use the existing Button and theme tokens. Search and filter changes invalidate pending results, blank search restores the appropriate default, and refresh supersedes pending page loads. An incremental failure keeps previously valid results and retries the same page. Protected scopes clear cached page rows on authorization denial. Seller dispatch revalidates the selected order directly after a failed assignment and cancels stale city-scope requests. Pandit dashboard tabs use server-filtered counts, with financial data still supplied by the existing profile summary. Rider location, indoor GPS, dispatch and aggregate rules retain their prior backend contracts. Marketplace smart search remains bounded to its pre-existing fallback, and applies the selected product category to its suggestions.

The first mobile handoff verified TypeScript, all 43 compatible baseline checks, all 17 tracking checks and 10 focused pagination and search checks. The fulfillment harness adapter supplies new screen-dependency mocks and preserves the prior assertions. The baseline historical harness separately reproduced 41 passes and two pre-assertion failures from its missing navigation mock. EN and NE both have 997 keys with placeholder parity. Manifest, lockfile and the exact `2.2.0` AsyncStorage pin remain identical to the baseline. Source review confirmed the themed footer, localized names, accessible loading, and 48-unit Button minimum. Physical-device scrolling, VoiceOver/TalkBack behavior and performance remain unverified.

### Updated regression matrix

| Check | Executed or expected evidence |
| --- | --- |
| Q1 and Q2 | Backend page boundaries, fixed size, stable ties, bilingual terms, dates and next/previous filters on both SQLite and PostgreSQL. |
| Q3 | Backend role-scoped later pages, public eligibility, opt-in legacy preservation, unchanged Pandit actions, lifecycle counts and existing privacy checks. Independent QA also exercised four additional synthetic contract probes. |
| Q4 and Q5 | Mobile tests exercise local trusted requests, unsafe or inconsistent continuation rejection, deduplication, retry, refresh, navigation changes, account logout and same-account relogin. |
| Q6 | A controlled GlobalSearch screen test verifies bilingual per-category calls, server counts and loading the selected category independently. Selector reachability is additionally inspected in source. |
| Q7 | Existing mobile behavior is covered by the compatible baseline and focused tracking suite, with theme, locale, accessibility and loading states reviewed in source. |
| Q8 | Isolated SQLite and fresh PostgreSQL suites, Django check and migration drift, TypeScript and mobile regressions. Runtime manifests bind source bytes and mode to the exact capture. |

### Exact implementation manifest

The 34-path candidate comprises seven backend paths, 26 mobile paths and this task record. The full path, mode and SHA-256 list is in the ignored recovery candidate manifest. Compared with the proposed scope above, `backend/config/tests.py` is the single added path to preserve the test-fixture contract. The app has no additional dependency, lockfile, schema or infrastructure changes.

Deployment requires the compatible backend ahead of the mobile build. Continuation smoke checks should confirm that deployed DRF URLs use the app's configured public origin through the existing proxy. Inserts, deletions and ordering changes between page-number requests can shift page boundaries. Client deduplication removes repeated IDs without establishing snapshot-consistent enumeration.

Final independent reviews and readiness are recorded outside the implementation digest. Product Owner acceptance and any later commit, push or deployment require their own authorization.

### R2 corrections after independent QA

R1 QA requested changes after reproducing two mobile defects on the exact first candidate. A failed refresh following an empty response could hide GlobalSearch category retry. A reload after a completed mutation could also be suppressed by a pending earlier refresh, leaving pre-mutation rows and actions visible.

R2 keeps retry visible for empty global categories and the affected selectors. Order, seller inventory and admin mutation refreshes supersede earlier reads within the same account, session, collection and resource, and refresh the current filter context. Ordinary duplicate load triggers remain bounded. The page reader now also rejects malformed raw query pairs that React Native's parser could partially interpret, while preserving percent-encoded query values. All four added regressions passed along with the original ten focused checks, TypeScript, 43 compatible checks and 17 tracking checks on the writer's isolated candidate. The fresh backend run is carried into R2 because all 126 backend runtime source files have identical bytes and modes. The three-path interim capture and first QA round remain in the evidence trail.

## R3 repository-owned mobile regression harness

The Product Owner authorized the three-file test correction after the historical harness reconciliation identified 22 baseline checks that depended on local evidence. R3 adds the three files below and updates this record. The cumulative candidate includes 37 paths relative to `e80b2dabb2920a3b2e89bb11e99dd3fb7399e7fc`. All R2 application and backend files are carried forward, with the same package manifest, lockfile and exact AsyncStorage `2.2.0` pin.

| Previously executed test source | Maintained path | Preserved checks |
| --- | --- | --- |
| Archived payment recovery | [paymentRecovery.test.cjs](../../mobile/tests/paymentRecovery.test.cjs) | 12 checks. Assertion bodies and mocked payment/recovery behavior are byte-identical. Source paths now start at the test directory. |
| Archived payment settlement | [paymentSettlement.test.cjs](../../mobile/tests/paymentSettlement.test.cjs) | 5 checks. Assertion bodies, settlement and receipt scenarios are byte-identical. Source paths now start at the test directory. |
| R2 compatible fulfillment adapter, with the CB-SEC-003-approved test bodies | [fulfillment.test.cjs](../../mobile/tests/fulfillment.test.cjs) | 5 checks. The complete approved mock wiring and test bodies are preserved. Source paths now start at the test directory. |

The original archived run on the published baseline remains 41 passes and two failures. The unmodified historical harness run on R2 remains 38 passes and five failures. Each R2 failure occurred during strict VM import resolution before the behavioral assertions. The archived tests and run artifacts retain their original identities.

| Historical test | First missing mock on R2 | Preserved behavior or approved policy |
| --- | --- | --- |
| Buyer cancellation requires the server cancel action even when the order is placed | `../components/ui/PaginationFooter` in OrdersScreen | The default, paid Khalti and reconciliation-held fixtures suppress Cancel. The server's `cancel` action enables it. |
| Seller fulfillment only renders backend-authorized actions and never offers direct rider delivery | `@react-navigation/native` in SellerOrdersScreen | Review hold suppresses Cancel and Mark Packed. Server-authorized cancellation and pickup remain visible, and the seller sees neither direct rider completion action. |
| Rider action gating keeps the active GPS demo available and requires server delivery eligibility | `@react-navigation/native` in RiderDashboardScreen | The CB-SEC-003-approved harness checks that completion requires the server action and that only a current eligible context can start Demo. It covers held orders, missing context and the authorized Demo callback. CB-SEC-003 explicitly superseded the archived held-demo expectation. |
| Rider completion sends four PIN digits and requires explicit COD collection only for cash orders | `@react-navigation/native` in RiderDashboardScreen | Confirmation remains visible for eligible orders. Synthetic PIN `0123` retains its leading zero. Cash without COD confirmation makes no request, cash confirmation includes the COD flag, and prepaid omits it. The compatible fixture selects by order ID. |
| Seller shop pickup uses its dedicated route and an explicit COD cash action | `@react-navigation/native` in SellerOrdersScreen | Opening the confirmation sends no request. Its explicit action sends one request via the dedicated shop-pickup route, with the cash flag for COD and an empty payload for prepaid. |

The maintained command is `node --test mobile/tests/*.test.cjs` from the source root. The writer verified 74 passes at the repository root and in a clean source capture using the installed dependencies. The 43 baseline checks include the 22 promoted tests plus 13 checkout and eight Pandit booking tests. The remaining suites contain 17 tracking checks and 14 pagination/search checks. TypeScript, 997 EN/NE keys and named placeholder parity, package identities, the test-name inventory and exact-candidate verification are recorded under the ignored `.vscode/evidence/CB-FE-001/recovery/r3/` evidence directory. A dependency installation from a fresh machine and physical-device behavior remain unverified.

R3 reuses R2's PostgreSQL and SQLite results only for exact backend runtime input identity. The fresh R2 disposable PostgreSQL execution passed 275 tests with 53 applied migrations and completed cleanup. R2 SQLite passed 204 tests with 71 PostgreSQL-only skips, all four isolation entrypoint checks passed, and Django system and migration drift checks passed. The R3 evidence verifies the same 126 runtime sources and pins the original runner, image, dependency and cleanup records.

The complete path, mode and SHA-256 manifest, fresh R3 independent dispositions and acceptance manifest are recorded outside the implementation hash. Product Owner acceptance and any later commit, push or deployment require separate authorization.
