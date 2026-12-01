# Chaad Baad (चाडबाड) — UI Redesign Summary (R0–R5)

**Branch:** `ui-redesign` (branched from `sprint-2`)  
**Scope:** Visual layer redesign of the Expo React Native + TypeScript mobile app (`mobile/`). Zero backend changes; all API contracts, `AuthContext`, `LanguageContext`, `apiClient` refresh logic, navigation routes, and `AsyncStorage` keys remain unchanged.

---

## 1. Before vs. After Overview (7 Screens + Tab Bar)

| Screen / Element | Before (Sprint 2 Baseline) | After (`ui-redesign`) |
|---|---|---|
| **Bottom Tab Bar** ([AppNavigator.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/navigation/AppNavigator.tsx)) | Emoji tab icons (`🪔`, `📅`, `👤`), fixed `height: 60` (clipped on gesture bars or huge fonts), low-contrast `textMuted` inactive labels, `🪔` splash text. | Vector `MaterialCommunityIcons` (`candle`, `calendar-month-outline`, `account-outline`), `useSafeAreaInsets` + font-scale-aware height, high-contrast `textSecondary` (`6.3:1` AA) inactive tint, explicit `tabBarAccessibilityLabel`, instant tab switches (`animation: 'none'`). |
| **LoginScreen** ([LoginScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/LoginScreen.tsx)) | 54px `🪔` emoji above title, inconsistent inputs, plain error box, no password toggle, no press feedback. | Warm `24dp` vector `candle` emblem inside tinted badge, clean `Card` with `48dp` `TextInput`s (focus ring without layout jitter), `PasswordToggle`, `Button` press/loading states, `5.3:1` AA error banner, `KeyboardAvoidingView` + `keyboardShouldPersistTaps="handled"`. |
| **RegisterScreen** ([RegisterScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/RegisterScreen.tsx)) | Single long crowded card, `👤` / `🏪` / `📍` emojis in role & city buttons, raw `TextInput`s, errors off-screen when scrolled down. | Grouped `Card` sections (Account → Personal → City → Security), segmented vector-icon `customer`/`seller` radio toggles (admin still impossible), clean city chips, responsive wrapping on `320dp` phones, auto-scroll to top on error. |
| **ForgotPasswordScreen** ([ForgotPasswordScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/ForgotPasswordScreen.tsx)) | `🔐` & `🌐` emojis, tab-like step switcher, reused post-send message text (`resetLinkSent`) as Step 1 prompt. | Vector `lock-reset` badge, connected-circle two-step indicator (`Step 1 of 2` / `Step 2 of 2`), dedicated pre-send instruction key (`requestResetInstruction`), clean card per step with password visibility toggles. |
| **HomeScreen** ([HomeScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/HomeScreen.tsx)) | Hardcoded `paddingTop: 60`, duplicated "Quick Access" emoji tile grid, raw `ActivityIndicator`, plain error text, hardcoded `'ने'`/`'EN'`. | Safe-area `ScreenHeader`, bold sindoor `Today's Festival` hero `Card` (with vector `flag` holiday chip and pressed tint), Quick Access removed, `FlatList` of `FestivalListCard`s (AD day circle, BS & AD lines, `StatusPill`), `HomeSkeleton` on load, `ErrorState` + Retry. |
| **CalendarScreen** ([CalendarScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/CalendarScreen.tsx)) | Hardcoded `paddingTop: 60`, `◀` / `▶` text arrows, `🏳️` / `⭐` emoji badges, low-contrast `accent` text, raw `ActivityIndicator`. | Safe-area `ScreenHeader`, `48×48` vector chevron controls wrapping cleanly on narrow screens, instant month/year reload (`FestivalListSkeleton`), `FestivalListCard` with accessible `FestivalMetaChips` (`6.43:1` AA), `EmptyState`, and `ErrorState`. |
| **FestivalDetailScreen** ([FestivalDetailScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/FestivalDetailScreen.tsx)) | `📅`, `🗓️`, `📖`, `🙏`, `🪔`, `✓` emojis; numbered circles without timeline line; text-only checklist progress; raw `ActivityIndicator`. | Strong header `Card`, optional Significance `Card`, vertical connecting timeline via `RitualStepCard` (no line on last step), Essential/Optional `ChecklistRow`s with progress bar + `150ms` tick animation, `FestivalDetailSkeleton`, exact `'festival_checklist_ticks_<slug>'` persistence preserved. |
| **ProfileScreen** ([ProfileScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/ProfileScreen.tsx)) | Hardcoded `paddingTop: 60`, `🌐` / `🔒` / `🚪` / role emojis, `▲`/`▼` glyphs, solid red logout block, no keyboard avoidance on Change Password. | Safe-area `ScreenHeader`, warm tinted initials avatar (`Array.from` Unicode safe), vector role/city badges, obvious active language toggle with check icon, collapsible Change Password `Card` inside `KeyboardAvoidingView`, outlined destructive Logout `Button`. |

