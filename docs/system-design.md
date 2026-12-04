# Chaad Baad (चाडबाड) — System Design Document

**Project:** Chaad Baad (चाडबाड) — Bilingual Nepali Festival Calendar, Puja Guide & Local Marketplace  
**Program:** B.Sc. (Hons) Computing / BIT — Second Year Project (SYP)  
**Repository Branch Scope:** Written against `sprint-5` (**Sprints 1–5 Complete Final System** implemented across backend and mobile: Auth, Festivals, Marketplace, Cart & COD Orders, and Admin Portal/Reporting), with external eSewa/Khalti and Sparrow SMS gateways noted as post-SYP future integrations.

---

## Implementation Status Legend

To keep this document strictly aligned with the codebase on GitHub:

| Label | Meaning |
|---|---|
| **Currently Implemented (Sprints 1–5 — Complete Final System)** | Present and runnable across `authentication`, `festivals`, `marketplace`, `orders`, health/admin APIs (`/api/health/`, `/api/marketplace/shops/admin-list/`, `/api/orders/admin-summary/`), and the complete mobile app (Auth, Home, Calendar, Festival Detail, Marketplace, Shop/Product Detail, Cart & COD Checkout, Customer & Seller Orders, Profile, Seller Portal, and Admin Portal). |
| **Future External Integrations (Post-MVP)** | External **eSewa / Khalti** digital payment gateways and **Sparrow SMS** / production SMTP notifications. |
| **Future Scope (Post-SYP)** | Post-graduation roadmap ideas beyond the SYP scope (Pandit booking, multi-tradition calendars, automated push notifications). |

---

## 1. System Overview & Architecture

Chaad Baad (चाडबाड) helps Nepali families track upcoming festivals in both **Bikram Sambat (BS)** and **Gregorian (AD)** calendars, follow step-by-step **puja ritual guides**, and manage **per-festival puja item checklists** in Nepali or English. In Sprints 3–5, the platform expands to connect checklists with verified local puja-item sellers in cities such as Damak, Birtamod, and Itahari.

The system follows a **three-tier client–API–database architecture**:

1. **Client Tier (Currently Implemented — Sprints 1–5):** An **Expo React Native + TypeScript** mobile application communicating over HTTPS/JSON via Axios, storing JWT tokens, language preferences, and checklist ticks locally in `AsyncStorage`.
2. **Application / API Tier (Currently Implemented — Sprints 1–5):** A stateless **Django 5 + Django REST Framework** backend exposing version-independent `/api/...` REST endpoints, secured with **SimpleJWT** bearer tokens, role-based permissions, health probe (`/api/health/`), and scoped rate throttling. Interactive OpenAPI documentation is generated via **drf-spectacular** (`/api/docs/`, `/api/redoc/`).
3. **Data & External Services Tier:**
   - **Currently Implemented:** **PostgreSQL 16** (`postgres:16-alpine` via Docker Compose) for development/production persistence, and **SQLite in-memory** (`config/settings_test.py`) for automated tests.
   - **Future External Integrations:** **eSewa / Khalti** payment gateways, **Sparrow SMS** notifications, and **SMTP email service** replacing Django's console email backend for production password resets.

```mermaid
flowchart TB
    subgraph Client["Presentation Tier (Mobile App - Implemented Sprints 1-5)"]
        RN["Expo React Native + TypeScript\n(Auth, Home, Calendar, Marketplace, Cart, Orders, Seller, Admin)"]
        AS["AsyncStorage (v2.2.0)\nJWT Tokens, Language, Checklist Ticks"]
        RN <--> AS
    end

    subgraph API["Application Tier (Django 5 + DRF)"]
        Auth["apps.authentication\nJWT Login, Register, RBAC, Admin Users\n[Implemented Sprints 1-5]"]
        Fest["apps.festivals\nFestival Calendar, Rituals, Puja Checklist\n[Implemented Sprints 1-5]"]
        Mkt["apps.marketplace\nShops, Categories, Products, Admin Queue\n[Implemented Sprints 3-5]"]
        Ord["apps.orders\nCart, Atomic COD Checkout, Orders, Admin Summary\n[Implemented Sprints 4-5]"]
        Docs["drf-spectacular + /api/health/\nOpenAPI Docs & Service Probe"]
    end

    subgraph Data["Data & External Tier"]
        PG["PostgreSQL 16 (Docker)\nPrimary Relational Database"]
        Email["Email Backend\nConsole (Dev) / SMTP (Future)"]
        Pay["eSewa & Khalti Gateways\n[Post-MVP Future]"]
        SMS["Sparrow SMS Gateway\n[Post-MVP Future]"]
    end

    RN -->|"REST JSON + Bearer JWT"| Auth
    RN -->|"REST JSON (Public Read)"| Fest
    RN -->|"REST JSON + Bearer JWT (Sellers/Admins)"| Mkt
    RN -->|"REST JSON + Bearer JWT"| Ord

    Auth --> PG
    Fest --> PG
    Mkt --> PG
    Ord --> PG

    Auth --> Email
    Ord -.-> Pay
    Ord -.-> SMS
```

---

## 2. Technology Stack & Justification

### Backend (`backend/requirements.txt` & `docker-compose.yml`)

