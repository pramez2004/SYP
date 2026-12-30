import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  FlatList,
  AccessibilityInfo,
} from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action, Label, Locked, Panel, ask, useCopy } from '../components/planner/controls';
import { Controller, Props, usePlanner } from '../components/planner/usePlanner';
import { Dashboard, Preview } from '../components/planner/Dashboard';
import { SavedRow } from '../components/planner/Entries';
import { Edit, Conflict } from '../components/planner/Edit';
import { Supplies, Packages, CartResult, CartReview } from '../components/planner/Packages';
import { Ceremony, FinalStep, BookingPicker } from '../components/planner/Preparation';
import { edits, Page } from '../components/planner/model';
import { useAuth } from '../context/AuthContext';

export default function CelebrationPlannerScreen(props: Props) {
  const { authSession, user } = useAuth();
  if (!user) return null;
  return (
    <Planner
      key={JSON.stringify([authSession, user.id, props.route.key, props.route.params])}
      {...props}
    />
  );
}

function Content({ m }: { m: Controller }) {
  if (!m.plan) return m.rows ? <Preview {...m.preview} /> : null;
  switch (m.page) {
    case 'home':
      return <Dashboard plan={m.plan} go={m.enter} locked={m.busy || m.stale} />;
    case 'edit':
      return <Edit m={m} />;
    case 'conflict':
      return <Conflict m={m} />;
    case 'lead':
      return <Ceremony m={m} />;
    case 'bookings':
      return <BookingPicker m={m} />;
    case 'final':
      return <FinalStep m={m} />;
    case 'supplies':
      return <Supplies m={m} />;
    case 'cartReview':
      return <CartReview m={m} />;
    case 'result':
      return <CartResult m={m} />;
    default:
      return <Packages m={m} />;
  }
}

