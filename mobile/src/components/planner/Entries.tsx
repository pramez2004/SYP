import React, { useCallback, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { fetchTrackedCelebrations } from '../../services/festivalService';
import { isAuthSessionCurrent } from '../../services/apiClient';
import { useKathmanduToday } from '../../hooks/useKathmanduToday';
import { AppIcon } from '../ui';
import { TOUCH_TARGET, SPACING, BORDER_RADIUS } from '../../constants/theme';
import { checkedPlan, matching, Plan } from './model';
import { Action, Label, Panel, useCopy } from './controls';

export async function ownedPlans(session: number) {
  const rows = await fetchTrackedCelebrations(session);
  return rows.map((p) => checkedPlan(p));
}

export function useOwnedPlans() {
  const { user, authSession } = useAuth();
  const today = useKathmanduToday();
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ session: number; rows?: Plan[]; failed?: boolean }>();
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      set(undefined);
      if (user)
        ownedPlans(authSession)
          .then((rows) => {
            if (alive && isAuthSessionCurrent(authSession)) set({ session: authSession, rows });
          })
          .catch(() => {
            if (alive && isAuthSessionCurrent(authSession)) set({ session: authSession, failed: true });
          });
      return () => {
        alive = false;
      };
    }, [authSession, user?.id, attempt, today]),
  );
  return {
    rows: result?.session === authSession ? result.rows : undefined,
    failed: result?.session === authSession && result.failed,
    reload: () => retry((n) => n + 1),
  };
}

export function SavedRow({
  plan: p,
  rows,
  open,
}: {
  plan: Plan;
  rows: Plan[];
  open: (id: number) => void;
}) {
  const { a, b, title, date, number, percent, count, c, accent } = useCopy();
  const { fontScale } = useWindowDimensions();
  const metadata = (row: Plan) => [
    title(row),
    a.target + ' · ' + date(row.target_date_ad),
    b.guestsUnit.replace('{count}', number(row.guest_count)),
    row.notes?.trim(),
    percent(row),
    count(row),
  ];
  const [name, target, guests, note, ready, steps] = metadata(p);
  const key = JSON.stringify(metadata(p));
  const duplicate = rows.some((r) => r.id !== p.id && JSON.stringify(metadata(r)) === key);
  const planId = duplicate
    ? a.planId.replace('{id}', number(rows.findIndex((row) => row.id === p.id) + 1))
    : '';
  const spacious = fontScale > 1.2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, target, guests, note, ready, steps, planId].filter(Boolean).join(', ')}
      onPress={() => open(p.id)}
      style={({ pressed }) => ({
        minHeight: TOUCH_TARGET.min,
        backgroundColor: pressed ? c.surfaceElevated : c.surface,
        borderRadius: BORDER_RADIUS.lg,
        borderWidth: 1,
        borderColor: c.border,
        padding: SPACING.md,
        gap: SPACING.sm,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
        <AppIcon name="calendar" size={20} color={accent} />
        <View style={{ flex: 1 }}>
          {!spacious && (
            <Label kind="subtitle" bold>
              {name}
            </Label>
          )}
        </View>
        <AppIcon name="chevron-right" size={18} color={c.textSecondary} />
      </View>
      {spacious && (
        <Label kind="subtitle" bold>
          {name}
        </Label>
      )}
      <Label color={c.textSecondary}>{target}</Label>
      <Label>{[guests, note].filter(Boolean).join(' · ')}</Label>
      {!!planId && <Label color={c.textSecondary}>{planId}</Label>}
      <Label bold color={accent}>
        {ready} · {steps}
      </Label>
    </Pressable>
  );
}

export function HomeEntry({
  list,
  open,
  detail,
}: {
  detail: (slug: string) => void;
  list: ReturnType<typeof useOwnedPlans>;
  open: (id?: number) => void;
}) {
  const { a, t } = useCopy();
  const first = list.rows?.[0];
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 16 }}>
      <Panel>
        {list.failed ? (
          <>
            <Label>{a.lookup}</Label>
            <Action title={t.common.retry} onPress={list.reload} />
          </>
        ) : !list.rows ? (
          <Label>{t.common.loading}</Label>
        ) : (
          <>
            {first && (
              <>
                <Label kind="title">{a.continuePlan}</Label>
                <SavedRow plan={first} rows={list.rows} open={open} />
                {!!first.festival_slug && (
                  <Action quiet title={a.festivalDetails} onPress={() => detail(first.festival_slug!)} />
                )}
              </>
            )}
            <Action icon="calendar" title={a.tracked} onPress={() => open()} />
          </>
        )}
      </Panel>
    </View>
  );
}