| Component | Package / Version | Justification |
|---|---|---|
| Web Framework | `Django>=5.1,<6.0` (generated with 5.2.18) | Mature ORM, built-in admin for festival data entry, PBKDF2 password hashing, and timezone utilities (`Asia/Kathmandu`). |
| REST API | `djangorestframework>=3.15,<4.0` | Declarative serializers, viewsets, pagination (`PAGE_SIZE=20`), and clean permission/throttling hooks. |
| Authentication | `djangorestframework-simplejwt>=5.3,<6.0` | Stateless JWT access/refresh tokens with built-in token rotation and server-side blacklist tables. |
| CORS | `django-cors-headers>=4.4,<5.0` | Allows local Expo/web development origins to communicate with the Django API. |
| Database Driver | `psycopg[binary]>=3.2,<4.0` | Modern PostgreSQL adapter for Python supporting Django 5. |
| Database Server | `postgres:16-alpine` (Docker Compose) | Reproducible local database container (`chaadbaad_db`, port `5432`) with persistent volume `postgres_data`. |
| Media Handling | `Pillow>=10.4,<11.0` | Required by Django `ImageField` for user avatars, festival images/banners, and future product photos. |
| Configuration | `python-decouple>=3.8,<4.0` | Separates `.env` secrets (`SECRET_KEY`, `DB_*`, `ALLOWED_HOSTS`) from source code. |
| API Docs | `drf-spectacular>=0.27,<1.0` | Auto-generates OpenAPI 3 schema (`/api/schema/`), Swagger UI (`/api/docs/`), and Redoc (`/api/redoc/`). |

### Mobile (`mobile/package.json`)

| Component | Package / Version | Justification |
|---|---|---|
| App Runtime | `expo ~58.1.0`, `react 19.3.0`, `react-native 0.88.1` | Rapid cross-platform mobile development and instant phone testing via Expo Go without native builds. |
| Language | `typescript ~6.0.3` (strict mode) | Compile-time type safety across API DTOs (`src/types/api.ts`), theme tokens, and UI components. |
| Navigation | `@react-navigation/native ^7.5.1`, `native-stack ^7.21.0`, `bottom-tabs ^7.21.0` | Native-feeling stack transitions (`FestivalDetail`, Auth flow) and 3-tab bottom navigation (`Home`, `Calendar`, `Profile`). |
| Safe Areas & Screens | `react-native-safe-area-context ~5.11.1`, `react-native-screens ~4.30.1` | Respects Android/iOS notches and gesture bars while keeping screen memory usage low. |
| Networking | `axios ^1.20.0` | Request/response interceptors allow centralized Bearer token attachment and concurrent 401 token refresh handling. |
| Local Storage | `@react-native-async-storage/async-storage 2.2.0` | Persists `access_token`, `refresh_token`, `app_language`, and per-festival checklist ticks (`festival_checklist_ticks_<slug>`). **Pinned strictly to `2.2.0`** because AsyncStorage `3.x` is not included in the Expo Go native runtime and fails at launch. |
| Vector Icons | `@expo/vector-icons ^15.0.2` | Expo Go–compatible `MaterialCommunityIcons` icon family replacing inconsistent OS emojis in UI controls. |

---

## 3. Database Design

### Currently Implemented Tables (Sprints 1–4 — Full 12-Table MVP)

1. **`User` (`authentication.User`, extends `AbstractUser`):**
   - `email` (`EmailField`, `unique=True`), `role` (`customer` | `seller` | `admin`, default `customer`), `phone_number` (`CharField(15)`), `avatar` (`ImageField`), `preferred_language` (`en` | `ne`, default `ne`), `city` (`CharField(100)`), `address` (`TextField`), `created_at`, `updated_at`.
   - `User.save()` automatically sets `role = 'admin'` when `is_superuser=True` so `createsuperuser` always creates an admin account.
2. **`OutstandingToken` & `BlacklistedToken` (`rest_framework_simplejwt.token_blacklist`):**
   - Tracks issued refresh tokens linked to `User` and marks rotated, logged-out, or password-invalidated tokens as blacklisted.
3. **`Festival` (`festivals.Festival`, ordered by `date_start`):**
   - Bilingual metadata: `name_en`, `name_ne`, `slug` (`SlugField`, `unique=True`), `description_en/ne`, `significance_en/ne`.
   - Gregorian dates: `date_start` (`DateField`), `date_end` (`DateField`, nullable for single-day festivals).
   - Structured Bikram Sambat (BS) dates: `bs_year` (2000–2100), `bs_month` (1–12), `bs_day` (1–32), and optional `bs_end_year`, `bs_end_month`, `bs_end_day` validated as an all-or-none group.
   - Media & flags: `image`, `banner`, `is_national_holiday`, `is_featured`, `created_at`, `updated_at`.
4. **`RitualStep` (`festivals.RitualStep`, `unique_together: [festival, order]`):**
   - `festival` (FK → `Festival`, `CASCADE`), `order` (`PositiveIntegerField`), `title_en`, `title_ne`, `description_en`, `description_ne`, `image`.
5. **`PujaItem` (`festivals.PujaItem`, ordered by `-is_essential, name_en`):**
   - `festival` (FK → `Festival`, `CASCADE`), `name_en`, `name_ne`, `quantity` (required non-empty `CharField(50)`), `is_essential` (`BooleanField`).

### Planned Tables / On `full-system` (Sprints 3–4)

The following models exist on branch `full-system` and are planned for integration in Sprints 3–4:

