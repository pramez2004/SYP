# Chaad Baad (चाडबाड) - Backend & Mobile App (Sprints 1–4)

Second Year Project (SYP), Sprint 4. This branch contains the full MVP backend (**Auth, Festivals, Marketplace, and Cart & COD Orders**) plus the redesigned **Expo React Native mobile app** through Sprint 3 (`ui-redesign` + Marketplace/Seller screens):

- User registration, login/logout, password management, and role-based access (`customer`, `seller`, `admin`)
- Nepali festival calendar with structured BS/AD dates, ritual steps, puja checklists (linked to verified marketplace products), and admin CRUD
- Marketplace API: categories, seller shops (with admin verification workflow), puja products, manual query filters, and seller dashboard endpoints
- Cart & Cash-on-Delivery (COD) Orders API: scoped cart CRUD, atomic COD checkout with `select_for_update()` locking and per-shop order splitting, strict seller status progression, and cancel stock restoration
- Mobile app screens (Sprints 1–3): Login, Register, Forgot Password, Home, Calendar, Festival Detail (rituals + persistent checklist + linked products), Marketplace (Products/Shops filters), Shop & Product Detail, Profile (EN/NE toggle, change password, logout), and Seller Portal (`MyShop`, `MyProducts`)

Mobile Cart, Checkout, and Order Tracking screens are planned for Sprint 4 Phase C; digital payment gateways (eSewa/Khalti) and SMS notifications remain future/Sprint 5 work.

## Tech stack
Django 5, Django REST Framework, SimpleJWT (JSON Web Tokens), PostgreSQL,
drf-spectacular (Swagger docs), Docker Compose (database), Expo React Native + TypeScript.

## Structure
```
backend/
  config/                  settings, urls, test settings
  apps/authentication/     User model, serializers, views, permissions, tests
  apps/festivals/          Festival, RitualStep, PujaItem (with optional product FK), views, seed_data, tests
  apps/marketplace/        Category, Shop, Product models, views, admin verification, seed_marketplace, tests
  apps/orders/             CartItem, Order, OrderItem models, atomic COD checkout, status state machine, tests
mobile/
  src/constants/           API config (EXPO_PUBLIC_API_URL) and theme
  src/context/             AuthContext (JWT + shared 401 refresh) and LanguageContext (persisted en/ne)
  src/i18n/                English (en.ts) and Nepali (ne.ts) dictionaries
  src/navigation/          Auth stack and bottom-tab AppNavigator
  src/screens/             Login, Register, ForgotPassword, Home, Calendar, Marketplace, ShopDetail, ProductDetail, FestivalDetail, Profile, MyShop, MyProducts
  src/services/            apiClient, festivalService, marketplaceService
  src/types/               TypeScript API contracts
  src/utils/               Date formatting, currency/product localization, and readable error helpers
docs/
  sprint-2-review.md       Sprint 2 deliverables, curl demo script, and limitations
  sprint-2-retrospective.md
  sprint-2-mobile-test.md  Manual mobile QA checklist
  sprint-3-review.md       Sprint 3 deliverables, verified curl demo script, and limitations
  sprint-3-retrospective.md
  sprint-3-mobile-test.md  Manual mobile QA checklist (Marketplace & Seller)
  sprint-4-review.md       Sprint 4 deliverables, verified curl demo script, and limitations
  sprint-4-retrospective.md
  system-design.md         Architecture, ERD, API & security design notes
docker-compose.yml         PostgreSQL for development
```

## Run the app

### 1. Backend
```bash
docker compose up -d                      # PostgreSQL
cd backend
source venv/bin/activate
python manage.py migrate
python manage.py seed_data                # idempotent: seeds 36 Nepali festivals across 10 traditions
python manage.py seed_rituals             # idempotent: seeds 14 occasion-based Nepali life rituals (Nwaran, Pasni, etc.)
python manage.py createsuperuser          # creates an ADMIN (role is set automatically)
python manage.py runserver 0.0.0.0:8000   # listen on LAN so a phone on WiFi can connect
```
If testing from a physical phone on WiFi, add your Mac's LAN IP to `ALLOWED_HOSTS` in `backend/.env` (for example `ALLOWED_HOSTS=localhost,127.0.0.1,192.168.1.100`).

#### Optional AI Setup (Groq + Offline Fallback)
The **Chaad Baad AI Suite** (`apps.ai_assistant`) uses Groq's OpenAI-compatible REST endpoint (`https://api.groq.com/openai/v1/chat/completions`) via Python stdlib `urllib.request`, with full offline database fallbacks when `GROQ_API_KEY` is blank or unreachable. Add these keys to `backend/.env` (see `backend/.env.example`):

