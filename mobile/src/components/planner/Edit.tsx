import React, { useState } from 'react';
import { getUpcomingFestivals } from '../../services/festivalService';
import type { FestivalSummary } from '../../types/api';
import type { Controller } from './usePlanner';
import { Action, ask, Field, Label, Panel, useCopy } from './controls';
import { affected, ascii, Draft, edits, initialDraft, Patch, validDate } from './model';
import { getLocalizedSpaceLabel } from '../../utils/plannerUtils';
import { localizeCity } from '../../utils/marketplaceUtils';

export function Changes({ m, patch }: { m: Controller; patch: Patch }) {
  const { a } = useCopy();
  const keys = affected(m.plan!, patch);
  return keys.length ? (
    <Panel tone="warn">
      <Label bold>{a.reopen}</Label>
      {keys.map((k) => (
        <Label key={k}>• {a[k]}</Label>
      ))}
      {keys.includes('book_pandit') && !!m.plan?.ceremony_booking_state && (
        <Label>{a.releaseLink}</Label>
      )}
    </Panel>
  ) : null;
}

export function Edit({ m }: { m: Controller }) {
  const { a, b, t, number, ne, date, title } = useCopy(),
    p = m.plan!,
    d = m.draft!;
  const [options, set] = useState<FestivalSummary[]>();
  const [loading, wait] = useState(false);
  const patch = edits(p, d, false);
  const [failed, error] = useState(false);
  const selected = m.selectedFestival?.id === d.festival ? m.selectedFestival : undefined;
  function save() {
    if (
      !validDate(d.target_date_ad, d.festival) ||
      (!d.festival && !d.life_ritual && !d.custom_title.trim())
    )
      return m.notify(a.invalid);
    m.patch(patch, 'home');
  }
  return (
    <>
      <Label kind="heading">{a.edit}</Label>
      {d.festival || d.life_ritual ? (
        <Label bold>{selected ? (ne ? selected.name_ne : selected.name_en) : title(p)}</Label>
      ) : (
        <Field
          label={b.customTitleLabel}
          value={d.custom_title}
          limit={180}
          change={(custom_title) => m.update({ custom_title })}
        />
      )}
      {!!d.festival && (
        <>
          <Action
            title={loading ? t.common.loading : failed ? t.common.retry : a.change}
            disabled={loading}
            onPress={async () => {
              wait(true);
              error(false);
              try {
                set(await getUpcomingFestivals());
              } catch {
                error(true);
              } finally {
                wait(false);
              }
            }}
          />
          {failed && <Label>{t.common.loadFailed}</Label>}
          {options?.map((f) => (
            <Action
              key={f.id}
              selected={d.festival === f.id}
              title={(ne ? f.name_ne : f.name_en) + ' · ' + date(f.date_start)}
              onPress={() => {
                m.setSelectedFestival(f);
                m.update({
                  festival: f.id,
                  life_ritual: null,
                  custom_title: '',
                  target_date_ad: f.date_start,
                });
                set(undefined);
              }}
            />
          ))}
        </>
      )}
      <Field
        label={b.targetDateLabel}
        value={number(d.target_date_ad)}
        change={(v) => m.update({ target_date_ad: ascii(v) })}
      />
      <Label>{date(d.target_date_ad)}</Label>
      <Field label={a.notes} multiline value={d.notes} change={(notes) => m.update({ notes })} />
      <Changes m={m} patch={patch} />
      <Action primary title={a.save} disabled={!Object.keys(patch).length} onPress={save} />
      <Action
        icon="trash"
        quiet
        title={a.stop}
        onPress={() => ask(a.stop, a.stopInfo, a.cancel, m.remove, true)}
      />
    </>
  );
}

function Summary({ m, d, label }: { m: Controller; d: Draft; label: string }) {
  const { a, b, date, tier, number, title, ne, language } = useCopy(),
    p = m.plan!;
  return (
    <Panel>
      <Label kind="title">{label}</Label>
      <Label>
        {d.festival !== p.festival
          ? (ne && m.selectedFestival?.name_ne) || m.selectedFestival?.name_en || a.unavailable
          : d.custom_title || title(p)}{' '}
        · {a.target} · {date(d.target_date_ad)}
      </Label>
      <Label>
        {[
          tier(d.tier),
          b.guestsUnit.replace('{count}', number(d.guest_count)),
          getLocalizedSpaceLabel(d.space_size, b),
          localizeCity(d.city, language) || b.allCities,
        ].join(' · ')}
      </Label>
      <Label>
        {b.budgetLabel} · {number(d.budget_npr || '—')}
      </Label>
      {d.planned_items.map((i, k) => (
        <Label key={k}>
          {(ne && i.name_ne) || i.name || a.order_package} × {number(i.quantity)}
        </Label>
      ))}
      <Label>
        {a.notes} · {d.notes || '—'}
      </Label>
    </Panel>
  );
}
export function Conflict({ m }: { m: Controller }) {
  const { a } = useCopy();
  return (
    <>
      <Label kind="heading">{a.conflict}</Label>
      <Summary m={m} d={initialDraft(m.plan!)} label={a.latest} />
      <Panel>
        {m.plan!.milestones.map((s) => (
          <Label key={s.key}>
            {a[s.key]} ·{' '}
            {!s.applicable
              ? a.omitted
              : s.completed
                ? a.complete
                : s.review_required
                  ? a.review
                  : a.todo}
          </Label>
        ))}
      </Panel>
      <Summary m={m} d={m.draft!} label={a.draft} />
      <Action
        primary
        title={a.revise}
        onPress={() =>
          m.go(
            m.conflictPage === 'edit' ? 'edit' : m.conflictPage === 'configure' ? 'configure' : 'tiers',
          )
        }
      />
      <Action
        title={a.keepLatest}
        onPress={() => {
          m.reset();
          m.go('home');
        }}
      />
    </>
  );
}
