# Chaad Baad (चाडबाड) — UI Components Reference

This document lists the design tokens in [theme.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/constants/theme.ts) and the shared UI components in `mobile/src/components/ui/`.

All components:
- Use tokens exclusively (`COLORS`, `TYPOGRAPHY`, `SPACING`, `BORDER_RADIUS`, `BORDER_WIDTH`, `SHADOWS`, `ICON_SIZES`, `TOUCH_TARGET`, `COMPONENT_SIZES`, `OPACITY`, `MOTION`) — no magic numbers.
- Contain zero hardcoded user-facing strings — all labels, messages, and accessibility text come from props (`src/i18n/`).
- Respect system reduced-motion settings via `useReducedMotion`.
- Meet 48dp minimum touch targets on interactive elements.

---

## Icon Approach Note

`AppIcon` renders crisp vector icons from `@expo/vector-icons` (`MaterialCommunityIcons`) with consistent theme colors, sizing tokens (`ICON_SIZES`), and decorative accessibility attributes.

---

## 1. `Button`

**File:** [Button.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/Button.tsx)

- **Props:**
  - `title: string` — button label (required)
  - `onPress: () => void` — press callback (required)
  - `variant?: 'primary' | 'secondary' | 'ghost' | 'destructive' | 'destructiveOutline'` (default `'primary'`)
  - `disabled?: boolean` (default `false`)
  - `loading?: boolean` (default `false`)
  - `icon?: React.ReactNode` — optional leading icon
  - `fullWidth?: boolean` (default `false`)
  - `style?: StyleProp<ViewStyle>`
  - `textStyle?: StyleProp<TextStyle>`
  - `accessibilityLabel?: string`
  - `accessibilityHint?: string`
  - `testID?: string`
- **States:**
  - `default`: styled per variant, min height 48dp (`TOUCH_TARGET.min`)
  - `pressed`: `scale(0.97)` over `100ms` (`MOTION.easeOut`) + darkened variant background
  - `disabled`: `opacity: 0.5`, non-interactive (`accessibilityState={{ disabled: true }}`)
  - `loading`: centered `ActivityIndicator` replaces text while maintaining height, non-interactive (`accessibilityState={{ busy: true, disabled: true }}`)

---

## 2. `TextInput`

**File:** [TextInput.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/TextInput.tsx)

- **Props:** Extends React Native `TextInputProps` (excluding `style`), plus:
  - `label: string` — label displayed above input (required)
  - `error?: string` — inline validation error displayed below input with alert icon
  - `helperText?: string` — optional hint displayed below when no error is present
  - `required?: boolean` (default `false`) — appends `*` indicator to label
  - `disabled?: boolean` (default `false`)
  - `rightAccessory?: React.ReactNode` — optional trailing control (e.g. password toggle)
  - `containerStyle?: StyleProp<ViewStyle>`
  - `inputStyle?: StyleProp<TextStyle>`
- **States:**
  - `default`: `1dp` `COLORS.border`, `COLORS.surface` fill, `48dp` min height
  - `focused`: `2dp` `COLORS.primary` border (with `1dp` padding compensation to avoid layout shift)
  - `error`: `2dp` `COLORS.error` border + alert icon + error text below
  - `disabled`: `COLORS.surfaceElevated` fill, `opacity: 0.5`, non-editable

---

## 3. `Card`

**File:** [Card.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/Card.tsx)

- **Props:**
  - `children: React.ReactNode`
  - `variant?: 'default' | 'elevated' | 'outlined'` (default `'default'`)
  - `padding?: keyof typeof SPACING` (default `'lg'`)
  - `onPress?: () => void` — makes card interactive when provided
  - `disabled?: boolean` (default `false`)
  - `style?: StyleProp<ViewStyle>`
  - `pressedStyle?: StyleProp<ViewStyle>` — optional custom style when pressed
  - `accessibilityLabel?: string`
  - `accessibilityHint?: string`
  - `testID?: string`
- **States:**
  - `default` (static `View` when `onPress` omitted)
  - `pressed` (when `onPress` provided: `scale(0.985)` over `100ms` + `COLORS.surfaceElevated` tint)
  - `disabled` (non-interactive when `onPress` provided and `disabled={true}`)

---

## 4. `StatusPill`

**File:** [StatusPill.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/StatusPill.tsx)

Also exports `getStatusPillVariant(daysUntil: number)`.

- **Props:**
  - `label: string` — localized status text from `formatDaysUntilLabel` (required)
  - `variant?: 'today' | 'tomorrow' | 'upcoming' | 'ended'`
  - `daysUntil?: number` — optional fallback to derive `variant` when `variant` is omitted
  - `icon?: React.ReactNode`
  - `style?: StyleProp<ViewStyle>`
  - `textStyle?: StyleProp<TextStyle>`
  - `testID?: string`
- **States (variants):**
  - `today`: `#C5451A` background, `#FFFFFF` text
  - `tomorrow`: `#FFF3D6` background, `#92400E` text
  - `upcoming`: `#FFF5EE` background, `#7A3B1E` text
  - `ended`: `#F5F5F4` background, `#57534E` text

---

## 5. `SectionHeader`

**File:** [SectionHeader.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/SectionHeader.tsx)

