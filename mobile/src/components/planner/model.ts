import type {
  TrackedCelebration as Plan,
  TrackedCelebrationPayload as Patch,
  PreparationKey,
  Product,
  PackageReview,
  CartResponse,
  PanditBookingSummary,
  SmartPackageItem as Item,
  AddTrackedPackageToCartResponse as Result,
} from '../../types/api';
import { adToBs, getKathmanduTodayIso, isCivilDate } from '../../utils/bsCalendar';

export type { Plan, Patch, Item, Result };
export type Preference = 'needed' | 'excluded' | 'deciding';
export type Page =
  | 'home'
  | 'edit'
  | 'lead'
  | 'bookings'
  | 'supplies'
  | 'cartReview'
  | 'final'
  | 'configure'
  | 'tiers'
  | 'review'
  | 'result'
  | 'conflict';
export const pages = {
  plan_scale: 'edit',
  book_pandit: 'lead',
  order_package: 'supplies',
  final_fresh_check: 'final',
} as const;
const id = (value: number) => Number.isSafeInteger(value) && value > 0;
const integer = (value: number) => Number.isSafeInteger(value) && value >= 0;

export function checkedPlan(p: Plan, expected?: number) {
  if (
    !p ||
    !id(p.id) ||
    (expected !== undefined && p.id !== expected) ||
    !id(p.readiness_version) ||
    !integer(p.completed_steps) ||
    !integer(p.applicable_steps) ||
    p.applicable_steps < 2 ||
    p.applicable_steps > 4 ||
    p.completed_steps > p.applicable_steps ||
    !integer(p.readiness_percent) ||
    p.readiness_percent > 100 ||
    !Array.isArray(p.milestones) ||
    p.milestones.length !== 4 ||
    !Object.keys(pages).every((key) =>
      p.milestones.some(
        (s) => s.key === key && typeof s.completed === 'boolean' && typeof s.applicable === 'boolean',
      ),
    ) ||
    !['ready', 'pending', 'not_required', 'review_required'].includes(p.supplies_state) ||
    typeof p.ceremony_lead_not_required !== 'boolean' ||
    (p.ceremony_booking_id !== null && !id(p.ceremony_booking_id))
  )
    throw new Error('Invalid preparation response');
  // Historical JSON is untrusted, including descriptions, URLs and prices.
  const items = Array.isArray(p.planned_items)
    ? p.planned_items.flatMap((i) => {
        if (
          !i ||
          !/^\d+$/.test(String(i.product_id)) ||
          !/^\d+$/.test(String(i.quantity ?? 1)) ||
          !id(Number(i.product_id)) ||
          !id(Number(i.quantity ?? 1))
        )
          return [];
        const text = (v: unknown) => (typeof v === 'string' ? v : '');
        return [
          {
            ...i,
            product_id: Number(i.product_id),
            quantity: Number(i.quantity ?? 1),
            name: text(i.name),
            name_ne: text(i.name_ne),
            shop_name: text(i.shop_name),
            shop_city: text(i.shop_city),
            reason_en: text(i.reason_en),
            reason_ne: text(i.reason_ne),
            unit: text(i.unit),
            image_url: undefined,
          },
        ];
      })
    : [];
  return { ...p, planned_items: items };
}

export function matching(rows: Plan[], festival?: number, ritual?: number) {
  return rows.filter((p) =>
    festival ? p.festival === festival : ritual ? p.life_ritual === ritual : true,
  );
}

export function preferences(lead: Preference, supplies: Preference): Patch {
  // Also fences a create racing the B1 single-festival upsert. No version on POST.
  return {
    ceremony_lead_not_required: lead === 'excluded',
    supplies_state: supplies === 'excluded' ? 'not_required' : 'pending',
  };
}

export function nextStep(p?: Plan) {
  return p?.milestones.find((s) => s.applicable && (!s.completed || s.review_required))?.key;
}

