# Chaad Baad (चाडबाड) — `break-ui` Edge-Case Audit & Test Report

**Scope:** All 7 mobile screens (`LoginScreen`, `RegisterScreen`, `ForgotPasswordScreen`, `HomeScreen`, `CalendarScreen`, `FestivalDetailScreen`, `ProfileScreen`), the Bottom Tab Bar (`AppNavigator`), and shared UI components (`src/components/ui/`).  
**Verification method:** Systematic code, flexbox-constraint, and layout-math audit grounded in `.agents/skills/break-ui/CATALOG.md`, verified with `npx tsc --noEmit` and `npx expo export --platform android`. *(Note: No live Android device/emulator screenshot runner was invoked in this environment; physical device testing items are carried into the R5 manual test checklist.)*

---

## 1. Worst-Case Scenarios Evaluated

1. **Extreme text (EN & Devanagari):**
   - Long compound festival titles (e.g., `महाशिवरात्रि तथा पशुपतिनाथ विशेष मेला उत्सव २०२६`, `Haritalika Teej & Rishi Panchami Observance`)
   - Long 2,000-character descriptions / significance stories
   - Long user names (`Aleksandra Wiśniewska-Kowalczyk`, `लक्ष्मीप्रसाद देवकोटा-पौडेल`), 1-letter names (`J`), emoji-prefixed names (`🦊 Fox`), unbreakable emails (`bartholomew.fitzgerald@northwind-industries-holdings.example.com`)
2. **Missing optional fields:**
   - Missing `user.city`, `user.first_name`/`last_name`, `user.email`
   - Missing `description`, `significance`, `image`, `banner`, `date_end`, `bs_end_*`
   - `today` endpoint returning `[]` (`todayFestival = null`), empty `quantity` or `step.description`
3. **Empty & extreme counts:**
   - `0` upcoming festivals, `0` festivals in selected month, `0` ritual steps, `0` checklist items
   - `100+` festival cards in `HomeScreen` / `CalendarScreen`, `100+` checklist rows in `FestivalDetailScreen`
   - `days_until` values `< 0`, `0`, `1`, and `1284`
4. **Narrow screen & large system font:**
   - `320dp` phone width (`~272dp` content width after `24dp` horizontal screen insets)
   - OS font scale at `2.0x` (Largest Android accessibility font setting)
   - Notched status bars & Android gesture navigation bars
5. **Network & error conditions:**
   - Slow initial load & slow pull-to-refresh
   - Offline device, `400 Bad Request`, `429 Too Many Requests`, `500 Internal Server Error` with HTML or JSON error payloads

---

## 2. Issues Found (`break-ui`) & Fixes Applied

