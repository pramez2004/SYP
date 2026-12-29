import React from 'react';
import { View } from 'react-native';
import { API_ENDPOINTS } from '../../constants/config';
import { usePagedCollection } from '../../hooks/usePagedCollection';
import { formatKathmanduBookingInterval } from '../../services/panditService';
import type { PanditBookingSummary } from '../../types/api';
import PaginationFooter from '../ui/PaginationFooter';
import type { Controller } from './usePlanner';
import { Action, ask, Label, Panel, styles, useCopy } from './controls';
import { affected, compatible, Patch } from './model';

export function Applicability({ m, lead = false }: { m: Controller; lead?: boolean }) {
  const { a } = useCopy(),
    p = m.plan!;
  const excluded = lead ? p.ceremony_lead_not_required : p.supplies_state === 'not_required';
  const title = lead
    ? excluded
      ? a.includeLead
      : a.excludeLead
    : excluded
      ? a.includeSupply
      : a.excludeSupply;
  const changes: Patch = lead
    ? { ceremony_lead_not_required: !excluded }
    : { supplies_state: excluded ? 'pending' : 'not_required' };
  const warning = [
    excluded ? a.includeInfo : a.excludeInfo,
    ...affected(p, changes).map((k) => a.reopen + ' · ' + a[k]),
  ].join('\n');
  return (
    <Action
      quiet={!excluded}
      primary={excluded}
      title={title}
      onPress={() => ask(title, warning, a.cancel, () => m.patch(changes))}
    />
  );
}

export function Ceremony({ m }: { m: Controller }) {
  const { a } = useCopy(),
    p = m.plan!,
    s = p.milestones.find((v) => v.key === 'book_pandit')!;
  const state = p.ceremony_booking_state,
    id = p.ceremony_booking_id;
  const qualifying =
    state === 'confirmed' || state === 'completed' || state === 'awaiting_acknowledgement';
  const active = state === 'requested' || state === 'accepted' || state === 'confirmed';
  const unlinkMessage = [
    active ? a.unlinkActive : a.unlinkOther,
    p.priest_arranged ? a.stillManual : s.applicable ? a.pendingLead : a.omitted,
  ].join(' ');
  return (
    <>
      <Label kind="heading">{a.arrangement}</Label>
      {s.review_required && (
        <Panel tone="warn">
          <Label>{s.review_reason === 'scope_changed' ? a.again : a.legacy}</Label>
        </Panel>
      )}
      {state && (
        <Panel tone={qualifying ? 'good' : 'normal'}>
          <Label bold>{a[state]}</Label>
          {!!id && (
            <Action
              primary={qualifying || active}
              icon="calendar"
              title={a.viewBooking}
              onPress={() => m.navigation.navigate('PanditBookingDetail', { bookingId: id })}
            />
          )}
        </Panel>
      )}
      <Panel>
        <Label kind="subtitle">{!s.applicable ? a.omitted : s.completed ? a.complete : a.todo}</Label>
        {s.applicable && (
          <>
            {p.priest_arranged ? (
              <Label>{qualifying ? a.both : a.manualInfo}</Label>
            ) : s.source === 'booking' ? (
              <Label>{a.linked}</Label>
            ) : null}
            <Action
              primary={!id && !p.priest_arranged}
              title={p.priest_arranged ? a.manualNo : a.manualYes}
              onPress={() => m.patch({ priest_arranged: !p.priest_arranged })}
            />
          </>
        )}
      </Panel>
      {(state || s.review_reason === 'legacy_booking_unverified') && (
        <Action
          quiet
          title={a.unlink}
          onPress={() =>
            ask(a.unlink, unlinkMessage, a.cancel, () => m.patch({ ceremony_booking_id: null }))
          }
        />
      )}
      {m.canChooseBooking && (
        <>
          <Action icon="calendar" title={a.chooseBooking} onPress={() => m.enter('bookings')} />
          <Action quiet title={a.services} onPress={() => m.navigation.navigate('Pandits')} />
        </>
      )}
      <Applicability m={m} lead />
    </>
  );
}

export function BookingPicker({ m }: { m: Controller }) {
  const { a, language, ne } = useCopy();
  const list = usePagedCollection<PanditBookingSummary>(
    API_ENDPOINTS.PANDIT_BOOKINGS,
    {},
    { protected: true, refreshOnFocus: true, enabled: m.canChooseBooking },
  );
  if (!m.canChooseBooking) return <Ceremony m={m} />;
  const eligible = list.items.filter((b) => m.user && compatible(b, m.plan!, m.user.id));
  return (
    <>
      <Label kind="heading">{a.chooseBooking}</Label>
      {!list.loading && !list.initialError && !eligible.length && <Label>{a.noBookings}</Label>}
      {eligible.map((b) => {
        const name = (ne && b.pandit_summary.display_name_ne) || b.pandit_summary.display_name;
        const summary = [
          name,
          b.booking_code,
          formatKathmanduBookingInterval(b.scheduled_start_at!, b.scheduled_end_at!, language),
          a[b.review_required ? 'review_required' : b.lifecycle_state],
        ].join(' · ');
        return (
          <Panel key={b.id}>
            <Label bold>{summary}</Label>
            <Action
              title={a.link}
              disabled={list.refreshing || !!list.refreshError}
              label={a.link + ', ' + summary}
              onPress={() => m.patch({ ceremony_booking_id: b.id }, 'lead')}
            />
          </Panel>
        );
      })}
      <PaginationFooter compact list={list} />
    </>
  );
}
export function FinalStep({ m }: { m: Controller }) {
  const { a } = useCopy();
  const p = m.plan!;
  return (
    <>
      <Label kind="heading">{a.final_fresh_check}</Label>
      <Panel>
        {p.milestones.map((s) => (
          <View key={s.key} style={styles.row}>
            <Label bold>{a[s.key]}</Label>
            <Label>
              {!s.applicable
                ? a.omitted
                : s.completed
                  ? a.complete
                  : s.review_required
                    ? a.review
                    : a.todo}
            </Label>
          </View>
        ))}
      </Panel>
      <Label>{a.finalHint}</Label>
      <Action
        primary
        icon="check"
        title={p.final_check_done ? a.finalNo : a.finalYes}
        onPress={() => m.patch({ final_check_done: !p.final_check_done }, 'home')}
      />
    </>
  );
}