export function canLinkBooking(p: Plan) {
  // An unavailable link can have a redacted ID. Require explicit removal first.
  const lead = p.milestones.find((step) => step.key === 'book_pandit');
  return (
    !!lead?.applicable &&
    !p.ceremony_lead_not_required &&
    p.ceremony_booking_id === null &&
    p.ceremony_booking_state === null &&
    lead.review_reason !== 'legacy_booking_unverified'
  );
}

export function compatible(b: PanditBookingSummary, p: Plan, owner: number) {
  const start = Date.parse(b.scheduled_start_at || '');
  return (
    id(b.id) &&
    b.customer === owner &&
    b.booking_type === 'ceremony' &&
    start < Date.parse(b.scheduled_end_at || '') &&
    getKathmanduTodayIso(start) === p.target_date_ad &&
    (!b.festival || b.festival === p.festival) &&
    (!b.life_ritual || b.life_ritual === p.life_ritual)
  );
}

export function bsTarget(iso: string) {
  try {
    return adToBs(iso).iso;
  } catch {
    return '';
  }
}

export function quantities(items: Item[]) {
  const result = new Map<number, number>();
  for (const i of items) result.set(i.product_id, (result.get(i.product_id) ?? 0) + i.quantity);
  return result;
}

function basis(items: Item[]) {
  return JSON.stringify([...quantities(items)].sort(([a], [b]) => a - b));
}

const identity = (p: Pick<Plan, 'festival' | 'life_ritual' | 'custom_title'>) =>
  p.festival || p.life_ritual ? '' : p.custom_title.trim().replace(/\s+/g, ' ').toLowerCase();

export function affected(p: Plan, patch: Patch): PreparationKey[] {
  const d = { ...p, ...patch };
  const event =
    p.festival !== d.festival ||
    p.life_ritual !== d.life_ritual ||
    identity(p) !== identity(d) ||
    p.target_date_ad !== d.target_date_ad;
  const list = event || d.tier !== p.tier || basis(p.planned_items) !== basis(d.planned_items);
  const applicability =
    d.ceremony_lead_not_required !== p.ceremony_lead_not_required ||
    (d.supplies_state === 'not_required') !== (p.supplies_state === 'not_required');
  const steps: PreparationKey[] = [];
  if (event && (p.ceremony_booking_state || p.priest_arranged || p.ceremony_lead_not_required))
    steps.push('book_pandit');
  if (list && ['ready', 'not_required'].includes(p.supplies_state)) steps.push('order_package');
  if ((list || applicability) && p.final_check_done) steps.push('final_fresh_check');
  return steps;
}

export function initialDraft(p: Plan) {
  return {
    festival: p.festival,
    life_ritual: p.life_ritual,
    custom_title: p.custom_title,
    target_date_ad: p.target_date_ad,
    notes: p.notes,
    guest_count: String(p.guest_count),
    city: p.city,
    space_size: p.space_size,
    budget_npr: p.budget_npr || '',
    tier: p.tier,
    planned_items: p.planned_items,
  };
}
export type Draft = ReturnType<typeof initialDraft>;

export function edits(p: Plan, d: Draft, packageOnly: boolean): Patch {
  const base = initialDraft(p);
  const patch: Patch = {};
  if (packageOnly) {
    if (d.guest_count !== base.guest_count) patch.guest_count = Number(d.guest_count);
    if (d.space_size !== base.space_size) patch.space_size = d.space_size;
    if (d.city !== base.city) patch.city = d.city;
    if (d.budget_npr !== base.budget_npr) patch.budget_npr = d.budget_npr || null;
    if (d.tier !== base.tier) patch.tier = d.tier;
    if (JSON.stringify(d.planned_items) !== JSON.stringify(base.planned_items))
      patch.planned_items = d.planned_items;
  } else {
    if (d.festival !== base.festival || d.life_ritual !== base.life_ritual) {
      patch.festival = d.festival;
      patch.life_ritual = d.life_ritual;
    }
    if (d.target_date_ad !== base.target_date_ad || patch.festival !== undefined) {
      patch.target_date_ad = d.target_date_ad;
      patch.target_date_bs = bsTarget(d.target_date_ad);
    }
    if (d.custom_title !== base.custom_title) patch.custom_title = d.custom_title.trim();
    if (d.notes !== base.notes) patch.notes = d.notes;
  }
  return patch;
}