- **`Category` (`marketplace.Category`):** `name_en`, `name_ne`, `slug`, `icon`, `image`, `order`.
- **`Shop` (`marketplace.Shop`):** `owner` (FK → `User`, `limit_choices_to={'role': 'seller'}`), `name`, `description`, `phone`, `city`, `address`, `logo`, `banner`, `is_verified`, `is_active`, `rating`, `total_reviews`, timestamps.
- **`Product` (`marketplace.Product`):** `shop` (FK → `Shop`), `category` (FK → `Category`, `SET_NULL`), `name_en/ne`, `description_en/ne`, `price`, `discount_price`, `unit`, `image`, `stock`, `is_available`, timestamps.
- **`CartItem` (`orders.CartItem`, `unique_together: [user, product]`):** `user` (FK → `User`), `product` (FK → `Product`), `quantity`, `added_at`.
- **`Order` (`orders.Order`):** `customer` (FK → `User`), `shop` (FK → `Shop`), `status` (`placed` | `confirmed` | `packed` | `out_for_delivery` | `delivered` | `cancelled`), delivery snapshot (`delivery_city`, `delivery_address`, `delivery_phone`), totals (`subtotal`, `delivery_fee`, `total`), COD fields (`payment_method='cash_on_delivery'`, `is_paid`), `customer_note`, `placed_at`, `confirmed_at`, `delivered_at`, `updated_at`.
- **`OrderItem` (`orders.OrderItem`):** `order` (FK → `Order`), `product` (FK → `Product`, `SET_NULL`), snapshot fields (`product_name`, `unit_price`, `quantity`, `line_total`).
- **`PujaItem.product` restoration:** Nullable FK (`SET_NULL`) linking a checklist `PujaItem` to a marketplace `Product`.

### Entity Relationship Diagram

```mermaid
erDiagram
    %% Implemented in Sprints 1-2
    USER {
        bigint id PK
        string username UK
        string email UK
        string role "customer | seller | admin"
        string phone_number
        string preferred_language "en | ne"
        string city
    }
    OUTSTANDING_TOKEN {
        bigint id PK
        bigint user_id FK
        string jti UK
        datetime expires_at
    }
    BLACKLISTED_TOKEN {
        bigint id PK
        bigint token_id FK
        datetime blacklisted_at
    }
    FESTIVAL {
        bigint id PK
        string slug UK
        string name_en
        string name_ne
        date date_start
        date date_end "nullable"
        smallint bs_year
        smallint bs_month
        smallint bs_day
        smallint bs_end_year "nullable"
        smallint bs_end_month "nullable"
        smallint bs_end_day "nullable"
        boolean is_national_holiday
        boolean is_featured
    }
    RITUAL_STEP {
        bigint id PK
        bigint festival_id FK
        int order
        string title_en
        string title_ne
    }
    PUJA_ITEM {
        bigint id PK
        bigint festival_id FK
        bigint product_id FK "Sprint 3 (nullable)"
        string name_en
        string name_ne
        string quantity
        boolean is_essential
    }

    %% Implemented Sprint 3: CATEGORY, SHOP, PRODUCT; Planned Sprint 4: CART_ITEM, ORDER, ORDER_ITEM
    CATEGORY {
        bigint id PK
        string slug UK
        string name_en
        string name_ne
        int order
    }
    SHOP {
        bigint id PK
        bigint owner_id FK
        string name
        string city
        boolean is_verified
        boolean is_active
        decimal rating
    }
    PRODUCT {
        bigint id PK
        bigint shop_id FK
        bigint category_id FK
        string name_en
        decimal price
        decimal discount_price "nullable"
        int stock
        boolean is_available
    }
    CART_ITEM {
        bigint id PK
        bigint user_id FK
        bigint product_id FK
        int quantity
    }
    ORDER {
        bigint id PK
        bigint customer_id FK
        bigint shop_id FK
        string status
        string delivery_city
        decimal total
        string payment_method "cash_on_delivery"
        boolean is_paid
    }
    ORDER_ITEM {
        bigint id PK
        bigint order_id FK
        bigint product_id FK "nullable"
        string product_name
        decimal unit_price
        int quantity
        decimal line_total
    }

    USER ||--o{ OUTSTANDING_TOKEN : owns
    OUTSTANDING_TOKEN ||--o| BLACKLISTED_TOKEN : revoked_in
    FESTIVAL ||--o{ RITUAL_STEP : defines
    FESTIVAL ||--o{ PUJA_ITEM : lists

    %% Planned relationships (full-system)
    USER ||--o{ SHOP : "owns (seller)"
    SHOP ||--o{ PRODUCT : sells
    CATEGORY ||--o{ PRODUCT : classifies
    PRODUCT |o--o{ PUJA_ITEM : "fulfills (Sprint 3)"
    USER ||--o{ CART_ITEM : holds
    PRODUCT ||--o{ CART_ITEM : referenced_in
    USER ||--o{ ORDER : places
    SHOP ||--o{ ORDER : receives
    ORDER ||--o{ ORDER_ITEM : contains
    PRODUCT |o--o{ ORDER_ITEM : "snapshotted_as"
```

### Key Schema Design Rationales

- **Single `User.role` column vs. separate profile tables:** Keeping `role` (`customer`, `seller`, `admin`) directly on `User` avoids extra table joins on every authenticated request and simplifies permission checks (`request.user.role`), while shop-specific seller data is normalized cleanly into `Shop`.
- **Structured BS fields (`bs_year`, `bs_month`, `bs_day`, `bs_end_*`) vs. free-text string:** Replaced the early free-text `nepali_date` field so serializers can validate ranges (`2000–2100`, `1–12`, `1–32`), enforce all-or-none end dates, and deterministically generate both English and Devanagari BS labels (`"2083 Ashwin 25"` / `"२०८३ असोज २५"`).
- **Snapshot fields on `Order` & `OrderItem` (Planned Sprint 4):** Storing `product_name`, `unit_price`, `line_total`, and delivery address/phone directly on the order tables ensures historical receipts remain accurate even if a seller updates prices or deletes a product (`on_delete=SET_NULL`).
- **COD fields on `Order` vs. separate `Payment` table (Planned Sprint 4):** Keeping `payment_method` (`'cash_on_delivery'`) and `is_paid` directly on `Order` avoids unnecessary joins during Sprints 3–4 while leaving room for a dedicated `Payment` transaction table in Sprint 5 for eSewa/Khalti verification receipts.

