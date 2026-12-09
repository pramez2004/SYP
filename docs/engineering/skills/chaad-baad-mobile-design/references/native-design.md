# Native design

Paths in this reference start at the repository root.

## Architecture and reusable UI

| Concern | Start here |
| --- | --- |
| Installed stack | `mobile/package.json` and `mobile/package-lock.json`. At the skill baseline, Expo 58.1.0, React Native 0.88.1, React 19.3.0, TypeScript 6.0.3, and React Navigation 7 are in use. The lock resolves `native` 7.5.1 and both `native-stack` and `bottom-tabs` 7.21.0. Recheck versions when selecting an API. Keep AsyncStorage exactly 2.2.0. |
| App shell | `mobile/App.tsx` provides safe areas, auth, theme, language, and themed navigation. `mobile/src/navigation/AppNavigator.tsx` defines typed native stacks, four bottom tabs, and role-aware Orders. `mobile/src/components/profile/ProfileDrawer.tsx` owns the profile overlay. |
| Theme and controls | `mobile/src/constants/theme.ts` and `mobile/src/context/ThemeContext.tsx` supply `crimson`, `paper`, `dark`, `ocean`, and `tulsi`. Use active colors from `useTheme()`, with `TYPOGRAPHY`, `SPACING`, `TOUCH_TARGET`, and other existing tokens. Check `mobile/src/components/ui/index.ts` before adding controls. Use `AppIcon` and the existing native vector icon names. |
| Localization | `mobile/src/context/LanguageContext.tsx`, `mobile/src/i18n/en.ts`, `mobile/src/i18n/ne.ts`, `mobile/src/utils/bsCalendar.ts`, and `mobile/src/utils/marketplaceUtils.ts`. |
| Motion | `mobile/src/components/ui/useReducedMotion.ts`, `mobile/src/components/ui/Button.tsx`, and `MOTION` in the theme file. |

Build on React Native styles, components, and the app's current navigation patterns. Use a shared component where its semantics and behavior fit. Keep one set of tokens and use the active palette instead of static screen colors. CSS variables, HTML, and Tailwind are web implementations outside this native stack. Expo Router, Reanimated, and Gesture Handler are absent at the baseline. Dependency changes need separate approval.

## Layout and behavior

- Preserve existing route parameters, auth/role entry points, saved state on return where supported, and the platform back path. Account for navigator-owned insets before adding screen padding. Check the notch, gesture area, Android system bars, and any bottom action above the keyboard.
- Match the screen's keyboard pattern. Use native keyboard avoidance with screen or header offsets where needed. Verify that a focused field, its error text, and the submit action remain reachable with the keyboard shown. Test Android back dismissal and iOS return from an overlay.
- Let content reflow at narrow widths and large text. Group related labels and controls, and let secondary rows wrap into a second line. Use native scroll views for bounded content and a virtualized list such as the existing `FlatList` pattern for growing collections. Preserve scroll position on refresh where the flow supports it.
- Plan initial loading, refreshing with existing data, normal and filtered-empty results, disabled actions with reasons, and recoverable errors. Use existing `SkeletonLoader`, `EmptyState`, `ErrorState`, and `StatusPill` where they fit. For offline or interrupted work, show data freshness, preserve valid input where supported, and make retry or verification explicit.
- Verify affected flows on iOS and Android with the target app runtime and a physical device when permissions, wallet return, GPS, system settings, or performance matter. Preserve the current physical-device demo paths and explicit indoor GPS simulation option.

## English and Nepali

Use `useLanguage()` and the existing translation keys for visible and accessible copy. Keep English and Nepali leaf keys and named interpolation placeholders in parity, including keys in arrays. Allow longer translations to wrap. Check actual Devanagari conjuncts, matras, baseline and line height at large system text sizes on both platforms. Check mixed-script labels, vertical clipping, and reading order. Keep supplied localized content and display its known fallback when a translation is missing.

Use `formatBsDateDisplay`, the Kathmandu date helpers, and `toNepaliDigits` as appropriate. Label BS and AD clearly and handle dates outside the supported conversion range without inventing conversions. Use `formatPrice` or its alias `formatCurrencyNPR` for a known amount. Distinguish a missing price from a real zero before formatting, because the helper displays zero for empty input.

## Accessibility and motion

- For each normal-text and qualifying large-text role, check the actual foreground against the background, including opacity, overlays, and interactive states. Use WCAG-derived contrast ratios of at least **4.5:1** for normal text and **3:1** for qualifying large text. Check relevant non-text control boundaries and indicators at **3:1**. Confirm the large-text classification before applying its threshold. Use text or meaningful symbols alongside color for stock, errors, progress, and other status.
- Measure the real touch region against `TOUCH_TARGET.min` (48 logical units on each axis), including compact icon buttons and calendar cells. Check spacing, clipping by parents, and overlaps. `hitSlop` only helps where the effective touch area stays reachable and distinct. Where a dense grid cannot fit, provide an accessible equivalent path and test it.
- Give controls localized names, roles, and applicable states and values. Confirm selection and busy/disabled announcements. Use a progressbar value when reporting measurable progress. Name an icon-only control at its touchable parent and hide decorative icons from assistive technology. Verify reading order and focus on entry, submit errors, overlays, dismissal, and return. Use platform-appropriate announcements for meaningful changes and avoid repeating information on every refresh.
- Give immediate, meaningful press feedback. Use existing native `Animated` and motion tokens for transitions that explain a state change. Keep transitions interruptible when another action or navigation can supersede them. Honor `useReducedMotion()` with an immediate change or brief non-spatial feedback that preserves the same outcome. Check repeated taps, back transitions, and dropped frames on relevant physical devices.
- On changes to visual or interaction systems, sample all five themes in both locales. Distinguish source review, token samples, and synthetic walkthroughs from actual renders, VoiceOver/TalkBack behavior, and measured geometry. Token samples alone cannot establish WCAG conformance.

[React Native accessibility](https://reactnative.dev/docs/accessibility) · [Apple accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/apps) · [WCAG 2.2 contrast](https://www.w3.org/TR/2024/REC-WCAG22-20241212/#contrast-minimum) · [React Navigation safe areas](https://reactnavigation.org/docs/handling-safe-area/)
