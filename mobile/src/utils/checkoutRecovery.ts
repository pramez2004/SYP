import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CheckoutResponse } from '../types/api';

export type CheckoutIntent = { key: string; revision: string };
export type CheckoutJournal = { pending: CheckoutIntent | null; walletKeys: string[] };

export function sameCheckoutIntent(
  a: CheckoutIntent | null | undefined, b: CheckoutIntent,
) {
  return a?.key === b.key && a.revision === b.revision;
}

const keyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const paymentStates = [
  'not_applicable', 'not_started', 'dispatching', 'uncertain', 'ready',
  'verification_required', 'reconciliation_required', 'settled', 'cancelled', 'unavailable',
];

export function isCheckoutKey(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && keyPattern.test(value);
}

export function reviewedCheckout(key: unknown, revision: unknown): CheckoutIntent | null {
  if (!isCheckoutKey(key) || typeof revision !== 'string' || revision.length !== 141) return null;
  const [version, owner, generation, digest] = revision.split('.');
  if (version !== 'v1' || !isCheckoutKey(owner) || !isCheckoutKey(generation) ||
      !/^[0-9a-f]{64}$/.test(digest)) return null;
  return { key, revision };
}

export function decodeCheckoutJournal(raw: string | null): CheckoutJournal {
  if (raw === null) return { pending: null, walletKeys: [] };
  const value = JSON.parse(raw);
  const pending = reviewedCheckout(value?.pending?.key, value?.pending?.revision);
  if (!value || (value.pending !== null && !pending) || !Array.isArray(value.walletKeys) ||
      !value.walletKeys.every(isCheckoutKey) || new Set(value.walletKeys).size !== value.walletKeys.length) {
    throw new Error('Invalid checkout recovery record.');
  }
  return { pending, walletKeys: value.walletKeys };
}

export function agreesWithCheckout(
  value: CheckoutResponse, expectedKey: string, allowAlternate = false,
) {
  if (!isCheckoutKey(value?.checkout_key) || (!allowAlternate && value.checkout_key !== expectedKey) ||
      !Array.isArray(value.orders) || value.orders.length === 0 ||
      !paymentStates.includes(value.payment_state)) return false;
  const { payment, payment_method: method, payment_state: state } = value;
  if (!value.orders.every((order) => Number.isSafeInteger(order?.id) && order.id > 0 && order.payment_method === method)) {
    return false;
  }
  if (method === 'cod') return state === 'not_applicable' && !payment;
  if ((method !== 'khalti' && method !== 'esewa') || state === 'not_applicable') return false;
  if (!payment) return state === 'unavailable';
  if (payment.gateway !== method || typeof payment.transaction_uuid !== 'string' ||
      !/^[A-Za-z0-9-]{1,64}$/.test(payment.transaction_uuid)) return false;
  return state !== 'settled' || (payment.status === 'completed' && value.orders.every(
    (order) => order.is_paid === true && order.payment_status === 'paid',
  ));
}

export function esewaBridgeUrl(value: CheckoutResponse) {
  const payment = value.payment;
  if (value.payment_state !== 'ready' || payment?.gateway !== 'esewa' || !payment.payment_url) return undefined;
  try {
    const url = new URL(payment.payment_url);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password &&
        !url.search && !url.hash && url.pathname === `/api/orders/payments/esewa/pay/${payment.transaction_uuid}/`) {
      return payment.payment_url;
    }
  } catch {
    // The server must provide an absolute merchant bridge URL.
  }
  return undefined;
}

// Serialize reads and compare-and-write updates across remounts of the same account.
let storageQueue = Promise.resolve();

function withJournal<T>(
  userId: number, isCurrent: () => boolean,
  action: (journal: CheckoutJournal, key: string) => Promise<T> | T,
) {
  const result = storageQueue.then(async () => {
    if (!isCurrent()) throw new Error('The account session changed.');
    const key = `checkout-recovery:${userId}`;
    const journal = decodeCheckoutJournal(await AsyncStorage.getItem(key));
    if (!isCurrent()) throw new Error('The account session changed.');
    return action(journal, key);
  });
  storageQueue = result.then(() => {}, () => {});
  return result;
}

export function loadCheckoutJournal(userId: number, isCurrent: () => boolean) {
  return withJournal(userId, isCurrent, (journal) => journal);
}

export function persistCheckoutIntent(
  userId: number, intent: CheckoutIntent, isCurrent: () => boolean, retry = false,
) {
  return withJournal(userId, isCurrent, async (journal, key) => {
    if (retry && sameCheckoutIntent(journal.pending, intent)) return journal;
    if (retry || journal.pending) {
      throw new Error('Checkout identity changed.');
    }
    const next = { ...journal, pending: intent };
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}

export function resolveCheckoutIntent(
  userId: number, intent: CheckoutIntent, committedWalletKey: string | null, isCurrent: () => boolean,
) {
  return withJournal(userId, isCurrent, async (journal, key) => {
    if (!sameCheckoutIntent(journal.pending, intent)) throw new Error('Checkout identity changed.');
    const walletKeys = committedWalletKey
      ? [committedWalletKey, ...journal.walletKeys.filter((item) => item !== committedWalletKey)]
      : journal.walletKeys;
    const next = { pending: null, walletKeys };
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return next;
  });
}