---

## 4. Security, Authentication & Authorization

### JWT Lifecycle (`SIMPLE_JWT` in `backend/config/settings.py`)

- **Access Token Lifetime:** `60 minutes` (`Bearer <access>` header).
- **Refresh Token Lifetime:** `7 days`.
- **Token Rotation & Blacklisting:** `ROTATE_REFRESH_TOKENS = True` and `BLACKLIST_AFTER_ROTATION = True`. Every refresh issues a new refresh token and blacklists the previous one.
- **Explicit Revocation:**
  - `POST /api/auth/logout/` validates and blacklists the submitted refresh token (`token.blacklist()`).
  - `POST /api/auth/change-password/` and `POST /api/auth/password-reset/confirm/` call `blacklist_user_tokens(user)`, blacklisting **every** `OutstandingToken` belonging to that user so stolen or old sessions cannot refresh after a password update.

### Role-Based Access Control (RBAC)

- **Three Roles:** `customer`, `seller`, `admin`.
- **Privilege Escalation Prevention:** `RegisterSerializer` restricts `role` choices exclusively to `['customer', 'seller']`. Submitting `role='admin'` to `POST /api/auth/register/` returns `400 Bad Request`. Admin accounts can only be created via `python manage.py createsuperuser` (enforced in `User.save()`) or promoted by an existing admin via `PATCH /api/auth/users/{id}/`.
- **Self-Lockout Prevention:** `AdminUserSerializer.validate()` blocks an admin from changing their own `role` or `is_active` status.
- **Permission Classes (`apps/authentication/permissions.py`):**
  - Global default: `IsAuthenticated` (deny by default unless a view overrides `permission_classes`).
  - Role guards: `IsCustomer`, `IsSeller`, `IsAdminUser` returning `403 Forbidden` for authenticated users lacking the matching role (verified on `/api/auth/demo/*`, `/api/auth/users/*`, and festival write actions).

### Throttling, Validation & Production Guards

- **DRF Rate Limiting (`DEFAULT_THROTTLE_RATES`):**
  - `anon`: `1000/hour`
  - `user`: `5000/hour`
  - `login` (`ScopedRateThrottle` on `LoginView` `/api/token/`): `5/minute` — blocks brute-force credential stuffing with `429 Too Many Requests`.
- **Password & Email Safeguards:** Django's `AUTH_PASSWORD_VALIDATORS` (`UserAttributeSimilarityValidator`, `MinimumLengthValidator`, `CommonPasswordValidator`, `NumericPasswordValidator`) enforce password strength; `PasswordResetRequestView` always returns `200 OK` regardless of whether an email exists to prevent account enumeration.
- **Production `SECRET_KEY` Guard:** On startup (`settings.py` lines 32–33), if `DEBUG=False` and `SECRET_KEY` is still the insecure default or starts with `'django-insecure-'`, Django raises `ImproperlyConfigured` and refuses to boot.

---

## 5. API Design

### Implemented Endpoints (Sprints 1–2)

All festival read endpoints return **both** `*_en` and `*_ne` strings (plus `date_bs.en` / `date_bs.ne`) so the mobile app toggles languages client-side without extra API calls. Time-sensitive queries (`upcoming`, `today`, `calendar`, and `days_until`) compute the current day using `timezone.localdate()` in **`Asia/Kathmandu` (`UTC+05:45`)** rather than UTC.

#### Authentication & RBAC (`/api/token/`, `/api/auth/`)

| Method | Endpoint | Purpose | Auth / Role | Key Validation & Error Codes |
|---|---|---|---|---|
| `POST` | `/api/token/` | Obtain JWT access + refresh pair | Public (`login` throttle: 5/min) | `401` invalid credentials; `429` rate limit exceeded |
| `POST` | `/api/token/refresh/` | Rotate refresh token & issue new access | Public (valid refresh token) | `401` expired, invalid, or blacklisted refresh token |
| `POST` | `/api/auth/register/` | Register `customer` or `seller` | Public | `400` duplicate case-insensitive email, password mismatch, or `role='admin'` |
| `POST` | `/api/auth/logout/` | Blacklist refresh token | Authenticated | `400` missing, invalid, or already blacklisted token |
| `GET` / `PATCH` | `/api/auth/profile/` | Retrieve or update own profile | Authenticated | `username`, `role`, `id`, `created_at` are read-only |
| `POST` | `/api/auth/change-password/` | Change password & revoke all tokens | Authenticated | `400` wrong `old_password` or weak/mismatched `new_password` |
| `POST` | `/api/auth/password-reset/` | Email 6-digit OTP verification code (10-min expiry) | Public | Always returns `200 OK` (enumeration protection) |
| `POST` | `/api/auth/password-reset/confirm/` | Verify `{ email, otp }` (max 5 attempts), reset password & revoke all tokens | Public | `400` invalid/expired OTP, lockout after 5 attempts, or invalid password |
| `GET` | `/api/auth/permissions/` | Return current user's role & permissions | Authenticated | `401` if unauthenticated |
| `GET` | `/api/auth/users/` | List all users (paginated) | `IsAdminUser` | `401` unauthenticated, `403` non-admin |
| `GET` / `PATCH` | `/api/auth/users/{id}/` | View user or update `role`/`is_active` | `IsAdminUser` | `400` if admin tries to alter own `role`/`is_active`; `403` non-admin |
| `GET` | `/api/auth/demo/{customer,seller,admin}-area/` | RBAC demonstration endpoints | Matching role (`IsCustomer` / `IsSeller` / `IsAdminUser`) | `403` for any mismatched role |

