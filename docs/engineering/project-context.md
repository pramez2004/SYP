# Project context

Chaad Baad (चाडबाड) is a bilingual Nepali cultural and religious lifestyle platform. It began as an individual Second Year Project under the Entrepreneurship pathway at Itahari International College and aims to grow into a commercial product. The submitted proposal defines the original MVP. The Product Owner may approve later expansion.

## Code map

| Area | Where to start |
| --- | --- |
| Django 5.2 / DRF API and configuration | [API mounts](../../backend/config/urls.py) · [Requirements](../../backend/requirements.txt) · [PostgreSQL settings](../../backend/config/settings.py) · [SQLite test settings](../../backend/config/settings_test.py) |
| Account, role, and OTP flows | `backend/apps/authentication/`. Roles are Customer, Seller, Delivery Partner, Pandit, and Admin. |
| BS/AD calendar, festivals, and life rituals | `backend/apps/festivals/` and the [mobile BS calendar](../../mobile/src/utils/bsCalendar.ts). The festivals app also persists tracked celebrations. |
| Marketplace, inventory, cart, payments, and delivery | `backend/apps/marketplace/` and `backend/apps/orders/`. Includes COD, eSewa, Khalti, dispatch, handoff PIN, and GPS tracking. |
| Pandit mediation | `backend/apps/pandits/` contains discovery, consultation, booking, reviews, and commission calculations. |
| Saathi AI and celebration packages | `backend/apps/ai_assistant/` integrates Groq chat and Vision with database retrieval, fallback behavior, and deterministic quantity scaling. |
| Expo/React Native/TypeScript | [App entry](../../mobile/App.tsx) · [Navigation](../../mobile/src/navigation/AppNavigator.tsx) · [API client](../../mobile/src/services/apiClient.ts) · [Theme tokens](../../mobile/src/constants/theme.ts). The app includes universal search, EN/NE localization, five themes, and role-aware administration. |

## Dated reference baseline

See the [sanitized December 9, 2026 codebase audit summary](../audits/2026-12-09-codebase-audit-summary.md) for findings and verification reported at `ef52117dc9adce3a20b8e9c2edf1a1e4908038de`. The summary attributes the historical results to the supplied audit report and records their limits. Reinspect the relevant code and obtain current evidence for any release claim.

Use the [README](../../README.md) and [system design](../system-design.md) for project history and setup context. Date and attribute sprint-era claims. Record new decisions in [ADRs](../decisions/README.md) and verified results in [audits](../audits/README.md) or the task record.
