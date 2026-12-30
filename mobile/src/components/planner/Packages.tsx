import React from 'react';
import { View } from 'react-native';
import { APP_CONFIG } from '../../constants/config';
import { getLocalizedSpaceLabel, getScalingPillLabel } from '../../utils/plannerUtils';
import { localizeCity } from '../../utils/marketplaceUtils';
import { MarketplaceImage } from '../marketplace/MarketplaceImage';
import type { Controller } from './usePlanner';
import { Action, Disclosure, Field, Label, Panel, styles, useCopy } from './controls';
import {
  adjust,
  guestStep,
  shopDiffers,
  ascii,
  edits,
  estimate,
  importSummary,
  Item,
  price,
  validScale,
} from './model';
import { Applicability } from './Preparation';
import { Changes } from './Edit';

function Stepper({
  value,
  maximum,
  label,
  set,
}: {
  value: number;
  maximum: number;
  label: string;
  set: (v: number) => void;
}) {
  const { b, number } = useCopy();
  return (
    <View style={styles.row}>
      <Action
        icon="minus"
        title=""
        label={b.decreaseQty + ', ' + label}
        disabled={value <= 1}
        onPress={() => set(value - 1)}
      />
      <Label bold>{number(value)}</Label>
      <Action
        icon="plus"
        title=""
        label={b.increaseQty + ', ' + label}
        disabled={value >= maximum}
        onPress={() => set(value + 1)}
      />
    </View>
  );
}
export function Configure({ m }: { m: Controller }) {
  const { a, b, language, number } = useCopy(),
    d = m.draft!;
  const cities = Array.from(new Set(['', ...APP_CONFIG.SUPPORTED_CITIES, d.city]));
  const guests = (v: string) => m.update({ guest_count: ascii(v) });
  return (
    <>
      <Label kind="heading">{a.customize}</Label>
      <Label>{a.configure}</Label>
      <Panel>
        <View style={styles.row}>
          {[5, 15, 25, 50].map((n) => (
            <Action
              key={n}
              title={number(n)}
              label={b.guestsUnit.replace('{count}', number(n))}
              selected={Number(d.guest_count) === n}
              onPress={() => guests(String(n))}
            />
          ))}
        </View>
        <Label bold>{a.guests}</Label>
        <View style={styles.row}>
          <Action
            icon="minus"
            title=""
            label={b.decreaseQty + ', ' + a.guests}
            disabled={Number(d.guest_count) <= 1 || guestStep(d.guest_count, -1) === d.guest_count}
            onPress={() => guests(guestStep(d.guest_count, -1))}
          />
          <View style={styles.grow}>
            <Field label={a.guests} hideLabel numeric value={number(d.guest_count)} change={guests} />
          </View>
          <Action
            icon="plus"
            title=""
            label={b.increaseQty + ', ' + a.guests}
            disabled={guestStep(d.guest_count, 1) === d.guest_count}
            onPress={() => guests(guestStep(d.guest_count, 1))}
          />
        </View>
        <Label bold>{a.space}</Label>
        <View style={styles.row}>
          {(['puja_room', 'full_home', 'courtyard'] as const).map((space_size) => (
            <Action
              key={space_size}
              selected={d.space_size === space_size}
              title={getLocalizedSpaceLabel(space_size, b)}
              onPress={() => m.update({ space_size })}
            />
          ))}
        </View>
        <Label bold>{b.cityLabel}</Label>
        <View style={styles.row}>
          {cities.map((city) => (
            <Action
              key={city}
              title={localizeCity(city, language) || b.allCities}
              selected={city === d.city}
              onPress={() => m.update({ city })}
            />
          ))}
        </View>
        <Field
          label={b.budgetLabel}
          numeric
          value={number(d.budget_npr)}
          change={(v) => m.update({ budget_npr: ascii(v) })}
        />
        {!validScale(d) && <Label>{a.scaleError}</Label>}
      </Panel>
      <Action primary title={a.calculate} onPress={m.calculate} />
    </>
  );
}