function Planner(props: Props) {
  const m = usePlanner(props);
  const { a, b, t, c, number } = useCopy();
  const { navigation } = props;
  const insets = useSafeAreaInsets();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const list =
    !m.plan && !!m.rows && (m.isList || (!!props.route.params?.festivalId && m.matches.length > 0));
  const back: Partial<Record<Page, Page>> = {
    tiers: m.choices ? 'configure' : 'supplies',
    review: 'tiers',
    bookings: 'lead',
    configure: 'supplies',
    result: 'supplies',
    cartReview: 'supplies',
    conflict: m.conflictPage === 'edit' ? 'edit' : 'configure',
  };
  const editing = m.page === 'conflict' ? m.conflictPage : m.page;
  const dirty = m.plan && m.draft && Object.keys(edits(m.plan, m.draft, editing !== 'edit')).length > 0;
  function leave(to: Page) {
    const reset = () => {
      m.reset();
      m.go(to);
    };
    if (dirty && (to === 'home' || to === 'supplies'))
      ask(
        a.discardYes,
        a.discard,
        a.cancel,
        () => {
          if (navigation.isFocused()) reset();
        },
        true,
      );
    else if (to === 'home' || to === 'supplies') reset();
    else m.go(to);
  }
  usePreventRemove(!m.removed && (m.page !== 'home' || (m.busy && !!m.rows)), () => {
    if (!m.busy && m.page !== 'home') leave(back[m.page] || 'home');
  });
  useEffect(() => {
    if (m.removed && navigation.isFocused()) navigation.goBack();
  }, [m.removed, navigation]);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [m.page, m.stale, m.message, m.plan?.id, m.duplicates]);
  const result = m.result?.response;
  const headingText = {
    home: b.screenTitle,
    lead: a.arrangement,
    edit: a.edit,
    bookings: a.chooseBooking,
    final: a.final_fresh_check,
    supplies: a.order_package,
    cartReview: a.reviewShops,
    configure: a.customize,
    tiers: a.tiers,
    review: a.reviewPackage,
    result: result
      ? [
          a[result.outcome],
          a.added + ' ' + number(result.total_units_added),
          a.short + ' ' + number(result.total_units_shortfall),
        ].join('. ')
      : '',
    conflict: a.conflict,
  }[m.page];
  // Keep native focus on real controls. In particular, never move it from
  // Cart or a booking when a previous page finishes refreshing.
  const spoken = m.unavailable
    ? a.removedPlan
    : m.stale
      ? m.plan
        ? a.stale
        : a.lookup
      : m.duplicates
        ? [m.creationUnknown && a.creationUnknown, m.duplicates.length && a.existingPlan]
            .filter(Boolean)
            .join(' ') || a.choose
        : m.message || headingText;
  useEffect(() => {
    if (spoken && navigation.isFocused()) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken, navigation]);
  const layout = { paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 24, gap: 12 };
  const status = (
    <>
      {m.busy && <ActivityIndicator accessibilityLabel={t.common.loading} color={c.textPrimary} />}
      {m.stale && (
        <Panel tone="warn">
          <Label bold>{m.plan ? a.stale : a.lookup}</Label>
          <Action primary title={a.retry} disabled={m.busy} onPress={m.refresh} />
        </Panel>
      )}
      {m.unavailable && (
        <Panel tone="warn">
          <Label bold>{a.removedPlan}</Label>
          {dirty && <Label>{a.draftHere}</Label>}
        </Panel>
      )}
      {m.creationUnknown && !m.unavailable && m.message !== a.creationUnknown && (
        <Label bold>{a.creationUnknown}</Label>
      )}
      {!m.unavailable && (m.page !== 'conflict' || m.message !== a.conflict) && !!m.message && (
        <Panel>
          <Label bold>{m.message}</Label>
        </Panel>
      )}
    </>
  );
  if (m.removed) return null;
  if (list)
    return (
      <FlatList
        style={{ backgroundColor: c.background }}
        contentContainerStyle={layout}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        data={m.matches}
        keyExtractor={(p) => String(p.id)}
        ListHeaderComponent={
          <>
            {status}
            <Label kind="title" bold>
              {m.isList ? a.tracked : a.choose}
            </Label>
          </>
        }
        renderItem={({ item }) => <SavedRow plan={item} rows={m.matches} open={m.open} />}
        ListEmptyComponent={<Label>{a.empty}</Label>}
        ListFooterComponent={
          m.isList ? (
            <View style={{ gap: 12, marginTop: 12 }}>
              <Action
                title={a.custom}
                onPress={() => navigation.push('CelebrationPlanner', { custom: true })}
              />
              <Action
                title={a.explore}
                onPress={() => navigation.navigate('MainTabs', { screen: 'CalendarTab' })}
              />
            </View>
          ) : undefined
        }
      />
    );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? undefined : 'height'}
    >
      <ScrollView
        ref={scroll}
        contentContainerStyle={layout}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        {status}
        <Locked.Provider value={m.busy || m.stale || m.unavailable}>
          {!!m.duplicates && (
            <Panel tone="warn">
              {!!m.duplicates.length && <Label bold>{m.plan ? a.choose : a.existingPlan}</Label>}
              {m.duplicates.map((p) => (
                <SavedRow key={p.id} plan={p} rows={m.duplicates!} open={m.open} />
              ))}
              {!m.plan && (!props.route.params?.festivalId || !m.duplicates.length) && (
                <Action
                  title={props.route.params?.festivalId ? a.newPlan : a.separate}
                  onPress={m.createSeparate}
                />
              )}
              <Action quiet title={a.cancel} onPress={() => m.setDuplicates(undefined)} />
            </Panel>
          )}
          {!m.plan && !!props.route.params?.ritualId && !m.duplicates && !!m.matches.length && (
            <Panel>
              <Label bold>{a.choose}</Label>
              {m.matches.map((p) => (
                <SavedRow key={p.id} plan={p} rows={m.matches} open={m.open} />
              ))}
            </Panel>
          )}
          <Content m={m} />
          {m.page === 'home' && m.plan ? <Action quiet title={a.refresh} onPress={m.refresh} /> : null}
        </Locked.Provider>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