- **Props:**
  - `title: string` (required)
  - `subtitle?: string`
  - `icon?: React.ReactNode`
  - `action?: React.ReactNode`
  - `style?: StyleProp<ViewStyle>`
  - `titleStyle?: StyleProp<TextStyle>`
- **States:** Static semantic header (`accessibilityRole="header"`), `TYPOGRAPHY.title` in `COLORS.secondary`.

---

## 6. `ChecklistRow`

**File:** [ChecklistRow.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/ChecklistRow.tsx)

- **Props:**
  - `label: string` — puja item name (required)
  - `checked: boolean` — current checked state (required)
  - `onToggle: () => void` — toggle handler (required)
  - `badgeLabel: string` — localized Essential/Optional label (required)
  - `isEssential?: boolean` (default `false`)
  - `quantity?: string | null`
  - `quantityLabel?: string` — localized "Quantity" prefix
  - `disabled?: boolean` (default `false`)
  - `isLast?: boolean` (default `false`) — omits bottom divider on last row
  - `style?: StyleProp<ViewStyle>`
  - `testID?: string`
- **States:**
  - `unchecked`: `24×24` white checkbox with `COLORS.border`, primary text
  - `checked`: checkbox fills `COLORS.primary` with white check mark and `150ms` ease-out scale pulse (`1.1 -> 1.0`), item label shows strikethrough + `COLORS.textMuted`
  - `pressed`: `COLORS.surfaceElevated` row highlight (`48dp+` touch target)
  - `disabled`: `opacity: 0.5`, non-interactive

---

## 7. `RitualStepCard`

**File:** [RitualStepCard.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/RitualStepCard.tsx)

- **Props:**
  - `stepNumber: number | string` (required)
  - `title: string` (required)
  - `description?: string | null`
  - `isLast?: boolean` (default `false`)
  - `style?: StyleProp<ViewStyle>`
  - `testID?: string`
- **States:**
  - `intermediate` (`isLast={false}`): `28×28` numbered circle (`COLORS.primary`) with `2dp` vertical connecting line to next step
  - `last` (`isLast={true}`): numbered circle only, no vertical line below

---

## 8. `EmptyState`

**File:** [EmptyState.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/EmptyState.tsx)

- **Props:**
  - `message: string` (required)
  - `title?: string`
  - `iconName?: AppIconName` (default `'calendar'`)
  - `icon?: React.ReactNode`
  - `actionLabel?: string`
  - `onAction?: () => void`
  - `style?: StyleProp<ViewStyle>`
  - `testID?: string`
- **States:**
  - `default`: centered icon badge + message
  - `with action`: renders optional `Button` (`variant="secondary"`) when both `actionLabel` and `onAction` are provided

---

## 9. `ErrorState`

**File:** [ErrorState.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/ErrorState.tsx)

- **Props:**
  - `message: string` (required)
  - `retryLabel: string` (required)
  - `onRetry: () => void` (required)
  - `title?: string`
  - `retrying?: boolean` (default `false`)
  - `style?: StyleProp<ViewStyle>`
  - `testID?: string`
- **States:**
  - `default`: tinted error badge + error message + primary Retry button
  - `retrying`: Retry button shows loading spinner

---

## 10. `SkeletonLoader` (and `SkeletonCard`)

**File:** [SkeletonLoader.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/SkeletonLoader.tsx)

- **Props (`SkeletonLoader`):**
  - `width?: DimensionValue` (default `'100%'`)
  - `height?: number` (default `SPACING.md`)
  - `borderRadius?: number` (default `BORDER_RADIUS.sm`)
  - `style?: StyleProp<ViewStyle>`
  - `testID?: string`
- **Props (`SkeletonCard`):**
  - `style?: StyleProp<ViewStyle>`
- **States:**
  - `animating`: continuous `1200ms` linear opacity pulse (`0.45 ↔ 1.0`)
  - `reduced motion`: static `0.7` opacity when OS Reduce Motion is enabled

---

## 11. `ScreenHeader`

**File:** [ScreenHeader.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/ScreenHeader.tsx)

- **Props:**
  - `title: string` (required)
  - `eyebrow?: string`
  - `subtitle?: string`
  - `rightAccessory?: React.ReactNode`
  - `includeTopInset?: boolean` (default `true`)
  - `style?: StyleProp<ViewStyle>`
- **States:**
  - `with safe area` (`includeTopInset={true}`): dynamically pads top using `useSafeAreaInsets().top`
  - `compact` (`includeTopInset={false}`): standard `SPACING.md` top padding

---

## Helper: `AppIcon` & `useReducedMotion`

- **[AppIcon.tsx](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/AppIcon.tsx):** Vector icon wrapper using `MaterialCommunityIcons` supporting `check`, `chevron-left`, `chevron-right`, `chevron-up`, `chevron-down`, `arrow-left`, `alert`, `info`, `calendar`, `flame`, `user`, `storefront`, `shield`, `lock`, `lock-reset`, `pin`, `globe`, `book`, `flag`, `star`, `logout`, `eye`, `eye-off`.
- **[useReducedMotion.ts](file:///Users/pramez/Desktop/final%20syp/%20SYP%20CODE/mobile/src/components/ui/useReducedMotion.ts):** Subscribes to `AccessibilityInfo.isReduceMotionEnabled` and `'reduceMotionChanged'`.