function ItemRow({
  m,
  item: i,
  index,
  editable,
  saved,
}: {
  m: Controller;
  item: Item;
  index: number;
  editable?: boolean;
  saved?: boolean;
}) {
  const { a, b, ne, number, language, money } = useCopy(),
    d = m.draft!;
  const name = (ne && i.name_ne) || i.name || a.order_package + ' ' + number(index + 1);
  const city = saved ? m.plan!.city : d.city;
  const alternative = i.shop_city && city && i.shop_city.toLowerCase() !== city.toLowerCase();
  const cost = price(i);
  const current = m.cart?.items.find((line) => line.product === i.product_id);
  const reason = (ne && i.reason_ne) || i.reason_en;
  const scaling = i.scaling_type && getScalingPillLabel(i.scaling_type, b);
  return (
    <Panel>
      <View style={styles.row}>
        <MarketplaceImage
          uri={i.image_url}
          fallbackIcon="package"
          style={{ width: 44, height: 44, borderRadius: 10 }}
        />
        <View style={styles.grow}>
          <Label bold>{name}</Label>
          {!!i.shop_name && (
            <Label>
              {saved && a.savedShop + ' · '}
              {i.shop_name}
            </Label>
          )}
          {!!i.shop_city && (
            <Label bold={!!alternative}>
              {alternative ? a.alternate + ' · ' : ''}
              {localizeCity(i.shop_city, language)}
            </Label>
          )}
        </View>
      </View>
      {editable && !!scaling && <Label>{scaling}</Label>}
      {editable && !!reason && reason !== scaling && <Label>{reason}</Label>}
      <Label>
        {cost === null
          ? a.quantity + ' · ' + number(i.quantity)
          : money(cost / 100) + ' × ' + number(i.quantity) + ' = ' + money(estimate([i]))}
      </Label>
      {saved && m.cart && (
        <Label>
          {a.inCart} · {number(current?.quantity || 0)}
        </Label>
      )}
      {saved &&
        current &&
        current.product_detail.id === i.product_id &&
        shopDiffers(i, current.product_detail) && (
          <Label bold>
            {a.currentShop} · {current.product_detail.shop_name} ·{' '}
            {localizeCity(current.product_detail.shop_city, language)}
          </Label>
        )}
      {editable && (
        <Stepper
          label={name}
          value={i.quantity}
          maximum={99}
          set={(v) =>
            m.update({
              planned_items: d.planned_items.map((x, j) =>
                j === index ? adjust(x, v - i.quantity) : x,
              ),
            })
          }
        />
      )}
      {(editable || saved) && (
        <Action
          quiet
          title={a.checkProduct}
          label={a.checkProduct + ', ' + name}
          onPress={() => m.navigation.navigate('ProductDetail', { productId: i.product_id })}
        />
      )}
    </Panel>
  );
}

function Items({
  m,
  saved = false,
  editable = false,
}: {
  m: Controller;
  saved?: boolean;
  editable?: boolean;
}) {
  const { a, b, money, tier, number, language } = useCopy(),
    d = saved ? m.plan! : m.draft!;
  const total = estimate(d.planned_items);
  return (
    <>
      <Label kind="title">{tier(d.tier)}</Label>
      <Label>
        {[
          b.guestsUnit.replace('{count}', number(d.guest_count)),
          getLocalizedSpaceLabel(d.space_size, b),
          localizeCity(d.city, language) || b.allCities,
        ].join(' · ')}
      </Label>
      {d.planned_items.map((item, index) => (
        <ItemRow key={index} {...{ m, item, index, editable, saved }} />
      ))}
      {total !== null && (
        <Label bold>
          {a.estimated} · {money(total)}
        </Label>
      )}
      {!!d.budget_npr && total !== null && (
        <Label>{total <= Number(d.budget_npr) ? b.withinBudget : b.overBudget}</Label>
      )}
      <Label>{a.pricing}</Label>
    </>
  );
}

export function Packages({ m }: { m: Controller }) {
  const { a, b, ne, language, money, number, tier } = useCopy(),
    p = m.plan!,
    d = m.draft!,
    data = m.choices;
  const patch = edits(p, d, true);
  if (m.page === 'configure') return <Configure m={m} />;
  if (m.page === 'review')
    return (
      <>
        <Label kind="heading">{a.reviewPackage}</Label>
        <Items m={m} />
        <Changes m={m} patch={patch} />
        <Action
          primary
          disabled={!Object.keys(patch).length}
          title={a.savePackage}
          onPress={() => m.patch(patch, 'supplies')}
        />
      </>
    );
  return (
    <>
      <Label kind="heading">{data ? a.tiers : a.breakdown}</Label>
      {data?.packages.map((pack) => {
        const items = pack.tier === d.tier ? d.planned_items : m.versions[pack.tier] || pack.items;
        const total = estimate(items);
        const text = [
          tier(pack.tier) + ' · ' + money(total),
          pack.recommended && b.recommendedBadge,
          (ne && pack.summary_ne) || pack.summary_en,
          b.tierItemsCount
            .replace('{count}', number(items.length))
            .replace('{units}', number(items.reduce((sum, i) => sum + i.quantity, 0))),
          !!d.budget_npr &&
            total !== null &&
            (total <= Number(d.budget_npr) ? b.withinBudget : b.overBudget),
        ]
          .filter(Boolean)
          .join('\n');
        return (
          <Action
            key={pack.tier}
            title={text}
            selected={pack.tier === d.tier}
            onPress={() => m.select(pack.tier)}
          />
        );
      })}
      {!!data?.ai_advice?.[language] && (
        <Disclosure title={a.tips}>
          <Label>{data.ai_advice[language]}</Label>
        </Disclosure>
      )}
      {data && <Label>{a.stock}</Label>}
      <Items m={m} editable />
      <Action
        primary
        title={a.reviewPackage}
        onPress={() => (validScale(d) ? m.go('review') : m.go('configure'))}
      />
      <Action title={a.customize} onPress={() => m.enter('configure')} />
    </>
  );
}

