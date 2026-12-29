import React, { useState } from 'react';
import { Image, View, Pressable, useWindowDimensions } from 'react-native';
import { AppIcon, AppIconName } from '../ui';
import { useKathmanduToday } from '../../hooks/useKathmanduToday';
import { isCivilDate } from '../../utils/bsCalendar';
import { Action, Field, Label, Panel, styles, useCopy } from './controls';
import { ascii, nextStep, pages, Plan, Page, Preference } from './model';
import type { PreparationKey } from '../../types/api';

const art = [
  { pattern: /(^|-)tihar(-|$)/, image: require('../../../assets/tihar.png') },
  { pattern: /(^|-)yomari(-|$)/, image: require('../../../assets/yomari.png') },
  { pattern: /(^|-)christmas(-|$)/, image: require('../../../assets/christmas.png') },
];
export function Occasion({ name, iso, slug }: { name: string; iso: string; slug?: string | null }) {
  const { a, c, date, relative, accent } = useCopy();
  const today = useKathmanduToday();
  const { fontScale, width } = useWindowDimensions();
  const [available, measure] = useState(width);
  const showArt = available >= 302 && fontScale <= 1.2 && name.length <= 24;
  const image = art.find((x) => x.pattern.test(slug || ''))?.image;
  const urgency = isCivilDate(iso) && relative(iso, today);
  return (
    <Panel tone="soft">
      <View onLayout={(event) => measure(event.nativeEvent.layout.width)} style={styles.row}>
        <View style={[styles.grow, styles.stack]}>
          <Label kind="title" bold>
            {name}
          </Label>
          <Label color={c.textSecondary}>
            {a.target} · {date(iso)}
          </Label>
          {urgency && (
            <Label bold color={accent}>
              {urgency}
            </Label>
          )}
        </View>
        {showArt &&
          (image ? (
            <Image
              accessible={false}
              source={image}
              resizeMode="contain"
              style={{ width: 78, height: 66 }}
            />
          ) : (
            <AppIcon name="calendar" size={38} color={accent} />
          ))}
      </View>
    </Panel>
  );
}
export function Progress({ plan: p }: { plan: Plan }) {
  const { percent, count, c, accent } = useCopy();
  const done = p.readiness_percent === 100;
  const fill = done ? c.success : accent;
  return (
    <Panel tone={done ? 'good' : 'normal'}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={count(p)}
        accessibilityValue={{ min: 0, max: 100, now: p.readiness_percent, text: percent(p) }}
        style={styles.stack}
      >
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          {done && <AppIcon name="check-circle" color={fill} />}
          <Label kind="heading">{percent(p)}</Label>
          <Label>{count(p)}</Label>
        </View>
        <View style={styles.row}>
          {Array.from({ length: p.applicable_steps }, (_, i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height: 8,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: i < p.completed_steps ? fill : c.textSecondary,
                backgroundColor: i < p.completed_steps ? fill : c.surface,
              }}
            />
          ))}
        </View>
      </View>
    </Panel>
  );
}