| # | Severity | Screen / Component | Worst-case input / condition | What broke | Exact fix applied |
|---|---|---|---|---|---|
| 1 | **Broken** | `useReducedMotion` + `ChecklistRow` (`FestivalDetailScreen`) | 100+ checklist items on one festival | Every `ChecklistRow` registered its own `AccessibilityInfo` promise and native `'reduceMotionChanged'` event listener, and toggling 1 item re-rendered all 100+ rows via inline `onToggle` arrow callbacks. | Converted [useReducedMotion.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/useReducedMotion.ts) into a shared module-level singleton listener; memoized [ChecklistRow.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/ChecklistRow.tsx) (`React.memo`) and added `FestivalChecklistItem` memo wrapper in [FestivalDetailScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/FestivalDetailScreen.tsx). |
| 2 | **Broken** | `HomeScreen` + `ScreenHeader` | `320dp` width + long greeting (`नमस्ते, Aleksandra Wiśniewska-Kowalczyk`) + `"नेपाली"` pill | Full-word language pill (`~115dp`) left only `~140dp` for greeting/title; `ScreenHeader` lacked `minWidth: 0` on `textColumn` and centered vertically when text wrapped. | Added compact `profile.switchShort` (`ने` / `EN`) in [en.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/i18n/en.ts) & [ne.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/i18n/ne.ts) for [HomeScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/HomeScreen.tsx) (keeping full `switchLanguage` accessibilityLabel); added `minWidth: 0`, `alignItems: 'flex-start'`, and 2-line `ellipsizeMode="tail"` on eyebrow in [ScreenHeader.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/ScreenHeader.tsx). |
| 3 | **Broken** | `AppNavigator` (Bottom Tab Bar) | `2.0x` system font size + `320dp` width + Android gesture bar | React Navigation's `BottomTabBar` injects fixed `height: tabBarHeight` and `bottomContent { flex: 1 }`; giant font scaling would clip tab labels vertically without scaling bar height. | Computed scaled `tabBarHeight` from `PixelRatio.getFontScale()` (clamped `1.0–1.35`) + `insets.bottom` and used `TabBarLabel` (`numberOfLines={1}`, `maxFontSizeMultiplier={1.35}`) in [AppNavigator.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/navigation/AppNavigator.tsx). |
| 4 | **Ugly** | `FestivalListCard` (`HomeScreen`, `CalendarScreen`) | `320dp` width + long Nepali festival name + `"In 1284 days"` `StatusPill` | Unwrapped `topRow` squeezed `name` to `<80dp` beside `StatusPill`; `dayText` (`20dp`) inside fixed `48×48` circle risked vertical clipping at `2.0x` font scale. | Added `flexWrap: 'wrap'` + `minWidth: COMPONENT_SIZES.cardTitleMinWidth` (`120dp`) in [FestivalListCard.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/festivals/FestivalListCard.tsx) so `StatusPill` drops cleanly onto a second line on narrow screens; capped `dayText` at `maxFontSizeMultiplier={1.35}` and added empty-string guards. |
| 5 | **Ugly** | `RegisterScreen` | `320dp` width + `2.0x` font scale + `"बिक्रेता (पसल)"` / `"पहिलो नाम"` | Forced 2-column `roleContainer` and `nameRow` squeezed labels into `~105dp` columns on `320dp` phones. | Added `flexWrap: 'wrap'` + `minWidth` tokens (`roleOptionMinWidth: 120`, `halfInputMinWidth: 130`) in [RegisterScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/RegisterScreen.tsx) so narrow/large-font layouts stack gracefully to 1 column. |
| 6 | **Ugly** | `ForgotPasswordScreen` | `320dp` width + `2.0x` font scale on step indicator | `numberOfLines={1}` truncated `"नयाँ पासवर्ड"` in step indicator, and `28×28` step digits could clip at `2.0x` scale. | Added `flexWrap: 'wrap'` on `stepperRow`, removed `numberOfLines={1}` from `stepLabel`, and capped `maxFontSizeMultiplier={1.3}` on circle numbers in [ForgotPasswordScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/ForgotPasswordScreen.tsx). |
| 7 | **Ugly** | `CalendarScreen` | `2.0x` font scale on `"September"` / `"सेप्टेम्बर"` | `numberOfLines={1}` truncated longer month names at oversized system fonts. | Updated `monthText` to `numberOfLines={2}` with `maxFontSizeMultiplier={1.4}` and added `initialNumToRender`/`maxToRenderPerBatch`/`windowSize` virtualization tuning in [CalendarScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/CalendarScreen.tsx). |
| 8 | **Ugly** | `FestivalDetailScreen` | `320dp` width + `2.0x` font scale on heading & checklist progress | Long `heading` next to `StatusPill` compressed the festival title; `progressText` (`"124 of 150 items ready"`) + `"100%"` lacked wrapping; unguarded division edge case. | Added `flexWrap: 'wrap'` + `minWidth: detailTitleMinWidth` on `festivalName`, `flexWrap: 'wrap'` on `progressLabelRow`, and `[0, 100]` clamping on `progressPercent` in [FestivalDetailScreen.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/screens/FestivalDetailScreen.tsx). |
| 9 | **Fragile** | `StatusPill`, `RitualStepCard`, `AuthChrome` | 3-digit step numbers, `1284` days, `2.0x` font scale | Fixed `28×28` ritual circles, single-line pill text, and `AuthTopBar` buttons lacked `minWidth: 0` / wrapping / font-scale caps. | Added `maxFontSizeMultiplier` caps inside fixed circles/pills, `maxWidth: '100%'` on [StatusPill.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/StatusPill.tsx), `minWidth: 0` on [RitualStepCard.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/RitualStepCard.tsx), and `flexWrap: 'wrap'` on [AuthChrome.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/auth/AuthChrome.tsx). |

---

## 3. What Already Held Up

- **Initials extraction (`ProfileScreen.tsx`):** `getInitials` uses `Array.from(str.trim())[0]` instead of bracket indexing `str[0]`, safely handling surrogate-pair emojis (`🦊`) and Devanagari characters, plus trims whitespace and falls back cleanly when `first_name`/`last_name` are blank.
- **Unbreakable email wrapping (`ProfileScreen.tsx`):** `userEmail` sits in a full-width centered container (`width: '100%'`, `maxWidth: '100%'`) without fixed single-line clipping.
- **Missing optional data (`HomeScreen`, `FestivalDetailScreen`, `ProfileScreen`):** Null `today` festival, empty `city`, empty `description`, empty `significance`, missing `date_end`/`bs_end_*`, empty `stepDesc`, and empty `quantity` all omit their UI blocks cleanly with zero orphaned dashes or blank rows.
- **Zero-item states:** `0` upcoming festivals, `0` month festivals, `0` rituals, and `0` checklist items all render dedicated `EmptyState` cards with vector icons.
- **Offline / API error sanitization (`errorMessages.ts` + `ErrorState`):** Network errors and raw Django JSON/HTML payloads are converted by `extractReadableError()` into concise human messages with a functional `Retry` button (`ErrorState` / `FeedbackBanner`).
- **Virtualization (`HomeScreen`, `CalendarScreen`):** Both festival lists use `FlatList` rather than unvirtualized `.map()` inside `ScrollView`.

---

## 4. Layout Tradeoffs Recorded

- **Font-scale caps on fixed-geometry shapes only:** Body copy, labels, inputs, buttons, and festival descriptions scale unconstrained with system font settings (`allowFontScaling` default `true`). `maxFontSizeMultiplier` (`1.3–1.4`) is applied **only** inside fixed-diameter circles (`48×48` day badge, `28×28` step circles, `68×68` avatar), compact pills (`StatusPill`, checklist chip), and bottom tab bar labels (`AppNavigator`) so characters do not clip inside fixed shapes on `2.0x` font settings.
- **Checklist `ScrollView` vs `Nested FlatList`:** `FestivalDetailScreen` wraps header, significance, rituals, and checklist inside one parent `ScrollView` (avoiding nested `FlatList` scroll conflicts on Android) while keeping `100+` items smooth via `React.memo` row isolation and singleton `useReducedMotion`.
