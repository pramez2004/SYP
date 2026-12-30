import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../navigation/AppNavigator';
import type {
  CartResponse,
  PackageReview,
  CelebrationPackagesResponse,
  FestivalSummary,
} from '../../types/api';
import { useAuth } from '../../context/AuthContext';
import { useKathmanduToday } from '../../hooks/useKathmanduToday';
import { isAuthSessionCurrent } from '../../services/apiClient';
import * as plans from '../../services/festivalService';
import { generateCelebrationPackages } from '../../services/aiService';
import { loadCheckoutJournal } from '../../utils/checkoutRecovery';
import { getCart } from '../../services/orderService';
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
  checkedReview,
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
  const [shopReview, setShopReview] = useState<PackageReview>();
  const [merchantChanged, setMerchantChanged] = useState(false);
  const [purchaseBlocked, setPurchaseBlocked] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [creationUnknown, setCreationUnknown] = useState(false);
  const creating = useRef(false);
  const importing = useRef(false);
  const activeReview = useRef<PackageReview | undefined>(undefined);
  function clearReview() {
    activeReview.current = undefined;
    setShopReview(undefined);
  }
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
    clearReview();
    setPage(to);
    setMessage('');
    setDuplicates(undefined);
  };
  const open = (id: number) => navigation.push('CelebrationPlanner', { trackedId: id });
  const current = () => active.current && navigation.isFocused() && isAuthSessionCurrent(session);
  const generation = epoch.current;
  const allowed = () =>
    current() &&
    !removed &&
    !unavailable &&
    !running.current &&
    !stale &&
    !busy &&
    epoch.current === generation;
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
  function responseOf(error: unknown) {
    return (error as { response?: { status: number; data?: { code?: string } } })?.response;
  }
  async function reload(valid: () => boolean, reset = false) {
    const id = currentId.current;
    if (id) {
      try {
        const p = checkedPlan(await plans.fetchTrackedCelebrationDetail(id, session), id);
        if (valid()) {
          setUnavailable(false);
          adopt(p, reset);
        }
      } catch (error) {
        if (responseOf(error)?.status !== 404) throw error;
        if (valid()) {
          setStale(false);
          setUnavailable(true);
        }
      }
    } else {
      const list = await ownedPlans(session);
      if (valid()) {
        setRows(list);
        if (creating.current) {
          setCreationUnknown(true);
          setDuplicates(creationMatches(list));
        }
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
      clearReview();
      if (page === 'cartReview') setPage('supplies');
      if (importing.current) setUnknown(true);
      await reload(valid);
      if (
        valid() &&
        canBuy &&
        (page === 'supplies' ||
          page === 'result' ||
          page === 'cartReview' ||
          importing.current ||
          unknown)
      )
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
        activeReview.current = undefined;
        epoch.current++;
        sub.remove();
      };
    }, [session, today]),
  );

  function creationMatches(list: Plan[]) {
    return params.custom
      ? list.filter(
          (p) =>
            !p.festival &&
            !p.life_ritual &&
            p.custom_title.trim() === name.trim() &&
            p.target_date_ad === iso,
        )
      : matching(list, params.festivalId, params.ritualId);
  }

  function create(separate = false) {
    if (!rows || (params.festivalId && matches.length)) return;
    if (longCity && !allCities) return notify(a.cityLimit);
    if (!validDate(iso, params.festivalId) || (params.custom && !name.trim())) return notify(a.invalid);
    return run(async (valid) => {
      const list = await ownedPlans(session);
      if (!valid()) return;
      setRows(list);
      const existing = creationMatches(list);
      // An explicit second creation applies only to the matches the customer saw.
      const reviewed =
        separate &&
        duplicates &&
        existing.length === duplicates.length &&
        existing.every((p) =>
          duplicates.some((d) => d.id === p.id && d.readiness_version === p.readiness_version),
        );
      if (
        (existing.length || creating.current) &&
        (!reviewed || (!!params.festivalId && !!existing.length))
      ) {
        if (!params.festivalId || !existing.length) setDuplicates(existing);
        return;
      }
      setDuplicates(undefined);
      creating.current = true;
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
        creating.current = false;
        setCreationUnknown(false);
        currentId.current = saved.id;
        adopt(saved, true);
        notify(a.saved);
      } catch {
        if (!valid()) return;
        setCreationUnknown(true);
        notify(a.creationUnknown);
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
      try {
        const check = checkedPlan(await plans.fetchTrackedCelebrationDetail(plan.id, session), plan.id);
        if (!valid()) return;
        if (check.readiness_version !== plan.readiness_version) {
          adopt(check);
          return;
        }
        await plans.deleteTrackedCelebration(plan.id, plan.readiness_version, session);
        if (valid()) {
          setPage('home');
          setRemoved(true);
        }
      } catch (error) {
        if (!valid()) return;
        const changed = responseOf(error)?.data?.code === 'readiness_version_changed';
        if (changed) minimumVersion.current = plan.readiness_version + 1;
        notify(changed ? a.conflict : a.failed);
        // A missing write route on an old server is not evidence of deletion.
        await reload(valid);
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
  async function purchaseReady(valid: () => boolean) {
    if (!user || !valid()) return false;
    let blocked = true;
    try {
      blocked = !!(await loadCheckoutJournal(user.id, valid)).pending;
    } catch {
      // Unknown local purchase state is unsafe to overwrite.
    }
    if (!valid()) return false;
    setPurchaseBlocked(blocked);
    if (blocked) {
      go('supplies');
      notify(a.pendingPurchase);
    }
    return !blocked;
  }

  async function recoverImport(error: unknown, valid: () => boolean, sent: boolean) {
    if (!valid() || !plan) return;
    go('supplies');
    const response = responseOf(error);
    const code = response?.data?.code;
    const changed = code === 'readiness_version_changed';
    if (changed) minimumVersion.current = plan.readiness_version + 1;
    if (code === 'merchant_changed') setMerchantChanged(true);
    const uncertain = sent && (!response || response.status >= 500 || response.status === 408);
    if (uncertain) setUnknown(true);
    notify(
      uncertain
        ? a.cartUnknown
        : changed
          ? a.conflict
          : code === 'cart_changed'
            ? a.cartChanged
            : code === 'merchant_changed'
              ? a.merchantChanged
              : code === 'offer_changed'
                ? a.offerChanged
                : code === 'quantity_changed'
                  ? a.quantityChanged
                  : code === 'review_expired' || code === 'review_invalid'
                    ? a.reviewExpired
                    : a.shopCheckFailed,
    );
    await reload(valid);
    if (valid()) await cartRead(valid);
  }

  function reviewItems() {
    if (!plan || !canBuy || !cart || !plan.planned_items.length || page !== 'supplies') return;
    return run(async (valid) => {
      if (!(await purchaseReady(valid))) return;
      const before = await cartRead(valid);
      if (!valid()) return;
      if (!before || cart.cart_revision !== before.cart_revision) {
        notify(before ? a.cartChanged : a.cartReadFailed);
        return;
      }
      try {
        const review = checkedReview(
          plan,
          before,
          await plans.reviewTrackedPackage(
            plan.id,
            plan.readiness_version,
            before.cart_revision,
            session,
          ),
        );
        if (!valid()) return;
        go('cartReview');
        activeReview.current = review;
        setShopReview(review);
      } catch (error) {
        await recoverImport(error, valid, false);
      }
    });
  }

  function importItems() {
    if (!plan || !canBuy || !shopReview || page !== 'cartReview' || activeReview.current !== shopReview)
      return;
    return run(async (valid) => {
      activeReview.current = undefined;
      if (!(await purchaseReady(valid)) || !valid()) return;
      try {
        importing.current = true;
        const response = await plans.addTrackedPackageToCart(shopReview, session);
        if (!valid()) return;
        importSummary(plan, response);
        if (
          !response.cart?.cart_revision ||
          !Array.isArray(response.cart.items) ||
          response.lines.some((line) => {
            const reviewed = shopReview.lines.find((r) => r.product_id === line.product_id);
            return (
              !reviewed ||
              line.previous_quantity !== reviewed.previous_quantity ||
              line.added_quantity > reviewed.added_quantity ||
              (line.added_quantity > 0 && line.shop_id !== reviewed.shop_id)
            );
          })
        )
          throw new Error('Inconsistent import');
        importing.current = false;
        setCart(response.cart);
        setUnknown(false);
        setMerchantChanged(false);
        setResult({ response, plan });
        go('result');
      } catch (error) {
        if (valid()) importing.current = false;
        await recoverImport(error, valid, true);
        return;
      }
      await reload(valid);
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
    reviewItems,
    importItems,
    merchantChanged,
    purchaseBlocked,
    unavailable,
    creationUnknown,
    createSeparate: () => create(true),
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
      save: () => create(),
    },
    navigation,
    user,
    notify,
  };
}
