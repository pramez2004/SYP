# Chaad Baad (चाडबाड) - Backend API (Authentication & Festivals)

Second Year Project (SYP), Sprint 2. This branch contains the **authentication and authorization** module (Sprint 1) and the **festival calendar, ritual guide, and puja checklist** module (Sprint 2):

- User registration, login/logout, password management, and role-based access (`customer`, `seller`, `admin`)
- Nepali festival calendar with structured BS/AD dates, ritual steps, puja checklists, and admin CRUD

Marketplace, orders, and the mobile app are built in later sprints/phases and are still on the `full-system` branch.

## Tech stack
Django 5, Django REST Framework, SimpleJWT (JSON Web Tokens), PostgreSQL,
drf-spectacular (Swagger docs), Docker Compose (database).

## Structure
```
backend/
  config/                  settings, urls, test settings
  apps/authentication/     User model, serializers, views, permissions, tests
  apps/festivals/          Festival, RitualStep, PujaItem models, views, seed_data, tests
docker-compose.yml         PostgreSQL for development
```

## Run the app

### 1. Backend
```bash
docker compose up -d                      # PostgreSQL
cd backend
source venv/bin/activate
python manage.py migrate
python manage.py seed_data                # idempotent: seeds 8 Nepali festivals + Dashain rituals/items
python manage.py createsuperuser          # creates an ADMIN (role is set automatically)
python manage.py runserver 0.0.0.0:8000   # listen on LAN so a phone on WiFi can connect
```
If testing from a physical phone on WiFi, add your Mac's LAN IP (or `*`) to `ALLOWED_HOSTS` in `backend/.env` (for example `ALLOWED_HOSTS=localhost,127.0.0.1,192.168.1.100`).

### 2. Mobile (Expo)
```bash
cd mobile
npm install
cp .env.example .env                      # set EXPO_PUBLIC_API_URL (localhost, 10.0.2.2, or Mac LAN IP)
npx expo start                            # open with Expo Go on phone, iOS simulator, or Android emulator
```

API docs (Swagger): http://localhost:8000/api/docs/

Run the tests (uses in-memory SQLite, no PostgreSQL needed):
```bash
python manage.py test --settings=config.settings_test
```

## How it works
- **Registration:** anyone can register as `customer` or `seller`. The `admin`
  role can never be chosen at registration; admins come from `createsuperuser`
  or from another admin.
- **Login:** `POST /api/token/` returns a short-lived access token (60 min) and a
  refresh token (7 days). Send `Authorization: Bearer <access>` on requests.
  Login is rate limited.
- **Logout:** the refresh token is blacklisted on the server and cannot be reused.
- **Passwords:** hashed by Django (PBKDF2) and checked by Django's validators.
  Change password needs the old password. Reset uses a one-time token
  (Django `default_token_generator`); in development the email is printed to the
  console.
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
| POST | `/api/auth/password-reset/` | Request reset email (always returns 200) | Public |
| POST | `/api/auth/password-reset/confirm/` | Set new password with uid + token | Public |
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