export function Supplies({ m }: { m: Controller }) {
  const { a, b } = useCopy(),
    p = m.plan!;
  const s = p.milestones.find((x) => x.key === 'order_package')!;
  return (
    <>
      <Label kind="heading">{a.order_package}</Label>
      {s.review_required && (
        <Panel tone="warn">
          <Label>{s.review_reason === 'scope_changed' ? a.again : a.legacy}</Label>
        </Panel>
      )}
      {s.applicable ? (
        <>
          <Label>{a.supplyHint}</Label>
          <Action
            icon="check"
            title={s.completed ? a.supplyNo : a.supplyYes}
            onPress={() => m.patch({ supplies_state: s.completed ? 'pending' : 'ready' })}
          />
          {s.review_required && (
            <Action quiet title={a.supplyNo} onPress={() => m.patch({ supplies_state: 'pending' })} />
          )}
          <Action
            primary={!p.planned_items.length}
            icon="package"
            title={a.customize}
            onPress={() => m.enter('configure')}
          />
          {!!p.planned_items.length && (
            <>
              <Label kind="title">{a.savedPackage}</Label>
              <Action title={b.itemsTitle} onPress={() => m.go('tiers')} />
              <Items m={m} saved />
              {m.canBuy && (
                <>
                  <Panel>
                    <Label>{a.cartInfo}</Label>
                    {m.unknown && m.message !== a.cartUnknown && <Label bold>{a.cartUnknown}</Label>}
                    {m.cart ? (
                      <Action
                        primary={!m.purchaseBlocked}
                        icon="cart"
                        title={a.reviewShops}
                        onPress={m.reviewItems}
                      />
                    ) : (
                      <>
                        <Label>{a.cartReadFailed}</Label>
                        <Action title={a.retry} onPress={m.refresh} />
                      </>
                    )}
                    <Action
                      primary={m.purchaseBlocked}
                      title={m.purchaseBlocked ? a.checkPurchase : b.viewCartAction}
                      onPress={() => m.navigation.navigate('Cart')}
                    />
                  </Panel>
                </>
              )}
            </>
          )}
        </>
      ) : (
        <Label>{a.omitted}</Label>
      )}
      <Applicability m={m} />
    </>
  );
}

export function CartReview({ m }: { m: Controller }) {
  const { a, ne, language, number } = useCopy();
  if (!m.shopReview || !m.plan) return null;
  const { lines } = m.shopReview;
  return (
    <>
      <Label kind="heading">{a.reviewShops}</Label>
      <Label>{a.reviewLimit}</Label>
      {m.merchantChanged && (
        <Panel tone="warn">
          <Label bold>{a.merchantChanged}</Label>
        </Panel>
      )}
      {lines.map((line) => {
        const saved = m.plan!.planned_items.find((i) => i.product_id === line.product_id)!;
        const changed =
          line.available &&
          shopDiffers(saved, {
            id: line.product_id,
            shop_name: line.shop_name!,
            shop_city: line.shop_city!,
          });
        const name = line.available
          ? (ne && line.name_ne) || line.name
          : (ne && saved.name_ne) || saved.name || a.order_package;
        return (
          <Panel key={line.product_id} tone={changed || !line.available ? 'warn' : 'normal'}>
            <Label bold>{name}</Label>
            {changed && (
              <>
                <Label bold>{a.shopChanged}</Label>
                <Label>
                  {[a.savedShop, saved.shop_name, localizeCity(saved.shop_city, language)]
                    .filter(Boolean)
                    .join(' · ')}
                </Label>
              </>
            )}
            {line.available ? (
              <Label bold>
                {[a.currentShop, line.shop_name, localizeCity(line.shop_city, language)]
                  .filter(Boolean)
                  .join(' · ')}
                {'\n'}
                {a.sellerCode} · {line.merchant_reference}
              </Label>
            ) : (
              <Label bold>{a.unavailable}</Label>
            )}
            <Label>
              {a.requestedQty} · {number(line.requested_quantity)} · {a.inCart} ·{' '}
              {number(line.previous_quantity)}
            </Label>
            <Label bold>
              {a.upTo} · {number(line.added_quantity)}
            </Label>
            {line.covered_quantity < line.requested_quantity && (
              <Label>
                {a.short} · {number(line.requested_quantity - line.covered_quantity)}
              </Label>
            )}
          </Panel>
        );
      })}
      <Action
        primary
        title={lines.some((l) => l.added_quantity > 0) ? a.confirmShop : a.confirmZero}
        onPress={m.importItems}
      />
      <Action quiet title={a.cancel} onPress={() => m.go('supplies')} />
    </>
  );
}