```env
GROQ_API_KEY=gsk_your_key_here
GROQ_TEXT_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
```

#### Isolated LAN demo

Use a dedicated synthetic database for demo accounts. Enable `DEBUG` and
`ISOLATED_DEMO` and supply a synthetic `DEMO_SEED_PASSWORD` through local
configuration. Then run `python manage.py seed_marketplace`,
`python manage.py seed_riders` or `python manage.py seed_pandits` as needed.
The app uses ordinary LAN login. The indoor GPS simulator uses the existing assignment and location checks.
Completing delivery still requires the buyer PIN and, for COD, cash confirmation.

#### Password-reset delivery

Set a dedicated high-entropy `OTP_VERIFIER_KEY` through the existing secret
channel, separate from the Django and JWT keys. Configure the approved SMTP
provider. Recovery acknowledgements are generic. The backend keeps the OTP
and recipient in worker memory during delivery, while PostgreSQL stores the
keyed verifier and dispatch state. A missing safe mail configuration disables
recovery delivery. Rotating the verifier key requires a coordinated restart
of web and worker processes and a fresh code request for in-flight recovery.

Run `python manage.py dispatch_reset_email --once` for a bounded local batch.
Use synthetic accounts and a private synthetic mail sink for a LAN reset demo.
Isolated tests use mocked delivery in the guarded Django test process.

The proposed production Compose service runs
`python manage.py dispatch_reset_email --watch` using the compatible pinned
backend image and existing network. Set `RESET_WORKER_IMAGE`,
`RESET_WORKER_NETWORK`, and `RESET_WORKER_ENV_FILE` to the approved deployment
values. Choose a non-root `RESET_WORKER_UID_GID` compatible with the image.
Verify the runtime user, code working directory, database and SMTP
connectivity, monitoring, and the trusted peer boundary before enabling it.
[Reset email worker Compose example](deploy/reset-email-worker.compose.example.yml)

The approved cutover requires a compatible mobile client and coordinated
schema and application activation. Tokens issued before account revisions
were introduced require sign-in. An older reset client must update before
submitting the required challenge ID. Check the migration and rollback
restrictions before rollout.
[CB-SEC-004 rollout record](docs/tasks/CB-SEC-004-authentication-otp-hardening.md)

### 2. Mobile (Expo)
```bash
cd mobile
npm install
cp .env.example .env                      # set EXPO_PUBLIC_API_URL (localhost, 10.0.2.2, or Mac LAN IP)
npx expo start -c                         # open with Expo Go on phone, iOS simulator, or Android emulator
```
TypeScript check:
```bash
cd mobile && npx tsc --noEmit
```
> **Note (Expo Go compatibility):** `@react-native-async-storage/async-storage` is pinned to `2.2.0` because `3.x` is not included in the Expo Go runtime. See [docs/sprint-2-mobile-test.md](docs/sprint-2-mobile-test.md) for the manual verification script.

API docs (Swagger): http://localhost:8000/api/docs/

Run the backend tests from `backend/` with the existing virtual environment.

```bash
./venv/bin/python -E -B manage.py test --noinput
```