#### Festivals, Rituals & Puja Checklists (`/api/festivals/`, `/api/festival-rituals/`, `/api/festival-items/`)

| Method | Endpoint | Purpose | Auth / Role | Key Validation & Error Codes |
|---|---|---|---|---|
| `GET` | `/api/festivals/` | Paginated festival list (`?is_national_holiday=`, `?is_featured=`, `?search=`) | Public (`AllowAny`) | Ordered by `date_start` |
| `POST` | `/api/festivals/` | Create festival | `IsAdminUser` | `401`/`403` non-admin; `400` `date_end < date_start`, partial `bs_end_*`, or duplicate `slug` |
| `GET` | `/api/festivals/{slug}/` | Festival detail with rituals & puja items | Public (`AllowAny`) | `404` unknown slug |
| `PUT`/`PATCH`/`DELETE` | `/api/festivals/{slug}/` | Update or delete festival | `IsAdminUser` | `401`/`403` non-admin |
| `GET` | `/api/festivals/upcoming/` | Up to 10 festivals where `date_start >= localdate()` | Public (`AllowAny`) | Uses `Asia/Kathmandu` local date |
| `GET` | `/api/festivals/today/` | Festivals active on `localdate()` (inclusive of multi-day range) | Public (`AllowAny`) | Matches `date_start == today` or `date_start <= today <= date_end` |
| `GET` | `/api/festivals/calendar/` | Festivals filtered by `?year=YYYY&month=M` | Public (`AllowAny`) | Defaults to current local year; `400` if `year` not in `1900..2100` or `month` not in `1..12` or non-integer |
| `GET` | `/api/festivals/{slug}/rituals/` | Ordered `RitualStep` list (`order` asc) | Public (`AllowAny`) | `404` unknown festival slug |
| `GET` | `/api/festivals/{slug}/checklist/` | Returns `{"essential": [...], "optional": [...]}` | Public (`AllowAny`) | `404` unknown festival slug |
| `GET` | `/api/festival-rituals/` | List ritual steps (`?festival=slug_or_id`) | Public (`AllowAny`) | Supports numeric ID or slug filter |
| `POST`/`PUT`/`PATCH`/`DELETE` | `/api/festival-rituals/{id}/` | Manage ritual steps | `IsAdminUser` | `400` duplicate `(festival, order)`; `401`/`403` non-admin |
| `GET` | `/api/festival-items/` | List puja items (`?festival=slug_or_id`) | Public (`AllowAny`) | Supports numeric ID or slug filter |
| `POST`/`PUT`/`PATCH`/`DELETE` | `/api/festival-items/{id}/` | Manage puja checklist items | `IsAdminUser` | `400` blank `quantity`; `401`/`403` non-admin |

### Currently Implemented Marketplace Endpoints (Sprint 3)

- **Marketplace (`/api/marketplace/`):** Public category listing (`AllowAny`, admin CUD), verified active shop listing (`?city=`, `?search=`) and shop detail, seller shop creation (`is_verified=False`), `GET /api/marketplace/shops/my-shop/` (`my-shops/`), admin verification (`PATCH /api/marketplace/shops/{id}/verify/`), public product listing/detail (`?city=`, `?category=`, `?shop=`, `?in_stock=`, `?search=`, `?ordering=`), verified-seller product CRUD (`IsVerifiedShopSeller` + `IsShopOwner`), and `GET /api/marketplace/products/my-products/`.

### Currently Implemented Cart, Orders & Admin Reporting Endpoints (Sprints 4–5)

- **Cart & Orders (`/api/orders/`):** Scoped Cart CRUD (`/api/orders/cart/`, `PATCH/DELETE /api/orders/cart/{id}/`, `DELETE /api/orders/cart/clear/`), atomic COD checkout (`POST /api/orders/cart/checkout/`) using `select_for_update()` row locking ordered by `id` to validate stock and split items into per-shop COD orders, customer order history/cancellation (`placed` only with stock restoration), seller order listing (`GET /api/orders/seller-orders/`), strict forward status state-machine transitions, and Admin Summary (`GET /api/orders/admin-summary/`).
- **Admin Shop Moderation & Health (`/api/marketplace/shops/admin-list/`, `/api/health/`):** Pending-first moderation queue with `?is_verified=`, `?is_active=`, `?city=`, `?search=` filters (`IsAdminUser`), plus unthrottled public `GET /api/health/` service probe.

---

## 6. Mobile Frontend Architecture

### Navigation Structure (`mobile/src/navigation/AppNavigator.tsx`)

`AppNavigator` renders conditionally based on `AuthContext` state (`isLoading`, `isAuthenticated`):

