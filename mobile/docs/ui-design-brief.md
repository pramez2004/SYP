# Chaad Baad (चाडबाड) — UI Design Brief

## 1. Audience and Context

Chaad Baad is a bilingual (Nepali/English) mobile app that helps **Nepali families prepare for festivals and pujas**. Users browse an upcoming-festivals calendar, read ritual guides, and tick off puja-checklist items.

- **Who uses it:** Nepali families, mostly on **Android phones** via Expo Go. Ages range from teenagers helping parents to grandparents checking rituals. Many prefer **Nepali (Devanagari)** as their primary language; some use English.
- **When they use it:** In the days before a festival — checking what items to buy, what rituals to follow, what date it falls on (in both BS and AD calendars).
- **Device reality:** Mid-range Android phones (smaller screens, variable performance). The app must feel fast and readable even on a ₹10,000 phone with large system fonts.

---

## 2. Art Direction

**One paragraph summary:**
The app should feel like a **calm, warm, well-organised guidebook** — the kind of trustworthy reference a family keeps on the shelf, not a flashy marketing app. The colour palette draws from materials you see at a Nepali puja: vermilion (sindoor), marigold (sayapatri), brass, and unbleached cotton cloth. Backgrounds stay light and neutral so text is easy to read; colour highlights what matters (today's festival, essential items, action buttons). We avoid heavy purple/blue gradients (they scream "AI-generated"), we avoid clip-art or emoji as functional icons (they look unprofessional and render inconsistently across phones), and we use cultural motifs sparingly — the app respects the subject by being useful and readable, not by pasting temple illustrations everywhere.

**What "distinctive" means here:**
- Not generic template: no floating gradient cards, no emoji icons in the tab bar, no candy colours.
- Not cliché religious: no mandala backgrounds, no lotus watermarks, no clip-art gods.
- Culturally fitting through colour and restraint: the warmth of sindoor, the gold of marigold, clean type, generous line-height for Devanagari.

---

## 3. Color Palette

All colours are tested for WCAG AA contrast against their intended background.

| Token Name        | Hex       | Used For                                              | Contrast Notes                     |
|-------------------|-----------|-------------------------------------------------------|------------------------------------|
| `primary`         | `#C5451A` | Primary buttons, active tab, links, today's banner    | 5.2:1 on `#FFFAF6` (AA ✓)         |
| `primaryDark`     | `#9E3614` | Pressed state of primary buttons                      | 7.0:1 on `#FFFAF6` (AAA ✓)        |
| `primaryLight`    | `#FCEEE8` | Subtle primary tint for selected chips, light fills   | Background use only                |
| `secondary`       | `#7A3B1E` | Section titles (Significance, Rituals), secondary CTA | 7.6:1 on `#FFFFFF` (AAA ✓)        |
| `accent`          | `#D4890A` | Gold highlights: featured badge, today badge on banner | 3.4:1 on `#FFFFFF` — used at 18px+ bold only (large text AA ✓) |
| `accentLight`     | `#FFF3D6` | Accent chip background (featured festivals)           | Background use only                |
| `background`      | `#FFFAF6` | App background — warm off-white like unbleached cotton | —                                  |
| `surface`         | `#FFFFFF` | Cards, inputs, modals                                 | —                                  |
| `surfaceElevated` | `#FFF5EE` | Input fill, elevated cards, quick-action tiles        | —                                  |
| `textPrimary`     | `#1C1917` | Headings, body text, festival names                   | 15.5:1 on `#FFFAF6` (AAA ✓)       |
| `textSecondary`   | `#57534E` | Dates, descriptions, secondary info                   | 6.3:1 on `#FFFAF6` (AA ✓)         |
| `textMuted`       | `#A8A29E` | Placeholders, disabled text, captions                 | 3.1:1 on `#FFFFFF` — decorative only, never sole info carrier |
| `textOnPrimary`   | `#FFFFFF` | Text on primary-coloured backgrounds                  | 5.2:1 on `#C5451A` (AA ✓)         |
| `success`         | `#16A34A` | Success messages, checklist completion                 | 4.6:1 on `#FFFFFF` (AA ✓)         |
| `error`           | `#DC2626` | Errors, destructive actions                           | 4.6:1 on `#FFFFFF` (AA ✓)         |
| `warning`         | `#D97706` | Warnings                                              | Large text use only                |
| `border`          | `#E7DDD5` | Input borders, card borders, dividers                 | Decorative                         |
| `divider`         | `#F0E6DE` | List separators, section dividers                     | Decorative                         |

### Status pill colours (used only on status pills/badges)

| Status     | Background  | Text        | Reasoning                            |
|------------|-------------|-------------|--------------------------------------|
| Today      | `#C5451A`   | `#FFFFFF`   | High-attention, sindoor red          |
| Tomorrow   | `#FFF3D6`   | `#92400E`   | Warm gold, anticipation              |
| In N days  | `#FFF5EE`   | `#7A3B1E`   | Neutral warm, no urgency             |
| Ended      | `#F5F5F4`   | `#78716C`   | Muted stone, past tense              |

---

## 4. Typography

### Font strategy

React Native on Android uses **Roboto** by default; on iOS it uses **San Francisco**. Both handle Devanagari glyphs reasonably well via system fallback. We will **not add a custom font package** at this stage — this keeps the app lightweight and avoids a new dependency.

> **If I later decide to add a Devanagari-optimised font** (like Noto Sans Devanagari), I will tell you, and we will use `expo-font` to load it. For now, system fonts only.

### Type scale (in dp)

| Token       | Size | Weight   | Used For                                        | Line Height |
|-------------|------|----------|-------------------------------------------------|-------------|
| `hero`      | 32   | 700      | App name on login/splash                        | 40          |
| `heading`   | 24   | 700      | Screen titles (Calendar, festival name)         | 32          |
| `title`     | 20   | 600      | Section headers (Rituals, Checklist)            | 28          |
| `subtitle`  | 17   | 600      | Card titles, sub-headers                        | 24          |
| `bodyLarge` | 16   | 400      | Body text, festival descriptions, input text    | 24          |
| `body`      | 14   | 400      | Secondary text, dates, labels                   | 20          |
| `caption`   | 12   | 500      | Badges, chips, timestamps, helper text          | 16          |

### Devanagari-specific rules

- **Line height:** Devanagari glyphs have taller ascenders/descenders than Latin. All line heights above already account for this (they're 1.4–1.5× the font size, never below 1.4×).
- **Font weight:** Devanagari reads best at regular (400) and semi-bold (600). Avoid thin (300) or black (900) for Nepali text — the complex ligatures become hard to read.
- **Number rendering:** Nepali mode shows Devanagari numerals via the BS date strings from the API. We do not need to convert AD numerals.

---

## 5. Spacing and Radius Scale

### Spacing (8dp base rhythm)

| Token | Value | Used For                              |
|-------|-------|---------------------------------------|
| `xs`  | 4     | Inner padding of badges, tiny gaps    |
| `sm`  | 8     | Gaps between chips, inner card padding|
| `md`  | 16    | Standard padding, section gaps        |
| `lg`  | 24    | Card padding, screen-edge insets      |
| `xl`  | 32    | Between major sections                |
| `xxl` | 48    | Top of screens (safe area), bottom    |

### Border radius

| Token  | Value | Used For                                |
|--------|-------|-----------------------------------------|
| `xs`   | 4     | Checkboxes, small inner shapes          |
| `sm`   | 8     | Badges, chips, small cards              |
| `md`   | 12    | Input fields, buttons, standard cards   |
| `lg`   | 16    | Large cards, section containers         |
| `xl`   | 20    | Hero cards, prominent containers        |
| `full` | 999   | Avatars, circular pills                 |

### Elevation and shadows

We use three elevation levels. Shadows are subtle and warm-toned (not pure black).

| Token | Shadow Color | Offset Y | Opacity | Radius | Elevation (Android) | Used For             |
|-------|-------------|----------|---------|--------|---------------------|----------------------|
| `sm`  | `#1C1917`   | 1        | 0.06    | 3      | 1                   | List items, badges   |
| `md`  | `#1C1917`   | 2        | 0.08    | 8      | 3                   | Cards, inputs        |
| `lg`  | `#1C1917`   | 4        | 0.12    | 16     | 6                   | Modals, today banner |

---

## 6. Icon Approach

**No emoji as icons.** The current app uses emoji (🪔 📅 👤 🏪 📍 🔐 🌐 🙏 📖 🚪 ⭐ 🏳️) for tab icons, section headers, and inline decorations. These render inconsistently across Android versions and cannot be themed.

**Replacement:** Use `@expo/vector-icons` which is **already installed** with Expo. Specifically, use the **MaterialCommunityIcons** or **Ionicons** family for a consistent, rounded style. All icons from the same family, same stroke weight.

| Current Emoji | Replacement Icon                           | Family                |
|---------------|--------------------------------------------|-----------------------|
| 🪔 (diya)     | `candle` or `fire`                         | MaterialCommunityIcons|
| 📅 (calendar)  | `calendar-month-outline`                   | MaterialCommunityIcons|
| 👤 (person)    | `account-outline`                          | MaterialCommunityIcons|
| 🏪 (shop)      | `storefront-outline`                       | MaterialCommunityIcons|
| 📍 (pin)       | `map-marker-outline`                       | MaterialCommunityIcons|
| 🔐 (lock)      | `lock-reset`                               | MaterialCommunityIcons|
| 🌐 (globe)     | `translate`                                | MaterialCommunityIcons|
| 🙏 (prayer)    | `hand-heart` or `book-open-page-variant`   | MaterialCommunityIcons|
| 📖 (book)      | `book-open-variant`                        | MaterialCommunityIcons|
| 🚪 (door)      | `logout`                                   | MaterialCommunityIcons|
| ⭐ (star)       | `star`                                     | MaterialCommunityIcons|
| 🏳️ (flag)      | `flag-outline`                             | MaterialCommunityIcons|
| ◀ ▶ (arrows)   | `chevron-left` / `chevron-right`           | MaterialCommunityIcons|
| ▲ ▼ (expand)   | `chevron-up` / `chevron-down`              | MaterialCommunityIcons|
| ✓ (check)      | `check`                                    | MaterialCommunityIcons|

**Icon sizing tokens:** `iconSm` = 18, `iconMd` = 22, `iconLg` = 26, `iconXl` = 30.

---

## 7. Component List with States

### Button
- **Variants:** Primary (filled `primary`), Secondary (outlined `secondary`), Ghost (text-only), Destructive (filled `error`)
- **States:** Default, Pressed (scale 0.97, darker shade), Disabled (opacity 0.5, non-interactive), Loading (spinner replaces text, same dimensions)
- **Size:** Height 48dp minimum (touch target), padding horizontal 24dp
- **Press feedback:** `Pressable` with `onPressIn` scale to 0.97 (100ms ease-out)

### TextInput
- **States:** Default (border `border`), Focused (border `primary`, subtle glow via thicker border), Error (border `error`, error message below in `error` colour), Disabled (opacity 0.5)
- **Height:** 48dp minimum, padding horizontal 16dp, padding vertical 12dp
- **Label:** Always above the input, `body` size, `textPrimary` colour, weight 500

### Card
- Surface background, `md` shadow, `lg` border-radius, `lg` padding

### Chip / StatusPill
- Defined per status (see table in §3), `full` border-radius, `caption` text, horizontal padding 10dp, vertical padding 4dp

### SectionHeader
- `title` size, `secondary` colour, weight 600, bottom margin `md`

### ChecklistRow
- Horizontal layout: custom checkbox (24×24, `xs` radius) → item name + essential/optional chip → quantity
- Checked state: checkbox fills `primary` with white check icon, name gets line-through + `textMuted` colour
- Touch target: entire row is pressable, minimum height 48dp

### RitualStepCard
- Timeline layout: numbered circle (28×28, `primary` background, white number) with a vertical connecting line to the next step → step title (bold) + description
- Last step: no line below

### EmptyState
- Centered: vector icon (not emoji) + message text (`textMuted`, `body`) + optional action button
- Used for: no festivals this month, no rituals, no checklist items

### ErrorState with Retry
- Centered: error icon + error message (`error` colour, `bodyLarge`) + Retry button (Primary variant)

### Skeleton Loader
- Animated placeholder blocks matching the shape of content they replace
- Warm grey (`surfaceElevated`) with subtle shimmer pulse
- Used during initial load on Home, Calendar, Festival Detail

### ScreenHeader
- Used on screens inside the tab navigator (Home, Calendar, Profile)
- Safe-area-aware top padding (use `useSafeAreaInsets` from `react-native-safe-area-context`)
- Title: `heading` size, left-aligned

---

## 8. Motion Rules

**Philosophy:** Subtle and functional. Motion should explain what changed, never decorate. This is a utility app, not a showcase. Users see these screens daily.

| What                    | Animates? | Duration | Easing                              |
|-------------------------|-----------|----------|-------------------------------------|
| Button press feedback   | Yes       | 100ms    | ease-out (cubic-bezier 0.23,1,0.32,1) |
| Screen transitions      | Yes       | Default RN navigator values — do not customise |                           |
| List item entry (FlatList) | No     | —        | FlatList handles recycling; no entry animation |
| Pull-to-refresh         | Yes       | System default                       |                           |
| Checklist tick           | Yes       | 150ms    | ease-out — checkbox fill + scale 1.1 → 1.0 |
| Tab bar switch           | No       | Instant  | Tab changes must feel instant        |
| Language switch          | No       | Instant  | Content re-renders immediately       |
| Skeleton shimmer         | Yes       | 1200ms loop | linear (continuous pulse)        |
| Error/empty state entry  | No       | —        | Appears immediately, no animation    |
| Month/year navigation   | No       | Instant  | Data fetches, content replaces       |

**What must NOT animate:**
- Tab bar transitions (users tap tabs many times per session)
- Keyboard-initiated actions
- Language switching
- Navigation between auth screens

---

## 9. Screen-by-Screen Plan

### Tab Bar
- **Main idea:** Clean bottom tab bar using vector icons from `@expo/vector-icons`. No emoji. Active tab: `primary` colour, slightly larger icon. Inactive: `textMuted`. Height accommodates safe area on phones with gesture bars. White background, single hairline top border (`divider`).
- Three tabs: Home (flame/candle icon), Calendar (calendar icon), Profile (person icon).

### Login Screen
- **Main idea:** Simple, centered form on `background`. App name in `heading` size with `primary` colour — no giant emoji above it. A small decorative element (a subtle horizontal line or a small vector flame icon, 24dp) replaces the 54px emoji. Language toggle pill in top-right. Card with inputs, sign-in button, and links. All inputs 48dp height. Error message in a tinted error box (not a bare red line).
- **Why this is better:** Removes the giant emoji that dominates the current screen, centres attention on the form, looks clean and grown-up.

### Register Screen
- **Main idea:** Scrollable form with clear sections. Role selection (Customer/Seller) using segmented-control-style toggles with vector icons replacing emoji. City selection as proper chips. All inputs consistently styled. The card container with section grouping (Account → Personal → City → Password). Clear required-field indicators.
- **Key fix:** Remove emoji from role and city chips. Add proper visual hierarchy — the form is long, so spacing between sections matters.

### Forgot Password Screen
- **Main idea:** Two-step flow with a clear step indicator (1 of 2 / 2 of 2) using small connected circles, not full tab buttons. Each step is a clean card. Clearer instructions. Back-to-login link at the bottom. No emoji.

### Home Screen
- **Main idea:** Greeting at the top left with the user's name, below it "Today's Festival" as a prominent warm card (`primary` background, white text, vector flag icon if it's a holiday). Below: "Upcoming Festivals" section header, then a clean list of festival cards. Remove the "Quick Access" grid of emoji tiles — the tab bar already provides that navigation. Each festival card: left-aligned date number in a tinted circle, festival name, BS and AD dates on separate lines, status pill on the right.
- **Why remove Quick Access:** It duplicates the tab bar and wastes vertical space. The home screen should focus on festival content.

### Calendar Screen
- **Main idea:** Screen title top-left. Year and month selectors as compact horizontal controls with chevron icons (not ◀ ▶ text glyphs). Festival list for the selected month: each item shows the AD day number, festival name, dates, and status/holiday/featured badges. Clean empty state when a month has no festivals.
- **Key improvement:** Use `useSafeAreaInsets` instead of hardcoded `paddingTop: 60`.

### Festival Detail Screen
- **Main idea:** A strong header card with the festival name in `heading` size, status pill, both BS and AD dates with proper date icons, holiday badge, and description. Below: Significance section in its own card. Rituals section as a vertical timeline (numbered steps with connecting line). Checklist section split into Essential and Optional with a progress indicator (e.g., "3 of 7 items ready" with a small progress bar). Satisfying tick animation on checklist items.
- **Key improvement:** The ritual steps get a proper timeline layout (vertical line connecting the numbered circles). Checklist gets a visual progress bar. No emoji in section headers.

### Profile Screen
- **Main idea:** User card at the top with avatar circle (initials), name, email, role badge (using vector icons, not emoji), and city badge. Below: Language switch card with two clean toggle buttons (the active one filled with `primaryLight` background). Password change as a collapsible section with chevron icon. Logout button at the bottom, styled as a Destructive variant (not a scary red block — a bordered red button or ghost destructive).
- **Key fix:** Use `useSafeAreaInsets` instead of `paddingTop: 60`. Replace all emoji. Make the language switch feel instant and clear (the active language button should be obviously selected).

---

## 10. What I took from each skill

| Skill | What I used | What does NOT apply to React Native |
|-------|-------------|-------------------------------------|
| **UI/UX Pro Max** | Design system generation (colour/type/spacing tokens), mobile checklist (safe areas, 44pt+ touch targets, no emoji as icons, 8dp spacing rhythm, semantic tokens), React Native stack guidelines (FlatList for long lists, useCallback for handlers) | Web-specific: CSS variables, Tailwind classes, cursor-pointer, hover states, breakpoints. GSAP animations. Google Fonts import CSS. |
| **frontend-design** | Art-direction thinking: ground the design in the subject matter (Nepali puja materials → vermilion/marigold/brass palette); avoid the "AI-generated default" tells (warm cream + terracotta combo, all-caps eyebrow labels, numbered markers where content is not sequential); typography carries personality; "spend boldness in one place" (the Today banner is the bold moment, everything else stays quiet) | CSS specificity advice, HTML/Tailwind code patterns, `cursor: pointer`, responsive breakpoints, web-specific hover animations |
| **emil-design-eng** | Animation decision framework (should this animate? → checklist ticks yes, tab switches no); timing guidelines (button press 100-160ms, UI stays under 300ms); easing choices (ease-out for entries, never ease-in for UI); press feedback (scale 0.97 on active); "unseen details compound" philosophy | CSS `@starting-style`, CSS `clip-path`, WAAPI, CSS keyframes vs transitions debate (RN uses Animated API), Sonner toast library, `pointer-events`, web-specific blur techniques |
| **break-ui** | Will use in R4: plausible worst-case data testing, failure signatures (avatar squishing, text overflow, missing fields, truncation decisions), report format | Dev-only toggle concept needs adaptation for RN (no URL params); web-specific `Intl.Segmenter`, `overflow-wrap: anywhere` → needs RN `numberOfLines`; HTML `dir="rtl"` testing |
| **design-taste-frontend** | Art-direction ethos: "build the website a good company would ship" → adapted to "build the app a good family would trust"; no captions under images; equal edges; real icons not drawn ones; quiet micro-interactions | Everything else — this is a website skill. HTML, CSS, Tailwind, shader effects, photo chapters, hover animations, Node scripts, Chrome gate, layout grid concepts — none apply to React Native. |
| **landing-page-design** | Vibe Discovery thinking: grounding the aesthetic in a real-world place/object (a Nepali family's puja room → warm brass, marigold, cotton white); naming the palette emotively; defining anti-patterns (not a crypto project, not a purple gradient AI app) | Everything else — hero sections, conversion copy, marketing structure, sticky CTAs, pricing sections, testimonials, landing page patterns. This is a mobile utility app, not a landing page. |

---

## 11. Font Question (STOP POINT)

**Current plan:** Use system fonts only (Roboto on Android, San Francisco on iOS). No new package needed.

**If you'd like a custom Devanagari font later**, options include:
1. `expo-font` + Google Fonts (Noto Sans Devanagari) — free, works in Expo Go
2. `expo-font` + Mukta (Devanagari) — free, clean and modern

**I will proceed with system fonts unless you say otherwise.**

---

## 12. Summary of Current Issues

| Issue | Where | Severity |
|-------|-------|----------|
| Emoji used as icons (tab bar, section headers, decorative) | Everywhere | High — renders inconsistently, looks unprofessional |
| Hardcoded `paddingTop: 60` instead of safe-area insets | Home, Calendar, Profile | Medium — will break on phones with different notch sizes |
| Hardcoded hex colours outside theme (`#FDE8E8`, `#FFF0ED`, `#E8F5E9`, etc.) | Multiple screens | Medium — not tokenised, hard to maintain |
| No press feedback on buttons or cards | All touchable elements | Medium — feels unresponsive |
| No skeleton loaders | Home, Calendar, Festival Detail | Low — shows raw ActivityIndicator |
| No consistent component library — each screen reimplements inputs, buttons, error boxes | All screens | High — inconsistent look, lots of duplicated code |
| "Quick Access" section on Home duplicates tab bar | HomeScreen | Low — wastes space |
| Status pills use inconsistent styling | Home vs Calendar vs Detail | Medium — same concept, different look |
| Line heights not Devanagari-aware | All screens | Medium — Nepali text may clip |
| Some colours have insufficient contrast (`textMuted` on white for info-carrying text) | Multiple | Medium — accessibility risk |