// Advance the comparison base on every successful reload. Preserve only local edits.
export function rebase(old: Plan, d: Draft, latest: Plan) {
  const base = initialDraft(old),
    next = initialDraft(latest);
  for (const k of Object.keys(base) as (keyof Draft)[]) {
    if (JSON.stringify(base[k]) !== JSON.stringify(d[k])) Object.assign(next, { [k]: d[k] });
  }
  // Preserve remote quantities on untouched products. A different product
  // list is compared as a whole on the conflict screen.
  const byProduct = (items: Item[]) => new Map(items.map((i) => [i.product_id, i]));
  const originals = byProduct(base.planned_items),
    edited = byProduct(d.planned_items);
  if (
    originals.size === base.planned_items.length &&
    edited.size === d.planned_items.length &&
    originals.size === edited.size &&
    [...originals.keys()].every((k) => edited.has(k)) &&
    latest.planned_items.length === originals.size &&
    byProduct(latest.planned_items).size === originals.size &&
    latest.planned_items.every((i) => edited.has(i.product_id))
  ) {
    next.planned_items = latest.planned_items.map((i) => {
      const local = edited.get(i.product_id)!;
      return local.quantity === originals.get(i.product_id)!.quantity
        ? i
        : {
            ...i,
            quantity: local.quantity,
            line_total: estimate([{ ...i, quantity: local.quantity }]) ?? i.line_total,
          };
    });
  }
  if (d.festival !== base.festival || d.life_ritual !== base.life_ritual) {
    Object.assign(next, {
      festival: d.festival,
      life_ritual: d.life_ritual,
      custom_title: d.custom_title,
      target_date_ad: d.target_date_ad,
    });
  }
  return next;
}

export const ascii = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406));
export function validScale(d: Draft) {
  return (
    /^\d{1,3}$/.test(d.guest_count) &&
    Number(d.guest_count) >= 1 &&
    Number(d.guest_count) <= 500 &&
    (!d.budget_npr || (/^\d{1,8}(\.\d{1,2})?$/.test(d.budget_npr) && Number(d.budget_npr) >= 1))
  );
}
export function validDate(date: string, festival?: number | null) {
  return isCivilDate(date) && (!festival || !!bsTarget(date));
}