---

## 2. Key Design Decisions & Reasoning

1. **Culture-Grounded Palette without Cliché Decorations:** Colors come from Nepali puja materials — sindoor vermilion (`#C5451A`), marigold (`#B45309`), brass (`#7A3B1E`), and unbleached cotton (`#FFFAF6`). Surfaces stay calm and light so Nepali and English text are easy to read without purple gradients or clip-art temples.
2. **Verified WCAG AA Contrast Fixes:** Adjusted `success` (`#15803D`, `5.02:1` on white), `accent`/`warning` (`#B45309`, `5.02:1` on white), `Ended` pill text (`#57534E`, `6.99:1` on `#F5F5F4`), error banner text (`#B91C1C` on `#FEE2E2`, `5.3:1`), featured badge text (`#92400E` on `#FFF3D6`, `6.43:1`), and inactive tab tint (`#57534E`, `6.3:1`).
3. **System Fonts with Devanagari-Safe Line Heights:** Uses Android Roboto and iOS San Francisco with `1.4x–1.5x` line heights (`body: 14/20`, `bodyLarge: 16/24`, `subtitle: 17/24`, `title: 20/28`, `heading: 24/32`) and `400`–`700` weights so Devanagari matras do not clip and no extra font dependency is required.
4. **Vector Icons via `@expo/vector-icons` (`^15.0.2`):** Added only `@expo/vector-icons` (via `npx expo install`, keeping `@react-native-async-storage/async-storage` pinned at `2.2.0`) wrapped behind [AppIcon.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/AppIcon.tsx) (`MaterialCommunityIcons`), eliminating all emoji UI icons.
5. **Removing Home "Quick Access" Grid:** The 3-tab bottom bar already gives one-tap access to Calendar and Profile, so removing Quick Access gives space back to Today's and Upcoming festivals.
6. **`break-ui` Resilience & Performance:** Replaced per-row `AccessibilityInfo` subscriptions with a singleton listener in [useReducedMotion.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/useReducedMotion.ts), memoized checklist rows (`React.memo` + `FestivalChecklistItem`) for 100+ items, added `flexWrap` + `minWidth` thresholds for `320dp` phones, and scaled Tab Bar height dynamically with `PixelRatio.getFontScale()`.

---

## 3. Skills Used & Contributions

| Skill | Contribution to Chaad Baad | What Was Skipped (Web-Only / Out of Scope) |
|---|---|---|
| **`ui-ux-pro-max`** | Three-layer tokens, `48dp` touch targets, `useSafeAreaInsets`, `FlatList` virtualization, WCAG AA contrast audit, `accessibilityLabel`/`Role`/`State`. | Tailwind/CSS classes, hover cursors, responsive CSS breakpoints, GSAP. |
| **`frontend-design`** | Subject-grounded palette, removing generic AI/emoji chrome, spending boldness in one place (`Today's Festival` banner), non-sequential vs timeline distinction. | HTML/CSS selector specificity, web hover animations. |
| **`design-system`** | `PALETTE` → semantic `COLORS` → `COMPONENT_SIZES` hierarchy in [theme.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/constants/theme.ts), component state matrix (`default`, `pressed`, `focused`, `error`, `disabled`, `loading`). | CSS variables, Tailwind config scripts, slide HTML generation. |
| **`ui-styling` / `design` / `brand`** | Composable React Native primitives (`Button`, `Card`, `TextInput`, `StatusPill`, etc.) and consistent voice/tokens. | shadcn/Radix/Tailwind, marketing banners, logo/CIP generators. |
| **`emil-design-eng`** | `100ms` ease-out `scale(0.97)` press feedback, `150ms` tick pulse (`0.85 → 1.1 → 1.0`, never `scale(0)`), zero motion on frequent tab/language/month switches, OS reduced-motion support. | CSS `@starting-style`, `clip-path`, WAAPI, hover media queries. |
| **`break-ui`** | Worst-case audit across all 7 screens + Tab Bar documented in [ui-edge-case-tests.md](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/docs/ui-edge-case-tests.md). | Web URL toggle (`?data=worst`), CSS `overflow-wrap`, RTL `dir="rtl"`. |
| **`design-taste-frontend` / `landing-page-design`** | Art-direction framing ("Vibe Discovery" grounded in a family puja room; build an app families trust). | Web marketing sections, hero pricing/testimonials, Node/Chrome gates. |