The default test profile uses in-memory SQLite and synthetic configuration.
The testing guide covers individual tests, SQLite isolation, and the optional native and Docker PostgreSQL 16 procedures. [Backend testing](docs/engineering/testing-standards.md#isolated-backend-verification) · [Disposable Docker PostgreSQL 16](docs/engineering/testing-standards.md#disposable-docker-postgresql-16)

## How it works
- **Registration:** anyone can register as `customer` or `seller`. The `admin`
  role can never be chosen at registration; admins come from `createsuperuser`
  or from another admin.
- **Login:** `POST /api/token/` issues an access token (15 minutes in
  production, 60 minutes in debug) and a rotating refresh token (7 days).
  Login uses shared source and identity limits.
- **Logout:** the server revokes the submitted owned refresh token. An issued
  access token can remain valid until its expiry.
- **Passwords:** Django validates and hashes passwords. Password changes and
  successful resets invalidate previous access and refresh authorization.
  Reset confirmation requires email, the opaque challenge ID, and the
  six-digit OTP. Public acknowledgement means the request was received.
- **Roles and permissions:** every user has one role. Endpoints are protected with
  permission classes (`IsCustomer`, `IsSeller`, `IsAdminUser`). Deny by default:
  all endpoints need a login unless marked public.

## API endpoints
| Method | Endpoint | Purpose | Who |
|---|---|---|---|
| POST | `/api/auth/register/` | Register customer or seller | Public |
| POST | `/api/token/` | Login (get access + refresh) | Public (throttled) |
| POST | `/api/token/refresh/` | New access token | Public (needs refresh token) |
| POST | `/api/auth/logout/` | Blacklist refresh token | Logged in |
| GET/PATCH | `/api/auth/profile/` | View / update own profile | Logged in |
| POST | `/api/auth/change-password/` | Change own password | Logged in |
| POST | `/api/auth/password-reset/` | Request a reset challenge (generic acknowledgement, source throttled) | Public |
| POST | `/api/auth/password-reset/confirm/` | Set new password with email, challenge ID and six-digit OTP | Public |
| GET | `/api/auth/permissions/` | My role and permissions | Logged in |
| GET | `/api/auth/users/` | List users | Admin |
| GET/PATCH | `/api/auth/users/{id}/` | View user; change role or activate/deactivate | Admin |
| GET | `/api/auth/demo/customer-area/` | Demo: proves role check | Customer |
| GET | `/api/auth/demo/seller-area/` | Demo: proves role check | Seller |
| GET | `/api/auth/demo/admin-area/` | Demo: proves role check | Admin |
| GET | `/api/festivals/` | List festivals (filter: `?is_national_holiday=`, `?is_featured=`, `?search=`) | Public |
| POST | `/api/festivals/` | Create festival | Admin |
| GET | `/api/festivals/{slug}/` | Festival detail with AD/BS dates, rituals & puja items | Public |
| PUT/PATCH/DELETE | `/api/festivals/{slug}/` | Update / delete festival | Admin |
| GET | `/api/festivals/{slug}/rituals/` | Ordered ritual steps for a festival | Public |
| GET | `/api/festivals/{slug}/checklist/` | Puja checklist split into `essential` & `optional` | Public |
| GET | `/api/festivals/upcoming/` | Upcoming festivals (`date_start >= today`, limit 10) | Public |
| GET | `/api/festivals/today/` | Festival(s) happening today | Public |
| GET | `/api/festivals/calendar/` | Calendar view (`?year=YYYY&month=M`; 400 on invalid) | Public |
| GET | `/api/festival-rituals/` | List ritual steps (`?festival=slug_or_id`) | Public |
| POST/PUT/PATCH/DELETE | `/api/festival-rituals/{id}/` | Create / update / delete ritual step | Admin |
| GET | `/api/festival-items/` | List puja checklist items (`?festival=slug_or_id`) | Public |
| POST/PUT/PATCH/DELETE | `/api/festival-items/{id}/` | Create / update / delete puja item | Admin |
| GET | `/api/rituals/` | List traditional life rituals (`?category=`, `?tradition=`, `?needs_pandit=`, `?search=`) | Public |
| POST | `/api/rituals/` | Create traditional life ritual | Admin |
| GET | `/api/rituals/{slug}/` | Life ritual detail with timing notes, steps & masked product items | Public |
| PUT/PATCH/DELETE | `/api/rituals/{slug}/` | Update / delete traditional life ritual | Admin |
| GET | `/api/rituals/{slug}/checklist/` | Life ritual checklist split into `essential` & `optional` | Public |
| GET/POST/PATCH/DELETE | `/api/ritual-steps/` (`{id}/`) | List (`?ritual=`) or manage life-ritual steps | Public read / Admin write |
| GET/POST/PATCH/DELETE | `/api/ritual-items/` (`{id}/`) | List (`?ritual=`) or manage life-ritual checklist items | Public read / Admin write |
| GET | `/api/marketplace/categories/` | List categories with public `product_count` (`?search=`, `?ordering=`) | Public |
| GET | `/api/marketplace/categories/{slug}/` | Retrieve single category | Public |
| POST/PATCH/DELETE | `/api/marketplace/categories/` (`{slug}/`) | Create / update / delete category | Admin |
| GET | `/api/marketplace/shops/` | List verified & active shops (`?city=`, `?search=`, `?ordering=`) | Public |
| GET | `/api/marketplace/shops/{id}/` | Verified & active shop detail with available products | Public |
| POST | `/api/marketplace/shops/` | Create shop (defaults to `is_verified=False`) | Seller |
| GET | `/api/marketplace/shops/my-shop/` | View seller's own shop(s) including unverified (`my-shops/` alias also supported) | Seller |
| PATCH/DELETE | `/api/marketplace/shops/{id}/` | Update / delete own shop (cannot self-verify) | Shop owner |
| PATCH | `/api/marketplace/shops/{id}/verify/` | Verify/unverify or activate/deactivate shop (`is_verified`, `is_active`) | Admin |
| GET | `/api/marketplace/products/` | List public products (`?city=`, `?category=`, `?shop=`, `?in_stock=`, `?search=`, `?ordering=`) | Public |
| GET | `/api/marketplace/products/{id}/` | Public product detail (only available & from verified active shop) | Public |
| POST | `/api/marketplace/products/` | Create product in verified active own shop | Verified Seller |
| GET | `/api/marketplace/products/my-products/` | List seller's own products including unavailable/inactive (`?is_available=`, `?shop=`, `?category=`) | Seller |
| PATCH/DELETE | `/api/marketplace/products/{id}/` | Update / delete own product | Shop owner |
| GET | `/api/orders/cart/` | View own cart items, item subtotals, and cart total | Logged in |
| POST | `/api/orders/cart/` | Add or update cart item quantity (checks stock & shop verification) | Logged in |
| PATCH/PUT | `/api/orders/cart/{id}/` | Update quantity of own cart item | Cart owner |
| DELETE | `/api/orders/cart/{id}/` | Remove single item from cart | Cart owner |
| DELETE | `/api/orders/cart/clear/` | Empty entire cart | Logged in |
| POST | `/api/orders/cart/checkout/` | Atomic Cash-on-Delivery checkout (groups by shop, deducts stock, clears cart) | Logged in |
| GET | `/api/orders/` | List scoped orders (`customer=user` / `shop__owner=user` / admin all; `?status=`, `?shop=`) | Logged in |
| GET | `/api/orders/seller-orders/` | List orders belonging to seller's own shop(s) (`?status=`, `?shop=`) | Seller |
| GET | `/api/orders/{id}/` | Retrieve full order detail with snapshotted `items` | Scoped owner / Admin |
| POST | `/api/orders/{id}/update_status/` | Strict forward status transition (`confirmed` → `packed` → `out_for_delivery` → `delivered`, or `cancelled`) | Shop owner |
| POST | `/api/orders/{id}/cancel/` | Cancel own `placed` order and restore product stock | Customer owner |
| GET | `/api/marketplace/shops/admin-list/` | Admin moderation queue for all shops (`?is_verified=`, `?is_active=`, `?city=`, `?search=`) | Admin |
| GET | `/api/orders/admin-summary/` | Platform aggregates (users, shops, festivals, products, COD revenue/commission, `top_shops`) | Admin |
| POST | `/api/ai/chat/` | Grounded RAG festival & puja kit chat (`Groq AI` + offline fallback, throttled `'ai'`) | Logged in |
| POST | `/api/ai/seller-helper/` | Bilingual `name_ne`, `description_en/ne`, and category suggester | Seller |
| GET | `/api/ai/recommendations/` | Up to 5 complementary verified products (`?product_id=`) | Public |
| GET | `/api/ai/search/` | Spelling-tolerant fuzzy bilingual search across products & festivals (`?q=&city=`) | Public |
| GET | `/api/ai/seller-demand/` | 45-day upcoming festival high-demand & low-stock alerts for seller | Seller |
| POST | `/api/ai/scan-list/` | Multimodal camera/gallery puja list OCR & local product matching (throttled `'ai'`) | Logged in |
| GET | `/api/health/` | Service health check (`{"status": "ok", "service": "chaad-baad-api"}`) | Public |

Note on language toggle: festival endpoints return both English (`_en`) and Nepali (`_ne`) fields (plus `date_bs.en` / `date_bs.ne`) in every response so the client handles language switching without a backend `?lang=` query parameter.

The three `demo` endpoints only exist to show role-based access working
(wrong role gets `403 Forbidden`). They are removed once real features use the roles.

## Role permissions
| Capability | Anonymous | Customer | Seller | Admin |
|---|---|---|---|---|
| Register | yes | - | - | - |
| Login / refresh | yes | yes | yes | yes |
| Logout, view/update own profile, change password | - | yes | yes | yes |
| Request / confirm password reset | yes | yes | yes | yes |
| List and view all users | - | - | - | yes |
| Change a user's role, activate / deactivate | - | - | - | yes |
| Customer-only / seller-only / admin-only demo area | - | own | own | own |

Rules: an admin cannot change their own role or active status (prevents
lock-out). Admins can change only `role` and `is_active` of other users.