```mermaid
flowchart LR
    Boot["App Launch\n(AuthContext.loadUser)"] -->|isLoading| Splash["Loading Splash\n(ActivityIndicator)"]
    Boot -->|!isAuthenticated| AuthStack
    Boot -->|isAuthenticated| AppStack

    subgraph AuthStack["Auth Stack (Logged Out)"]
        Login["LoginScreen"]
        Register["RegisterScreen"]
        Forgot["ForgotPasswordScreen"]
        Login --> Register
        Login --> Forgot
    end

    subgraph AppStack["Authenticated App Stack"]
        subgraph MainTabs["Bottom Tab Navigator"]
            Home["HomeTab\n(HomeScreen)"]
            Cal["CalendarTab\n(CalendarScreen)"]
            MktTab["MarketplaceTab\n(MarketplaceScreen)"]
            OrdTab["OrdersTab\n(OrdersScreen / SellerOrdersScreen)"]
            Prof["ProfileTab\n(ProfileScreen)"]
        end
        Detail["FestivalDetailScreen\n(Stack Push: { slug })"]
        ShopD["ShopDetailScreen\n(Stack Push: { shopId })"]
        ProdD["ProductDetailScreen\n(Stack Push: { productId })"]
        CartS["CartScreen\n(Cart + COD Checkout)"]
        SelOrd["SellerOrdersScreen\n(Seller Portal Stack)"]
        MyShopS["MyShopScreen\n(Seller Only)"]
        MyProdS["MyProductsScreen\n(Seller Only)"]
        AdmDash["AdminDashboardScreen\n(Admin Only)"]
        AdmShops["AdminShopsScreen\n(Admin Only)"]
        AdmUsers["AdminUsersScreen\n(Admin Only)"]
        Home --> Detail
        Cal --> Detail
        Detail --> ProdD
        Detail --> CartS
        MktTab --> ProdD
        MktTab --> ShopD
        MktTab --> CartS
        ShopD --> ProdD
        ProdD --> ShopD
        ProdD --> CartS
        CartS --> OrdTab
        Prof --> MyShopS
        Prof --> MyProdS
        Prof --> SelOrd
        Prof --> AdmDash
        Prof --> AdmShops
        Prof --> AdmUsers
        AdmDash --> AdmShops
    end
```

### State Management & Networking

- **`AuthContext` (`mobile/src/context/AuthContext.tsx`):** Loads JWT tokens from `AsyncStorage` on launch, fetches `/api/auth/profile/` to hydrate `user`, exposes `login`, `register` (auto-logs in after registration), `logout` (blacklists refresh token server-side and clears local tokens), `updateProfile`, `changePassword`, and `refreshProfile`. Registers `onUnauthorizedCallback` with `apiClient` so an unrecoverable session clears `user` and returns cleanly to `LoginScreen`.
- **`LanguageContext` (`mobile/src/context/LanguageContext.tsx`):** Defaults to Nepali (`'ne'`), persists selection in `AsyncStorage` under `'app_language'`, and switches all UI strings (`src/i18n/en.ts`, `src/i18n/ne.ts` — 109 synchronized keys) plus festival bilingual fields immediately on the client.
- **`apiClient` Single-Flight Refresh Lock (`mobile/src/services/apiClient.ts`):** Attaches `Authorization: Bearer <access>` on outgoing requests. On a `401` (excluding auth endpoints to prevent loops), checks whether a concurrent request already updated `access_token`, or shares a single `refreshPromise` across all simultaneous `401` responses. If refresh succeeds, all queued requests retry with the new token; if refresh fails, both tokens are removed and `onUnauthorizedCallback()` logs the user out.
- **Checklist Persistence (`FestivalDetailScreen.tsx`):** Ticked item IDs are saved locally per festival in `AsyncStorage` under `festival_checklist_ticks_<slug>`, keeping ticks preserved across restarts without requiring backend writes for personal preparation progress.
- **Friendly Error Extraction (`src/utils/errorMessages.ts`):** `extractReadableError()` maps network failures and DRF validation payloads into concise user-friendly messages and never exposes raw JSON or HTML error pages.

```mermaid
sequenceDiagram
    participant UI as Mobile Screen
    participant AC as apiClient Interceptor
    participant AS as AsyncStorage
    participant API as Django API
    participant Auth as AuthContext

    UI->>AC: Concurrent GET requests (e.g. today + upcoming)
    AC->>AS: Read access_token
    AC->>API: Requests with expired access_token
    API-->>AC: 401 Unauthorized (x2)
    Note over AC: Shared single-flight refreshPromise lock
    AC->>AS: Read refresh_token
    AC->>API: POST /api/token/refresh/ (only 1 call)
    alt Refresh succeeds
        API-->>AC: 200 { access, refresh }
        AC->>AS: Save rotated tokens
        AC->>API: Retry both original requests with new access_token
        API-->>UI: 200 OK data
    else Refresh fails / token blacklisted
        API-->>AC: 401 Token Invalid
        AC->>AS: Remove access_token & refresh_token
        AC->>Auth: onUnauthorizedCallback() -> setUser(null)
        Auth-->>UI: Redirect to LoginScreen
    end
```

### Design System (Implemented on `ui-redesign` Branch)