export function price(i: Item) {
  const n = i.unit_price;
  if (typeof n !== 'number' || !/^\d+(\.\d{1,2})?$/.test(String(n))) return null;
  const cents = Math.round(n * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}
export function estimate(items: Item[], count = (i: Item) => i.quantity) {
  if (!items.length) return null;
  let total = 0;
  for (const item of items) {
    const cents = price(item);
    if (cents === null) return null;
    total += cents * count(item);
  }
  return integer(total) ? total / 100 : null;
}

export function adjust(i: Item, delta: number) {
  // B1 can store larger quantities. Decrement one unit without truncating them.
  const quantity = Math.max(1, Math.min(Math.max(99, i.quantity), i.quantity + delta));
  return { ...i, quantity, line_total: estimate([{ ...i, quantity }]) ?? i.line_total };
}

// B1 saves a display snapshot. Only the live product and Cart have a shop ID.
export function shopDiffers(saved: Item, product: Pick<Product, 'id' | 'shop_name' | 'shop_city'>) {
  if (product.id !== saved.product_id) throw new Error('Unexpected product');
  return Boolean(
    (saved.shop_name && saved.shop_name.trim() !== product.shop_name.trim()) ||
    (saved.shop_city && saved.shop_city.trim() !== product.shop_city.trim()),
  );
}

export function guestStep(input: string, delta: -1 | 1) {
  if (!input) return delta === 1 ? '1' : '';
  if (!/^\d{1,3}$/.test(input)) return input;
  const value = Number(input);
  return value > 500 ? input : String(Math.min(500, Math.max(1, value + delta)));
}

// Display only a complete server review for this saved list and Cart read.
export function checkedReview(plan: Plan, cart: CartResponse, review: PackageReview) {
  const requested = quantities(plan.planned_items);
  if (
    review.tracked_celebration_id !== plan.id ||
    review.readiness_version !== plan.readiness_version ||
    review.cart_revision !== cart.cart_revision ||
    typeof review.review_proof !== 'string' ||
    !review.review_proof ||
    !Number.isFinite(Date.parse(review.expires_at)) ||
    !Array.isArray(review.lines) ||
    !review.lines.length
  )
    throw new Error('Invalid review');
  for (const l of review.lines) {
    if (
      !requested.has(l.product_id) ||
      requested.get(l.product_id) !== l.requested_quantity ||
      !integer(l.covered_quantity) ||
      l.covered_quantity > l.requested_quantity ||
      !integer(l.previous_quantity) ||
      l.previous_quantity !== (cart.items.find((i) => i.product === l.product_id)?.quantity ?? 0) ||
      l.added_quantity !== Math.max(0, l.covered_quantity - l.previous_quantity) ||
      typeof l.available !== 'boolean' ||
      (l.available
        ? !id(l.shop_id ?? 0) ||
          !/^[0-9A-F]{4}(-[0-9A-F]{4}){2}$/.test(l.merchant_reference ?? '') ||
          !l.shop_name ||
          !l.name ||
          ![l.shop_name, l.shop_city, l.name, l.name_ne ?? ''].every((v) => typeof v === 'string')
        : l.covered_quantity !== 0)
    )
      throw new Error('Invalid review line');
    requested.delete(l.product_id);
  }
  if (requested.size) throw new Error('Incomplete review');
  return review;
}

export function importSummary(p: Plan, r: Result) {
  const requested = quantities(p.planned_items);
  if (
    r.tracked_celebration_id !== p.id ||
    !r.lines.length ||
    !['none_added', 'full', 'partial', 'already_sufficient'].includes(r.outcome)
  )
    throw new Error('Unknown cart result');
  let previous = 0,
    covered = 0,
    added = 0,
    short = 0;
  for (const l of r.lines) {
    if (
      !requested.has(l.product_id) ||
      requested.get(l.product_id) !== l.requested_quantity ||
      ![l.previous_quantity, l.covered_quantity, l.shortfall_quantity, l.added_quantity].every(
        integer,
      ) ||
      l.requested_quantity !== l.covered_quantity + l.shortfall_quantity ||
      l.added_quantity !== Math.max(0, l.covered_quantity - l.previous_quantity)
    )
      throw new Error('Inconsistent cart line');
    requested.delete(l.product_id);
    previous += l.previous_quantity;
    covered += l.covered_quantity;
    added += l.added_quantity;
    short += l.shortfall_quantity;
  }
  if (
    requested.size ||
    added !== r.total_units_added ||
    short !== r.total_units_shortfall ||
    covered + short !== r.total_units_requested
  )
    throw new Error('Inconsistent cart totals');
  const known =
    p.planned_items.length === r.lines.length && r.lines.every((l) => l.reason !== 'missing');
  const amount = (key: 'added_quantity' | 'covered_quantity') =>
    known
      ? estimate(p.planned_items, (i) => r.lines.find((l) => l.product_id === i.product_id)![key])
      : null;
  return {
    previous,
    covered,
    fullValue: known ? estimate(p.planned_items) : null,
    addedValue: amount('added_quantity'),
    coveredValue: amount('covered_quantity'),
  };
}