---

## 4. Manual Phone Test Checklist (Physical Android / iOS Device)

Run against a local Django server (`python manage.py runserver 0.0.0.0:8000`) and Expo Go (`npx expo start -c`):

| # | Test Area | Steps on Phone | Expected Visual & Functional Result | Result |
|---|---|---|---|---|
| 1 | **Auth — Login & Keyboard** | Open Login in **English**, tap Username then Next → Password, toggle eye icon, submit empty then valid credentials. | Warm `#FFFAF6` screen with `24dp` candle icon (no emoji); keyboard never hides inputs/button; eye toggle reveals password; empty submit shows readable error banner; valid login opens Home. | |
| 2 | **Auth — Register (Nepali)** | Switch language to **नेपाली**, tap Register, inspect Account → Personal → City → Security cards, confirm only Customer & Seller exist, submit invalid then valid form. | Sections render cleanly with vector icons; admin role absent; keyboard keeps bottom button reachable; validation error scrolls banner into view cleanly. | |
| 3 | **Auth — Forgot Password** | Tap Forgot Password, check Step 1 (`1/2`) instruction, submit email, inspect console `uid`/`token`, complete Step 2 (`2/2`). | Connected-circle step indicator updates cleanly; readable success/error banners; returns to Login after confirmation. | |
| 4 | **Home & Today Banner** | Log in, inspect safe-area top header, Today's Festival card (if active), and Upcoming list; toggle `ने` / `EN` pill; pull to refresh. | No overlap with status bar/notch; no Quick Access grid; Today card is prominent sindoor red with crisp white text and pressed darken feedback; language swaps immediately. | |
| 5 | **Calendar & Empty Month** | Open Calendar tab, tap `<` / `>` on year and month (`Oct 2026`, `Nov 2026`, and an empty month like `Jan 2026`). | `48×48` vector chevrons respond crisply; skeleton shows briefly on fetch then swaps instantly; BS & AD dates + Holiday/Featured chips legible; empty month shows clean `EmptyState`. | |
| 6 | **Festival Detail & Tick Persistence** | Open Dashain; inspect header card, Significance, Rituals timeline, and Essential/Optional checklist; tick 3 items, force-kill Expo Go, reopen Dashain. | Numbered timeline connects steps without a trailing line on step 5; progress bar + count (`X of Y`) updates with 150ms tick pulse; ticks persist after app restart. | |
| 7 | **Profile, Language & Password** | Open Profile, verify initials avatar, role & city badges (or omitted city if blank); switch Nepali ↔ English; expand Change Password and update; tap Logout. | Active language chip clearly highlighted with check icon; keyboard never obscures password fields; outlined Logout button triggers confirmation and returns to Login. | |
| 8 | **Tab Bar & Safe Area** | Switch across Home, Calendar, and Profile in both Nepali and English on a phone with gesture navigation bar. | Vector icons & labels never clip behind bottom gesture bar; switching feels instant with zero transition lag. | |
| 9 | **Narrow Width / Largest System Font** | In Android Settings → Display → Font size, set **Largest** (and test a narrow screen/split-screen if available); check Home, Calendar, Register, Profile, Tab Bar. | Role/personal fields, card titles/pills, month names, and tab labels wrap or scale without clipping text or pushing buttons off-screen. | |
| 10 | **Offline & Lighting Readability** | Turn off Django server / Wi-Fi, trigger refresh on Home & Calendar, restart server, tap Retry; inspect in bright outdoor daylight and dim room. | Friendly network error (`ErrorState`) with working Retry button (no raw JSON); warm cream/charcoal text remains legible without glare or eye strain. | |