- **Tokens (`mobile/src/constants/theme.ts`):** Three-layer token structure (`PALETTE` primitives → semantic `COLORS` grounded in warm sindoor `#C5451A`, marigold `#B45309`, brass `#7A3B1E`, and unbleached cotton `#FFFAF6` → `TYPOGRAPHY` with Devanagari-safe `1.4x–1.5x` line heights, `SPACING`, `BORDER_RADIUS`, `SHADOWS`, `ICON_SIZES`, `TOUCH_TARGET.min = 48`, `MOTION`).
- **Shared UI Library (`mobile/src/components/ui/`):** 11 reusable components (`Button`, `TextInput`, `Card`, `StatusPill`, `SectionHeader`, `ChecklistRow`, `RitualStepCard`, `EmptyState`, `ErrorState`, `SkeletonLoader`, `ScreenHeader`) plus `AppIcon` (`@expo/vector-icons` `MaterialCommunityIcons`) and `useReducedMotion`.
- **Screen Redesign Status:** Auth screens (`LoginScreen`, `RegisterScreen`, `ForgotPasswordScreen`) have been redesigned with the new UI library (`R2` on `ui-redesign`); `HomeScreen`, `CalendarScreen`, `FestivalDetailScreen`, `ProfileScreen`, and the bottom tab bar remain on their Sprint 2 layouts until R3–R4.

---

## 7. Deployment, Testing & Known Limitations

### Local Development Setup

1. **Database:** `docker compose up -d` starts `postgres:16-alpine` (`chaadbaad_db`, port `5432`).
2. **Backend:** Activate `backend/venv`, run `python manage.py migrate`, `python manage.py seed_data` (idempotently seeds 8 Nepali festivals plus 5 Dashain ritual steps and 7 Dashain puja items), `python manage.py createsuperuser`, and `python manage.py runserver 0.0.0.0:8000` (with the host LAN IP in `backend/.env` `ALLOWED_HOSTS`).
3. **Mobile (Expo Go):** Set `EXPO_PUBLIC_API_URL` in `mobile/.env` (`http://localhost:8000` for iOS simulator, `http://10.0.2.2:8000` for Android emulator, or `http://<Mac-LAN-IP>:8000` for a physical phone on the same Wi-Fi), then run `npx expo start -c`.

### Automated Verification Summary

Verified directly on the current branch (`ui-redesign`):

- **Backend Automated Test Suite (`python manage.py test --settings=config.settings_test`):**
  - Uses SQLite in-memory database, `MD5PasswordHasher` for speed, `locmem.EmailBackend`, and raised throttle limits (`10000/day`) for test isolation (plus an explicit throttling test in `AuthenticationTests`).
  - **Result:** **28 / 28 tests passed in 0.355s (`OK`)** — **16** tests in `apps.authentication.tests` (`AuthenticationTests` + `RoleBasedAccessTests`) and **12** tests in `apps.festivals.tests` (`FestivalAPITests`, including `Asia/Kathmandu` timezone boundary regression test).
- **Mobile TypeScript Verification (`npx tsc --noEmit`):**
  - **Result:** **0 errors** across `mobile/src/`.

### Known Limitations & Future Scope

1. **Unverified Patro Dates (Sprint 2 Data):** Festival dates in `seed_data.py` come from public holiday lists for 2083/2084 BS and require verification against the official Nepal Panchanga Nirnayak Samiti calendar; *Buddha Jayanti (2027)* and *Maghe Sankranti (2083)* are omitted until confirmed.
2. **SMTP & Console Email Fallback:** `PasswordResetRequestView` sends a hashed 6-digit OTP via Gmail SMTP (`config.email_backend.SSLEmailBackend`) when `EMAIL_HOST_USER` and `EMAIL_HOST_PASSWORD` are set, falling back to `console.EmailBackend` in local development when credentials are omitted.
3. **Optional `bs_end_*` for Multi-Day Festivals:** Multi-day festivals may define `date_end` without `bs_end_*` (when omitted, `date_ad` formats the AD range while `date_bs` displays the start BS date).
4. **Cross-City Cart Constraint (`full-system`, Sprint 4):** On `full-system`, `CartItem` permits adding products from shops in different cities, but `CartViewSet.checkout()` validates that every item's `shop.city` matches the single `delivery_city` submitted at checkout (returning `400 Bad Request` on mismatch).
5. **Cash on Delivery Only (`full-system`, Sprint 4):** Online wallets (**eSewa / Khalti**) and **Sparrow SMS** notifications are deferred to Sprint 5.
6. **Future Scope (Post-SYP):** Pandit/priest booking services, regional & multi-tradition festival calendars (e.g., Newa, Kirat, Tamang, Maithil observances), and scheduled local/push festival reminders.

---

## 8. Chaad Baad AI Suite (`apps.ai_assistant` & Mobile AI Flows)

The **Chaad Baad AI Suite** augments festival planning, product discovery, and seller catalog management using a hybrid **Groq REST + deterministic PostgreSQL RAG / fuzzy-matching engine** mounted at `/api/ai/` without heavy ML SDK dependencies (`urllib.request` only).