const icons: Record<PreparationKey, AppIconName> = {
  plan_scale: 'calendar',
  book_pandit: 'hands-pray',
  order_package: 'shopping',
  final_fresh_check: 'orders',
};
export function Dashboard({
  plan: p,
  go,
  locked,
}: {
  plan: Plan;
  go: (page: Page) => void;
  locked: boolean;
}) {
  const { a, c, accent, title } = useCopy();
  const next = nextStep(p);
  const actions = {
    plan_scale: a.edit,
    book_pandit: a.reviewLead,
    order_package: a.reviewSupplies,
    final_fresh_check: a.reviewFinal,
  };
  return (
    <>
      <Occasion name={title(p)} iso={p.target_date_ad} slug={p.festival_slug} />
      <Progress plan={p} />
      {p.milestones.some((s) => s.review_reason?.startsWith('legacy')) && (
        <Panel tone="warn">
          <Label>{a.legacy}</Label>
        </Panel>
      )}
      {next && !locked && (
        <View style={{ backgroundColor: c.primaryLight, padding: 12, borderRadius: 16, gap: 6 }}>
          <Label bold>{a.next}</Label>
          <Action primary title={actions[next]} onPress={() => go(pages[next])} />
        </View>
      )}
      <Label kind="title">{a.steps}</Label>
      <View
        style={{ backgroundColor: c.surface, borderRadius: 16, borderColor: c.border, borderWidth: 1 }}
      >
        {p.milestones.map((s, i) => {
          const status = !s.applicable ? a.omitted : s.completed ? a.complete : a.todo;
          const source =
            s.source === 'booking'
              ? a.linked
              : s.source === 'manual'
                ? s.key === 'book_pandit'
                  ? a.independent
                  : a.confirmedByYou
                : '';
          const text = s.key === 'plan_scale' && !s.completed ? a.edit : a[s.key];
          return (
            <Pressable
              key={s.key}
              accessibilityRole="button"
              accessibilityLabel={[text, status, source, s.review_required && a.review]
                .filter(Boolean)
                .join(', ')}
              accessibilityState={{ disabled: locked }}
              disabled={locked}
              onPress={() => go(pages[s.key])}
              style={({ pressed }) => [
                styles.row,
                {
                  minHeight: 58,
                  padding: 10,
                  borderTopWidth: i ? 1 : 0,
                  borderColor: c.border,
                  backgroundColor: pressed ? c.surfaceElevated : 'transparent',
                },
              ]}
            >
              <View
                style={{
                  padding: 8,
                  borderRadius: 12,
                  backgroundColor: s.completed ? c.successLight : c.surfaceElevated,
                }}
              >
                <AppIcon
                  name={s.completed ? 'check' : !s.applicable ? 'minus' : icons[s.key]}
                  color={s.completed ? c.success : accent}
                  size={18}
                />
              </View>
              <View style={styles.grow}>
                <Label bold>{text}</Label>
                <Label color={c.textSecondary}>{status}</Label>
                {!!source && <Label kind="caption">{source}</Label>}
                {s.review_required && <Label bold>{a.review}</Label>}
              </View>
              <AppIcon name="chevron-right" size={18} color={c.textSecondary} />
            </Pressable>
          );
        })}
      </View>
      <Label color={c.textSecondary}>{a.only}</Label>
      <Action quiet icon="edit" title={a.edit} onPress={() => go('edit')} />
    </>
  );
}
export function Preview({
  name,
  iso,
  slug,
  custom,
  lead,
  supplies,
  setName,
  setDate,
  setLead,
  setSupplies,
  longCity,
  allCities,
  setAllCities,
  save,
}: {
  name: string;
  iso: string;
  slug?: string;
  custom: boolean;
  lead: Preference;
  supplies: Preference;
  setName: (v: string) => void;
  setDate: (v: string) => void;
  setLead: (v: Preference) => void;
  setSupplies: (v: Preference) => void;
  longCity: boolean;
  allCities: boolean;
  setAllCities: (v: boolean) => void;
  save: () => void;
}) {
  const { a, b, number } = useCopy();
  function choices(label: string, v: Preference, set: (v: Preference) => void) {
    return (
      <View style={styles.stack}>
        <Label bold>{label}</Label>
        <View style={styles.row}>
          {(['needed', 'excluded', 'deciding'] as const).map((k) => (
            <Action
              key={k}
              title={a[k]}
              label={label + ', ' + a[k]}
              selected={v === k}
              onPress={() => set(k)}
            />
          ))}
        </View>
      </View>
    );
  }
  return (
    <>
      <Occasion name={name || b.customTitleLabel} iso={iso} slug={slug} />
      <Label kind="heading">{a.preview}</Label>
      {custom && <Field label={b.customTitleLabel} value={name} change={setName} limit={180} />}
      {custom || !slug || !isCivilDate(iso) ? (
        <Field label={b.targetDateLabel} value={number(iso)} change={(s) => setDate(ascii(s))} />
      ) : null}
      <Panel>
        <Label kind="subtitle" bold>
          {a.preferences}
        </Label>
        {choices(a.book_pandit, lead, setLead)}
        {choices(a.order_package, supplies, setSupplies)}
        <Label>{a.explain}</Label>
      </Panel>
      {longCity && (
        <Panel tone="warn">
          <Label>{a.cityLimit}</Label>
          <Action selected={allCities} title={b.allCities} onPress={() => setAllCities(!allCities)} />
        </Panel>
      )}
      <Action primary disabled={longCity && !allCities} title={b.savePlanCta} onPress={save} />
    </>
  );
}
