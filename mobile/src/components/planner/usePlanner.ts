import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../navigation/AppNavigator';
import type { CartResponse, CelebrationPackagesResponse, FestivalSummary } from '../../types/api';
import { useAuth } from '../../context/AuthContext';
import { useKathmanduToday } from '../../hooks/useKathmanduToday';
import { isAuthSessionCurrent } from '../../services/apiClient';
import * as plans from '../../services/festivalService';
import { generateCelebrationPackages } from '../../services/aiService';
import { getProductDetail } from '../../services/marketplaceService';
import { getCart } from '../../services/orderService';
import { localizeCity } from '../../utils/marketplaceUtils';
import { canShop } from '../../utils/shopping';
import { getDefaultFutureIsoDate } from '../../utils/plannerUtils';
import { ownedPlans } from './Entries';
import { useCopy } from './controls';
import {
  Plan,
  Patch,
  Page,
  Result,
  Draft,
  Preference,
  checkedPlan,
  canLinkBooking,
  initialDraft,
  edits,
  matching,
  preferences,
  bsTarget,
  rebase,
  validDate,
  validScale,
  shopDiffers,
  importSummary,
  quantities,
} from './model';

export type Props = NativeStackScreenProps<AppStackParamList, 'CelebrationPlanner'>;
const packagePages: Page[] = ['configure', 'tiers', 'review'];
export type Controller = ReturnType<typeof usePlanner>;