### Backend Capabilities (`backend/apps/ai_assistant/`)
- **Grounded RAG Chat (`POST /api/ai/chat/`, throttled `ai: 20/minute`):** Matches user queries against `Festival`, `RitualStep`, and `PujaItem` records plus active verified in-stock `Product`s (prioritizing requested `city` and filtering by optional `budget`). Sends strict JSON context to `GROQ_TEXT_MODEL`, filters returned `product_ids` against real DB IDs to eliminate hallucinations, and falls back deterministically (`source: "local_fallback"`) in EN or NE when `GROQ_API_KEY` is absent or unavailable.
- **Multimodal Handwritten List Scanner (`POST /api/ai/scan-list/`, throttled `ai`):** Validates base64 payloads (`image/jpeg` or `image/png`, `<= 5 MB`), sends image data URLs to `GROQ_VISION_MODEL`, and fuzzy-matches extracted line items (`raw_text`, `quantity`) against verified in-stock `Product` rows. Returns graceful fallback payloads without raising `500` on provider failure.
- **Seller Catalog Auto-Fill (`POST /api/ai/seller-helper/`, `IsSeller`, throttled `ai`):** Generates bilingual `name_ne`, `description_en`, `description_ne`, and selects a valid `Category` (`suggested_category_id`), falling back locally via fuzzy category scoring.
- **Frequently Bought Together (`GET /api/ai/recommendations/?product_id=`):** Offline co-occurrence & single-shop prioritizer scoring verified in-stock products by same-shop compatibility (supporting single-shop COD checkout), shared festival `PujaItem` co-occurrence, complementary categories, and matching city.
- **Spelling-Tolerant Bilingual Search (`GET /api/ai/search/?q=&city=`):** Normalizes common Nepali/Romanized spelling variants (`diya`↔`diyo`, `lakshmi`↔`laxmi`, `teeka`↔`tika`, `pooja`↔`puja`, `kalas`↔`kalash`) and ranks verified products and festivals using `difflib.SequenceMatcher`.
- **45-Day Seller Demand & Restock Alerts (`GET /api/ai/seller-demand/`, `IsSeller`):** Queries festivals occurring in `[today, today + 45 days]` (`Asia/Kathmandu`), surfaces `high_demand_items`, flags seller catalog matches, and highlights low-stock (`<= 5`) or unavailable seller products.

### Mobile Experiences (`mobile/src/`)
1. **`AiAssistantScreen` (`AiAssistant` stack route):** Two-tab instant switcher (`Ask Saathi` RAG chat & kit builder + `Scan Puja List` via `expo-image-picker` camera/gallery capture), one-tap add-to-cart kit actions navigating straight to `Cart`, and `Groq AI` / `Offline Mode` source badges. Accessible from `HomeScreen` banner and header sparkle buttons on `MarketplaceScreen` and `FestivalDetailScreen` (pre-contextualized with `festivalSlug`).
2. **Frequently Bought Together (`FrequentlyBoughtTogetherStrip`):** Horizontal complementary product strip rendered on both `ProductDetailScreen` and `CartScreen`.
3. **Smart Fuzzy Search Fallback (`MarketplaceScreen`):** Automatically invokes `GET /api/ai/search/` when standard product search returns `0` matches and displays a localized smart-matches banner.
4. **Seller Restock & Auto-Fill (`MyProductsScreen`):** Displays the 45-day **Festival Restock & Demand Alerts** card and embeds an **Auto-Fill with AI** trigger inside the Add/Edit Product form.

---

## 9. Traditional Nepali Life Rituals (`LifeRitual`, `/api/rituals/`, & `seed_rituals`)

Occasion-based ceremonies without a fixed annual Patro date (life-cycle Sanskar milestones, Newar/Buddhist rites, daily worship, house/vehicle blessings, ancestor, planetary, and havan rituals) are modeled independently alongside fixed festivals.

### Database Tables (`apps.festivals`)
1. **`LifeRitual`:** `slug` (unique), `name_en`/`name_ne`, indexed `category` (`sanskar`, `newar_buddhist`, `daily_sagun`, `home_business`, `deity`, `ancestor`, `planetary`, `havan_yagya`), `tradition`, `timing_note_en`/`timing_note_ne`, `description_en`/`ne`, `significance_en`/`ne`, `needs_pandit`, `is_featured`.
2. **`LifeRitualStep`:** FK to `LifeRitual` (`related_name='steps'`), `order`, `title_en`/`ne`, `description_en`/`ne`, `unique_together = ('ritual', 'order')`.
3. **`LifeRitualItem`:** FK to `LifeRitual` (`related_name='items'`), `name_en`/`ne`, `quantity`, `is_essential`, nullable FK to `marketplace.Product` (`SET_NULL`, masked publicly via `PublicLinkedProductMixin` unless available and belonging to an active, verified shop).

### API, Seed & AI RAG Integration
- **REST Endpoints:** Public read + Admin-only CRUD on `/api/rituals/` (supporting `?category=`, `?tradition=`, `?needs_pandit=`, `?search=` with `400` validation on invalid filters), `/api/rituals/{slug}/`, `/api/rituals/{slug}/checklist/` (`{"essential": [...], "optional": [...]}`), `/api/ritual-steps/`, and `/api/ritual-items/`.
- **Idempotent Seeding:** `python manage.py seed_rituals` seeds 14 bilingual ceremonies (*Nwaran*, *Pasni*, *Bratabandha*, *Bel Bibaha / Ihi*, *Janku*, *Daily Puja & Sagun*, *Vivah*, *Griha Pravesh*, *Vehicle Puja*, *Satyanarayan Puja*, *Shraddha*, *Graha Shanti*, *Havan & Yagya*, *Gufa / Bahra*) and auto-links matching items to verified marketplace products.
- **RAG Retrieval:** `apps.ai_assistant.rag.answer_festival_chat()` indexes `LifeRitual` steps, timing notes, and verified products in both Groq and offline fallback paths.
- **Mobile UI (`mobile/src/`):** Accessible via a **Traditional Nepali Rituals** card on `HomeScreen` opening `RitualsScreen` (search + horizontal category filter chips + `Pandit Recommended` tags) and `RitualDetailScreen` (`RitualStepCard` guide + persisted `ChecklistRow` ticks under `ritual_checklist_ticks_<slug>` + one-tap **"Order Ritual Items"** cart flow + **Ask Saathi** header button).