export function CartResult({ m }: { m: Controller }) {
  const { a, b, ne, language, money, number } = useCopy(),
    { response: r, plan } = m.result!;
  const totals = importSummary(plan, r);
  const changed = r.cart.items.filter((line) =>
    plan.planned_items.some(
      (i) =>
        i.product_id === line.product &&
        line.product_detail.id === line.product &&
        shopDiffers(i, line.product_detail),
    ),
  );
  const name = (id: number, fallback: string) => {
    const saved = plan.planned_items.find((i) => i.product_id === id);
    const hidden = r.lines.some(
      (l) => l.product_id === id && ['missing', 'unavailable'].includes(l.reason),
    );
    return (ne && saved?.name_ne) || (hidden ? saved?.name || a.order_package : fallback);
  };
  return (
    <>
      <Label kind="heading">{a[r.outcome]}</Label>
      <Label>{a.importRecord}</Label>
      {m.cart && r.cart.cart_revision !== m.cart.cart_revision && <Label bold>{a.cartLater}</Label>}
      {!!changed.length && (
        <Panel tone="warn">
          <Label bold>{a.shopChanged}</Label>
          {changed.map(({ product_detail: item }) => (
            <Label key={item.id}>
              {name(item.id, item.name_en)} · {item.shop_name} · {localizeCity(item.shop_city, language)}
            </Label>
          ))}
        </Panel>
      )}
      <Panel tone={r.total_units_shortfall ? 'warn' : 'good'}>
        <Label kind="subtitle">
          {a.added} · {number(r.total_units_added)} {a.short} · {number(r.total_units_shortfall)}
        </Label>
        {r.lines
          .filter((l) => l.shortfall_quantity)
          .map((l) => (
            <Label key={l.product_id}>
              {name(l.product_id, l.name)} × {number(l.shortfall_quantity)} · {a[l.reason]}
            </Label>
          ))}
      </Panel>
      <Label>
        {a.requestedQty} · {number(r.total_units_requested)} {a.previous} · {number(totals.previous)}{' '}
        {a.covered} · {number(totals.covered)}
      </Label>
      <Disclosure title={a.details}>
        {r.lines.map((l) => (
          <Panel key={l.product_id}>
            <Label bold>{name(l.product_id, l.name)}</Label>
            {!!l.shop_name && (
              <Label>
                {l.shop_name} · {localizeCity(l.shop_city, language)}
                  {'\n'}
                  {a.sellerCode} · {l.merchant_reference}
              </Label>
            )}
            <Label>
              {a.requestedQty} · {number(l.requested_quantity)}
            </Label>
            <Label>
              {a.previous} · {number(l.previous_quantity)}
            </Label>
            <Label>
              {a.added} · {number(l.added_quantity)}
            </Label>
            <Label>
              {a.covered} · {number(l.covered_quantity)}
            </Label>
            <Label>
              {a.short} · {number(l.shortfall_quantity)}
            </Label>
          </Panel>
        ))}
      </Disclosure>
      {totals.fullValue !== null && (
        <Panel>
          <Label>
            {a.estimated} · {money(totals.fullValue)}
          </Label>
          <Label>
            {a.coveredValue} · {money(totals.coveredValue)}
          </Label>
          <Label>
            {a.addedValue} · {money(totals.addedValue)}
          </Label>
          <Label>{a.pricing}</Label>
        </Panel>
      )}
      {r.total_units_shortfall > 0 && (
        <Action title={a.reviewShops} onPress={() => m.enter('supplies')} />
      )}
      <Action
        primary
        icon="cart"
        title={b.viewCartAction}
        onPress={() => m.navigation.navigate('Cart')}
      />
    </>
  );
}