export function usePlanner({ navigation, route }: Props) {
  const params = route.params || {};
  const { authSession: session, user } = useAuth();
  const { a, language } = useCopy();
  const today = useKathmanduToday();
  const [page, setPage] = useState<Page>('home');
  const [plan, setPlan] = useState<Plan>();
  const [rows, setRows] = useState<Plan[]>();
  const [selectedFestival, setSelectedFestival] = useState<FestivalSummary>();
  const [draft, setDraft] = useState<Draft>();
  const [choices, setChoices] = useState<CelebrationPackagesResponse>();
  const [versions, setVersions] = useState<Partial<Record<Plan['tier'], Plan['planned_items']>>>({});
  const [name, setName] = useState('');
  const [iso, setDate] = useState(() => params.occasion?.date_start || getDefaultFutureIsoDate());
  const [lead, setLead] = useState<Preference>('deciding');
  const [supplies, setSupplies] = useState<Preference>('deciding');
  const [busy, setBusy] = useState(true);
  const [removed, setRemoved] = useState(false);
  const [stale, setStale] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<{ response: Result; plan: Plan }>();
  const [cart, setCart] = useState<CartResponse>();
  const [shopReview, setShopReview] = useState<{ key: string; details: string[] }>();
  const [unknown, setUnknown] = useState(false);
  const [conflictPage, setConflictPage] = useState<Page>('edit');
  const [duplicates, setDuplicates] = useState<Plan[]>();
  const [allCities, setAllCities] = useState(false);
  const city = user?.city?.trim() || '';
  const longCity = Array.from(city).length > 80;
  // A PATCH can advance the version before React commits its returned state.
  const minimumVersion = useRef(0);
  const currentId = useRef(params.trackedId);
  const suggested = useRef<{ key: string; request: Promise<CelebrationPackagesResponse> } | undefined>(
    undefined,
  );
  const active = useRef(false),
    running = useRef(false),
    epoch = useRef(0),
    needsRefresh = useRef(false);
  const canBuy = canShop(user?.role);
  const isList = !currentId.current && !params.festivalId && !params.ritualId && !params.custom;
  const matches = matching(rows || [], params.festivalId, params.ritualId);
  const update = (v: Partial<Draft>) => setDraft((old) => old && { ...old, ...v });
  const notify = setMessage;
  const canChooseBooking = user?.role === 'customer' && !!plan && canLinkBooking(plan);
  const go = (to: Page) => {
    setShopReview(undefined);
    setPage(to);
    setMessage('');
    setDuplicates(undefined);
  };
  const open = (id: number) => navigation.push('CelebrationPlanner', { trackedId: id });
  const current = () => active.current && navigation.isFocused() && isAuthSessionCurrent(session);
  const generation = epoch.current;
  const allowed = () =>
    current() && !removed && !running.current && !stale && !busy && epoch.current === generation;
  const latest = useRef(() => {});
  // All plan operations share one synchronous gate. Refresh requests during a write
  // are coalesced into a read, never into a replay of the user's action.
  async function run(fn: (valid: () => boolean) => Promise<void>, read = false) {
    if (!current() || removed) return;
    if (running.current) {
      if (read) needsRefresh.current = true;
      return;
    }
    if (!read && !allowed()) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    const token = ++epoch.current;
    const valid = () => current() && epoch.current === token;
    try {
      await fn(valid);
    } catch {
      if (valid()) setStale(true);
    } finally {
      running.current = false;
      if (current()) {
        setBusy(false);
        if (needsRefresh.current) {
          needsRefresh.current = false;
          setTimeout(() => latest.current(), 0);
        }
      }
    }
  }

  function adopt(p: Plan, reset = false) {
    if (p.readiness_version < minimumVersion.current) throw new Error('Stale plan');
    if (page === 'bookings' && (p.readiness_version !== plan?.readiness_version || !canLinkBooking(p))) {
      setPage('lead');
    }
    minimumVersion.current = p.readiness_version;
    if (plan && draft && !reset && p.readiness_version !== plan.readiness_version) {
      const editing = page === 'conflict' ? conflictPage : page;
      const packageEdit = packagePages.includes(editing);
      if ((packageEdit || editing === 'edit') && Object.keys(edits(plan, draft, packageEdit)).length) {
        setDraft(rebase(plan, draft, p));
        setConflictPage(editing);
        setPage('conflict');
        setChoices(undefined);
        setVersions({});
      } else {
        setDraft(initialDraft(p));
        if (packageEdit) {
          setPage('configure');
          setChoices(undefined);
          setVersions({});
        }
      }
      notify(a.conflict);
    } else if (!plan || reset || !draft) setDraft(initialDraft(p));
    setPlan(p);
    setStale(false);
  }
  async function reload(valid: () => boolean, reset = false) {
    const id = currentId.current;
    if (id) {
      const p = checkedPlan(await plans.fetchTrackedCelebrationDetail(id, session), id);
      if (valid()) adopt(p, reset);
    } else {
      const list = await ownedPlans(session);
      if (valid()) {
        setRows(list);
        setStale(false);
      }
    }
  }
  async function cartRead(valid: () => boolean) {
    try {
      const value = await getCart(session);
      if (!value?.cart_revision || !Array.isArray(value.items)) throw new Error();
      if (valid()) setCart(value);
      return value;
    } catch {
      if (valid()) setCart(undefined);
      return undefined;
    }
  }
  const refresh = () =>
    run(async (valid) => {
      setShopReview(undefined);
      await reload(valid);
      if (valid() && canBuy && (page === 'supplies' || page === 'result' || unknown))
        await cartRead(valid);
    }, true);
  latest.current = refresh;
  useFocusEffect(
    useCallback(() => {
      active.current = true;
      latest.current();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') latest.current();
      });
      return () => {
        active.current = false;
        epoch.current++;
        sub.remove();
      };
    }, [session, today]),
  );

  function create() {
    if (!rows || (!params.custom && matches.length)) return;
    if (longCity && !allCities) return notify(a.cityLimit);
    if (!validDate(iso, params.festivalId) || (params.custom && !name.trim())) return notify(a.invalid);
    return run(async (valid) => {
      const list = await ownedPlans(session);
      if (!valid()) return;
      setRows(list);
      const existing = params.custom
        ? list.filter(
            (p) =>
              !p.festival &&
              !p.life_ritual &&
              p.custom_title.trim() === name.trim() &&
              p.target_date_ad === iso,
          )
        : matching(list, params.festivalId, params.ritualId);
      if (existing.length) {
        if (params.custom) setDuplicates(existing);
        return;
      }
      try {
        const saved = checkedPlan(
          await plans.createTrackedCelebration(
            {
              festival: params.festivalId,
              life_ritual: params.ritualId,
              custom_title: name.trim(),
              target_date_ad: iso,
              target_date_bs: bsTarget(iso),
              city: allCities ? '' : city,
              ...preferences(lead, supplies),
            },
            session,
          ),
        );
        if (!valid()) return;
        if (
          (params.festivalId && params.festivalId !== saved.festival) ||
          (params.ritualId && params.ritualId !== saved.life_ritual)
        )
          throw new Error();
        currentId.current = saved.id;
        adopt(saved, true);
        notify(a.saved);
      } catch {
        if (!valid()) return;
        notify(a.failed);
      }
      await reload(valid, true);
    });
  }

  function patch(changes: Patch, destination: Page = page) {
    if (!plan) return;
    if (changes.ceremony_booking_id != null && (page !== 'bookings' || !canChooseBooking)) return;
    return run(async (valid) => {
      try {
        const saved = checkedPlan(
          await plans.updateTrackedCelebration(plan.id, changes, plan.readiness_version, session),
          plan.id,
        );
        if (!valid()) return;
        adopt(saved, true);
        go(destination);
        notify(a.saved);
        setChoices(undefined);
        setVersions({});
      } catch (error) {
        if (!valid()) return;
        const response = (error as { response?: { status: number; data?: { code?: string } } }).response;
        const code = response?.data?.code;
        if (code === 'readiness_version_changed') minimumVersion.current = plan.readiness_version + 1;
        await reload(valid);
        if (!valid()) return;
        if (code === 'festival_already_tracked' || code === 'multiple_saved_plans') {
          const list = await ownedPlans(session);
          if (valid()) setDuplicates(matching(list, changes.festival ?? plan.festival ?? undefined));
        } else if (
          (changes.ceremony_booking_id && response?.status === 400) ||
          code === 'ceremony_booking_already_linked'
        )
          notify(a.bookingRejected);
        else notify(response?.status === 409 ? a.conflict : a.failed);
        return;
      }
      await reload(valid, true);
      if (valid() && destination === 'supplies' && canBuy) await cartRead(valid);
    });
  }
  function remove() {
    if (!plan) return;
    return run(async (valid) => {
      const check = checkedPlan(await plans.fetchTrackedCelebrationDetail(plan.id, session), plan.id);
      if (!valid()) return;
      if (check.readiness_version !== plan.readiness_version) {
        adopt(check);
        return;
      }
      await plans.deleteTrackedCelebration(plan.id, session);
      if (valid()) {
        setPage('home');
        setRemoved(true);
      }
    });
  }
  // Request the initial suggestion only inside the optional package journey.
  // Match every input before consuming it, including the UI language and saved version.
  function suggestions(p: Plan, d: Draft) {
    const payload = {
      festival_id: p.festival ?? undefined,
      life_ritual_id: p.life_ritual ?? undefined,
      guest_count: Number(d.guest_count),
      space_size: d.space_size,
      city: d.city,
      budget_npr: d.budget_npr ? Number(d.budget_npr) : null,
      language,
    };
    const key = JSON.stringify([p.id, p.readiness_version, payload]);
    if (suggested.current?.key !== key) {
      const request = generateCelebrationPackages(payload, session);
      suggested.current = { key, request };
      request.catch(() => {
        if (suggested.current?.request === request) suggested.current = undefined;
      });
    }
    return suggested.current.request;
  }
  function calculate() {
    if (!plan || !draft) return;
    if (!validScale(draft)) return notify(a.scaleError);
    return run(async (valid) => {
      try {
        const data = await suggestions(plan, draft);
        suggested.current = undefined;
        if (!valid()) return;
        const tiers = data.packages.filter((t) => t.items.length);
        const selected =
          tiers.find((t) => t.tier === draft.tier) || tiers.find((t) => t.recommended) || tiers[0];
        if (!selected) throw new Error();
        setChoices({ ...data, packages: tiers });
        // A previous calculation can describe different guests, venue, city or budget.
        // Reuse manual quantities only for the scale that produced those items.
        const sameScale = (input: Plan | CelebrationPackagesResponse['inputs']) =>
          Number(draft.guest_count) === input.guest_count &&
          draft.space_size === input.space_size &&
          draft.city === input.city &&
          Number(draft.budget_npr) === Number(input.budget_npr);
        const savedItems = sameScale(plan) && plan.tier === selected.tier ? plan.planned_items : [];
        const preserved = quantities(
          draft.tier === selected.tier && sameScale(choices?.inputs ?? plan)
            ? draft.planned_items
            : savedItems,
        );
        const items = selected.items.map((i) => {
          const quantity = preserved.get(i.product_id);
          return quantity
            ? { ...i, quantity, line_total: Math.round(i.unit_price * quantity * 100) / 100 }
            : i;
        });
        setVersions({});
        update({ tier: selected.tier, planned_items: items });
        go('tiers');
      } catch {
        if (valid()) notify(a.calculateError);
      }
    });
  }
  function select(tier: Plan['tier']) {
    if (!draft || tier === draft.tier) return;
    const items = versions[tier] || choices?.packages.find((t) => t.tier === tier)?.items;
    if (items) {
      setVersions({ ...versions, [draft.tier]: draft.planned_items });
      update({ tier, planned_items: items });
    }
  }
  function importItems() {
    if (!plan || !canBuy || !cart || !plan.planned_items.length) return;
    return run(async (valid) => {
      const before = await cartRead(valid);
      if (!valid()) return;
      if (!before || cart.cart_revision !== before.cart_revision) {
        setShopReview(undefined);
        notify(a.cartChanged);
        return;
      }
      // Compare each saved shop with the fresh cart, or the public listing for
      // products absent from it. Bound concurrent reads for large legacy plans.
      const items = plan.planned_items.filter((i) => i.shop_name || i.shop_city);
      const products = new Map(before.items.map((line) => [line.product, line.product_detail]));
      const missing = [...new Set(items.map((i) => i.product_id))].filter((id) => !products.has(id));
      try {
        for (let n = 0; n < missing.length; n += 4) {
          await Promise.all(
            missing.slice(n, n + 4).map(async (id) => {
              try {
                products.set(id, await getProductDetail(id));
              } catch (error) {
                // B1 still accepts missing/unlisted lines and reports their shortage.
                if ((error as { response?: { status: number } }).response?.status !== 404) throw error;
              }
            }),
          );
          if (!valid()) return;
        }
        const changes = items.flatMap((i) => {
          const current = products.get(i.product_id);
          if (!current || !shopDiffers(i, current)) return [];
          const name = (language === 'ne' && current.name_ne) || current.name_en;
          const saved = [i.shop_name, localizeCity(i.shop_city, language)].filter(Boolean).join(' · ');
          const live = [current.shop_name, localizeCity(current.shop_city, language)]
            .filter(Boolean)
            .join(' · ');
          return [
            {
              id: current.id,
              shop: current.shop,
              city: current.shop_city,
              text: [name, a.savedShop + ' · ' + saved, a.currentShop + ' · ' + live].join('\n'),
            },
          ];
        });
        const key = JSON.stringify([plan.id, plan.readiness_version, before.cart_revision, changes]);
        // A previously reviewed difference can disappear (including a removed
        // listing). The action for the old shop must never authorize that change.
        if (shopReview ? shopReview.key !== key : changes.length > 0) {
          setShopReview(
            changes.length ? { key, details: changes.map((change) => change.text) } : undefined,
          );
          notify(changes.length ? a.shopChanged : a.reviewExpired);
          return;
        }
        setShopReview(undefined);
      } catch {
        if (valid()) {
          setShopReview(undefined);
          notify(a.shopCheckFailed);
        }
        return;
      }
      try {
        const response = await plans.addTrackedPackageToCart(plan.id, plan.readiness_version, session);
        importSummary(plan, response);
        if (!valid()) return;
        setCart(response.cart);
        setUnknown(false);
        setResult({ response, plan });
        go('result');
      } catch (error) {
        if (!valid()) return;
        if ((error as { response?: { status: number } }).response?.status === 409) {
          minimumVersion.current = plan.readiness_version + 1;
          notify(a.conflict);
        } else {
          setUnknown(true);
          notify(a.cartUnknown);
          await cartRead(valid);
        }
      }
      if (valid()) await reload(valid);
    });
  }
  function enter(dest: Page) {
    if (!allowed() || (dest === 'bookings' && !canChooseBooking)) return;
    go(dest);
    if (dest === 'configure' && plan && draft && validScale(draft)) void suggestions(plan, draft);
    if (dest === 'supplies' && canBuy)
      void run(async (valid) => {
        await cartRead(valid);
      });
  }
  return {
    a,
    removed,
    plan,
    page,
    go,
    enter,
    selectedFestival,
    setSelectedFestival,
    draft,
    update,
    choices,
    versions,
    select,
    calculate,
    result,
    cart,
    unknown,
    shopReview,
    importItems,
    canBuy,
    canChooseBooking,
    busy,
    stale,
    message,
    refresh,
    patch,
    remove,
    open,
    allowed,
    rows,
    matches,
    isList,
    duplicates,
    setDuplicates,
    conflictPage,
    reset: () => {
      setSelectedFestival(undefined);
      if (plan) setDraft(initialDraft(plan));
      setChoices(undefined);
      setVersions({});
    },
    preview: {
      name: params.custom
        ? name
        : (language === 'ne' ? params.occasion?.name_ne : params.occasion?.name_en) ||
          params.occasion?.name_en ||
          '',
      iso,
      slug: params.festivalId ? params.occasion?.slug : undefined,
      custom: !!params.custom,
      lead,
      supplies,
      setName,
      setDate,
      setLead,
      setSupplies,
      longCity,
      allCities,
      setAllCities,
      save: create,
    },
    navigation,
    user,
    notify,
  };
}
