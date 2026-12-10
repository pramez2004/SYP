export type PaymentRestriction = 'none' | 'closed' | 'verification_required' | 'reconciliation_required';
export type VerifiedPaymentState = 'unknown' | 'initiated' | 'failed_unpaid';

export interface PaymentRecoveryRecord {
  transactionUuid: string;
  restriction: PaymentRestriction;
}

const RESTRICTIONS: readonly PaymentRestriction[] = [
  'none', 'closed', 'verification_required', 'reconciliation_required',
];
const PAYMENT_ORDER_STATES = new Set(['placed', 'confirmed', 'packed', 'out_for_delivery']);

function isAttemptId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value);
}

export function decodePaymentRecoveries(value: string | null): PaymentRecoveryRecord[] {
  if (value === null) return [];
  const decoded: unknown = JSON.parse(value);
  if (!Array.isArray(decoded)) throw new Error('Invalid payment recovery records');
  const records: PaymentRecoveryRecord[] = [];
  for (const candidate of decoded) {
    if (
      !candidate || !isAttemptId(candidate.transactionUuid) ||
      !RESTRICTIONS.includes(candidate.restriction) ||
      records.some((record) => record.transactionUuid === candidate.transactionUuid)
    ) {
      throw new Error('Invalid payment recovery record');
    }
    records.push({transactionUuid: candidate.transactionUuid, restriction: candidate.restriction});
  }
  return records;
}

export function paymentRestrictionFromResponse(
  status: number | undefined,
  data: unknown,
): PaymentRestriction {
  if (status !== 409 || !data || typeof data !== 'object' || !('code' in data)) {
    return 'none';
  }
  if (data.code === 'payment_reconciliation_required') return 'reconciliation_required';
  if (data.code === 'payment_verification_required') return 'verification_required';
  return 'none';
}

export function retainPaymentRestriction(
  current: PaymentRestriction,
  observed: PaymentRestriction,
): PaymentRestriction {
  return RESTRICTIONS[Math.max(RESTRICTIONS.indexOf(current), RESTRICTIONS.indexOf(observed))];
}

export function recoveredPaymentActions(
  gateway: 'esewa' | 'khalti' | undefined,
  restriction: PaymentRestriction,
  state: VerifiedPaymentState,
) {
  const canPay = gateway !== undefined && state === 'initiated' && restriction === 'none';
  return {
    canReopen: canPay && gateway === 'khalti',
    canCancel: canPay || (gateway !== undefined && state === 'failed_unpaid' && restriction === 'closed'),
    showPaymentInstructions: canPay,
  };
}

export function verifiedPaymentState(
  status: unknown,
  orders: unknown,
  gateway: 'esewa' | 'khalti',
): VerifiedPaymentState {
  if (status !== 'initiated' && status !== 'failed') return 'unknown';
  if (!Array.isArray(orders) || orders.length === 0 || !orders.every((order) => (
    order?.payment_method === gateway && order.is_paid === false &&
    (order.payment_status === 'pending' || order.payment_status === 'failed')
  ))) return 'unknown';
  if (status === 'initiated' && !orders.every((order) => (
    PAYMENT_ORDER_STATES.has(order.status) && order.payment_status === 'pending'
  ))) return 'unknown';
  return status === 'initiated' ? 'initiated' : 'failed_unpaid';
}

export function paymentReceiptDisplay(
  restriction: PaymentRestriction,
  receiptConfirmed: boolean,
): 'none' | 'last_confirmed' | 'confirmed' {
  if (restriction !== 'reconciliation_required') return 'none';
  return receiptConfirmed ? 'confirmed' : 'last_confirmed';
}

export function isCurrentPaymentOperation(
  expectedToken: object,
  currentToken: object | null,
  expectedFocusVersion: number,
  currentFocusVersion: number,
  isMounted: boolean,
  isFocused: boolean,
) {
  return isMounted && isFocused && currentToken === expectedToken &&
    currentFocusVersion === expectedFocusVersion;
}

export function resumableKhaltiUrl(response: unknown): string | undefined {
  if (!response || typeof response !== 'object' || !('status' in response) ||
      response.status !== 'resumable' || !('payment_url' in response) ||
      typeof response.payment_url !== 'string') return undefined;
  try {
    const url = new URL(response.payment_url);
    const authority = /^https:\/\/([^/?#]+)/i.exec(response.payment_url)?.[1].toLowerCase();
    if (url.protocol === 'https:' && !url.username && !url.password &&
        (authority === 'pay.khalti.com' || authority === 'test-pay.khalti.com')) {
      return response.payment_url;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
