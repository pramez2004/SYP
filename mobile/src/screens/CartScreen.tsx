import axios from 'axios';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
  findNodeHandle,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { FrequentlyBoughtTogetherStrip } from '../components/marketplace/FrequentlyBoughtTogetherStrip';
import {
  AppIcon,
  Button,
  Card,
  EmptyState,
  ErrorState,
  SectionHeader,
  SkeletonCard,
  TextInput,
} from '../components/ui';
import { APP_CONFIG } from '../constants/config';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  ThemeColors,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getProductRecommendations } from '../services/aiService';
import { isAuthSessionCurrent } from '../services/apiClient';
import {
  addToCart,
  cancelPayment,
  checkoutCart,
  clearCart,
  discardCheckout,
  getCart,
  getCheckout,
  initializeCheckoutPayment,
  removeCartItem,
  resumePayment,
  updateCartItemQuantity,
  verifyPayment,
} from '../services/orderService';
import {
  AddressLabel,
  CartItem,
  CartResponse,
  CheckoutPayload,
  CheckoutResponse,
  FulfillmentType,
  PaymentMethod,
  Product,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import {
  agreesWithCheckout,
  esewaBridgeUrl,
  isCheckoutKey,
  loadCheckoutJournal,
  persistCheckoutIntent,
  resolveCheckoutIntent,
  reviewedCheckout,
  sameCheckoutIntent,
  type CheckoutIntent,
  type CheckoutJournal,
} from '../utils/checkoutRecovery';
import { extractReadableError } from '../utils/errorMessages';
import {
  decodePaymentRecoveries,
  isCurrentPaymentOperation,
  paymentReceiptDisplay,
  paymentRestrictionFromResponse,
  recoveredPaymentActions,
  resumableKhaltiUrl,
  retainPaymentRestriction,
  verifiedPaymentState,
  type PaymentRecoveryRecord,
  type PaymentRestriction,
  type VerifiedPaymentState,
} from '../utils/paymentRecovery';
import {
  formatCurrencyNPR,
  getLocalizedProductName,
  localizeCity,
} from '../utils/marketplaceUtils';

const NEPAL_MOBILE_REGEX = /^(96|97|98)\d{8}$/;
const MAX_PHONE_DIGITS = 10;

interface ActivePayment extends PaymentRecoveryRecord {
  gateway?: 'esewa' | 'khalti';
  amount?: string;
  orderCount?: number;
  verifiedState: VerifiedPaymentState;
  receiptConfirmed: boolean;
}

type PaymentOperation = 'checkout' | 'recover' | 'discard' | 'continue' | 'verify' | 'resume' | 'cancel';

type CheckoutReview = Readonly<{
  intent: CheckoutIntent;
  payload: Readonly<CheckoutPayload>;
  total: string;
  pickupShops: readonly string[];
}>;

function normalizeNepalPhoneDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('977') && digits.length >= 13) {
    return digits.slice(3, 3 + MAX_PHONE_DIGITS);
  }
  return digits.slice(0, MAX_PHONE_DIGITS);
}

function resolveInitialCity(userCity?: string): string {
  const normalized = userCity?.trim();
  if (
    normalized &&
    APP_CONFIG.SUPPORTED_CITIES.some(
      (supported) => supported.toLowerCase() === normalized.toLowerCase(),
    )
  ) {
    return (
      APP_CONFIG.SUPPORTED_CITIES.find(
        (supported) => supported.toLowerCase() === normalized.toLowerCase(),
      ) || APP_CONFIG.SUPPORTED_CITIES[0]
    );
  }
  return APP_CONFIG.SUPPORTED_CITIES[0];
}

export default function CartScreen({ navigation }: any) {
  const { user, authSession } = useAuth();
  return <CartForAccount key={`${user?.id ?? 'anonymous'}:${authSession}`} navigation={navigation} />;
}

function CartForAccount({ navigation }: { navigation: any }) {
  const insets = useSafeAreaInsets();
  const { user, authSession } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [cart, setCart] = useState<CartResponse>({
    items: [],
    item_count: 0,
    cart_total: '0.00',
    checkout_key: '',
    cart_revision: '',
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<number | null>(null);
  const [checkoutJournal, setCheckoutJournal] = useState<CheckoutJournal | null>(null);
  const [checkoutStorageError, setCheckoutStorageError] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState('');
  const [previousCheckoutNotice, setPreviousCheckoutNotice] = useState('');
  const [recoveredCheckout, setRecoveredCheckout] = useState<CheckoutResponse | null>(null);
  const [unpersistedCheckoutResult, setUnpersistedCheckoutResult] = useState<CheckoutResponse | null>(null);
  const [checkoutReview, setCheckoutReview] = useState<CheckoutReview | null>(null);
  const checkoutHeading = useRef<React.ComponentRef<typeof Text>>(null);
  const reviewHeading = useRef<React.ComponentRef<typeof Text>>(null);
  const checkoutTotalLabel = useRef<React.ComponentRef<typeof Text>>(null);
  const cartReadVersion = useRef(0);
  const cartRevisionRef = useRef('');
  const checkoutJournalRef = useRef<CheckoutJournal | null>(null);
  const confirmedCheckoutForm = useRef<CheckoutReview | null>(null);
  const reviewRef = useRef<CheckoutReview | null>(null);
  const discardConfirmation = useRef<object | null>(null);
  const journalReading = useRef(false);
  const journalFailed = useRef(false);
  const cartWriting = useRef(false);

  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [recommendations, setRecommendations] = useState<Product[]>([]);
  const [addingRecId, setAddingRecId] = useState<number | null>(null);

  const [fulfillmentType, setFulfillmentType] =
    useState<FulfillmentType>('delivery');
  const [recipientName, setRecipientName] = useState(() =>
    [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() ||
    user?.username ||
    '',
  );
  const [deliveryPhone, setDeliveryPhone] = useState(() =>
    normalizeNepalPhoneDigits(user?.phone_number),
  );
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [submittedOnce, setSubmittedOnce] = useState(false);

  const [deliveryProvince] = useState('Koshi Province');
  const [deliveryCity, setDeliveryCity] = useState(() =>
    resolveInitialCity(user?.city),
  );
  const [deliveryArea, setDeliveryArea] = useState(
    user?.address?.trim() || '',
  );
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [addressLabel, setAddressLabel] = useState<AddressLabel>('home');
  const [customerNote, setCustomerNote] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [pendingPayment, setPendingPayment] = useState<ActivePayment | null>(null);
  const activePaymentRef = useRef<ActivePayment | null>(null);
  const [paymentRecords, setPaymentRecords] = useState<PaymentRecoveryRecord[]>([]);
  const paymentRecordsRef = useRef<PaymentRecoveryRecord[]>([]);
  const confirmedReceiptsRef = useRef(new Set<string>());
  const [paymentStorageState, setPaymentStorageState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [paymentOperation, setPaymentOperation] = useState<PaymentOperation | null>(null);
  const operationRef = useRef<object | null>(null);
  const mounted = useRef(false);
  const focusVersion = useRef(0);
  const recoveryStarted = useRef(false);
  const storageKey = user ? `wallet-recovery:${user.id}` : undefined;
  const [paymentModalNotice, setPaymentModalNotice] = useState('');
  const [paymentModalNoticeTone, setPaymentModalNoticeTone] = useState<
    'warning' | 'error'
  >('warning');
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  const getPaymentMethodLabel = useCallback(
    (method: PaymentMethod): string => {
      if (method === 'esewa') return t.cart.paymentEsewaTitle;
      if (method === 'khalti') return t.cart.paymentKhaltiTitle;
      return t.cart.paymentCodTitle;
    },
    [t.cart.paymentCodTitle, t.cart.paymentEsewaTitle, t.cart.paymentKhaltiTitle],
  );

  const sessionIsCurrent = useCallback(() => mounted.current && isAuthSessionCurrent(authSession), [authSession]);

  function cartWritesBlocked() {
    return !sessionIsCurrent() || !navigation.isFocused() || appStateRef.current !== 'active' ||
      !checkoutJournalRef.current || journalFailed.current || journalReading.current ||
      Boolean(checkoutJournalRef.current.pending || reviewRef.current || operationRef.current || cartWriting.current);
  }

  const loadCart = useCallback(async () => {
    if (!sessionIsCurrent()) return;
    const version = ++cartReadVersion.current;
    const isCurrent = () => sessionIsCurrent() && cartReadVersion.current === version;
    setLoadError('');
    try {
      const data = await getCart(authSession);
      if (!isCurrent()) return;
      cartRevisionRef.current = data.cart_revision;
      setCart(data);
      const firstProdId = data.items[0]?.product;
      if (firstProdId) {
        const cartProductIds = new Set(data.items.map((item) => item.product));
        const recRes = await getProductRecommendations(firstProdId).catch(() => ({
          product_id: firstProdId,
          recommendations: [],
        }));
        if (!isCurrent()) return;
        setRecommendations(
          (recRes.recommendations || []).filter(
            (rec) => !cartProductIds.has(rec.id),
          ),
        );
      } else {
        setRecommendations([]);
      }
    } catch (error) {
      if (isCurrent()) setLoadError(extractReadableError(error, t.common.loadFailed, t.common.networkError));
    } finally {
      if (isCurrent()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [authSession, sessionIsCurrent, t.common.loadFailed, t.common.networkError]);

  useEffect(() => {
    loadCart();
    const unsubscribe = navigation.addListener('focus', () => {
      loadCart();
    });
    return unsubscribe;
  }, [loadCart, navigation]);

  const onRefresh = () => {
    setRefreshing(true);
    setActionError('');
    loadCart();
  };

  const handlePhoneChange = (raw: string) => {
    setDeliveryPhone(normalizeNepalPhoneDigits(raw));
    if (!phoneTouched) {
      setPhoneTouched(true);
    }
  };

  const isPhoneValid = NEPAL_MOBILE_REGEX.test(deliveryPhone);
  const phoneInlineError =
    (phoneTouched && deliveryPhone.length > 0 && !isPhoneValid) ||
    (submittedOnce && !isPhoneValid)
      ? t.cart.invalidNepalPhone
      : '';

  const nameInlineError =
    submittedOnce && !recipientName.trim() ? t.cart.recipientRequired : '';

  const isDelivery = fulfillmentType === 'delivery';
  const areaInlineError =
    submittedOnce && isDelivery && !deliveryArea.trim()
      ? t.cart.areaRequired
      : '';
  const landmarkInlineError =
    submittedOnce && isDelivery && !deliveryLandmark.trim()
      ? t.cart.landmarkRequired
      : '';

  async function mutateCart(write: () => Promise<unknown>) {
    if (cartWritesBlocked()) return;
    cartWriting.current = true;
    cartRevisionRef.current = '';
    setActionError('');
    try {
      await write();
    } catch (error) {
      if (sessionIsCurrent()) setActionError(extractReadableError(error, t.common.error, t.common.networkError));
    } finally {
      await loadCart();
      cartWriting.current = false;
      if (sessionIsCurrent()) {
        setMutatingId(null);
        setAddingRecId(null);
      }
    }
  }

  const handleUpdateQty = (item: CartItem, nextQty: number) => {
    if (nextQty < 1 || nextQty > item.product_detail.stock) return;
    void mutateCart(() => {
      setMutatingId(item.id);
      return updateCartItemQuantity(item.id, nextQty, authSession);
    });
  };

  const handleRemoveItem = (item: CartItem) => {
    void mutateCart(() => {
      setMutatingId(item.id);
      return removeCartItem(item.id, authSession);
    });
  };

  const handleClearCart = () => {
    if (cartWritesBlocked()) return;
    const focus = focusVersion.current;
    Alert.alert(t.cart.clearConfirmTitle, t.cart.clearConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.cart.clearCart,
        style: 'destructive',
        onPress: () => {
          if (focusVersion.current === focus) void mutateCart(() => clearCart(authSession));
        },
      },
    ]);
  };

  const handleAddRecommendedProduct = (recProduct: Product) => {
    if (!recProduct.is_available || recProduct.stock <= 0) return;
    void mutateCart(() => {
      setAddingRecId(recProduct.id);
      return addToCart({ product: recProduct.id, quantity: 1 }, authSession);
    });
  };

  useLayoutEffect(() => {
    mounted.current = true;
    const unsubscribe = navigation.addListener('blur', () => {
      focusVersion.current += 1;
      closeCheckoutReview();
      discardConfirmation.current = null;
      const current = activePaymentRef.current;
      if (current && current.verifiedState !== 'unknown') {
        displayPayment({...current, verifiedState: 'unknown'});
      }
    });
    return () => {
      mounted.current = false;
      focusVersion.current += 1;
      unsubscribe();
    };
  }, [navigation]);

  const loadPaymentRecords = useCallback(async () => {
    if (!storageKey || !sessionIsCurrent()) return;
    setPaymentStorageState('loading');
    try {
      const saved = decodePaymentRecoveries(await AsyncStorage.getItem(storageKey));
      if (!sessionIsCurrent()) return;
      const records = [...paymentRecordsRef.current.map((entry) => ({
        transactionUuid: entry.transactionUuid,
        restriction: retainPaymentRestriction(
          entry.restriction,
          saved.find((record) => record.transactionUuid === entry.transactionUuid)?.restriction ?? 'none',
        ),
      })), ...saved.filter((entry) => !paymentRecordsRef.current.some(
        (record) => record.transactionUuid === entry.transactionUuid,
      ))];
      paymentRecordsRef.current = records;
      setPaymentRecords(records);
      setPaymentStorageState('ready');
    } catch {
      if (sessionIsCurrent()) setPaymentStorageState('error');
    }
  }, [sessionIsCurrent, storageKey]);

  useEffect(() => {
    void loadPaymentRecords();
  }, [loadPaymentRecords]);

  function displayPayment(payment: ActivePayment | null) {
    activePaymentRef.current = payment;
    setPendingPayment(payment);
  }

  function beginPaymentOperation(kind: PaymentOperation) {
    if (!storageKey || !sessionIsCurrent() || appStateRef.current !== 'active' ||
        !navigation.isFocused() || operationRef.current || cartWriting.current ||
        reviewRef.current || discardConfirmation.current) return null;
    const token = {};
    operationRef.current = token;
    const focus = focusVersion.current;
    setPaymentOperation(kind);
    return {
      token,
      isCurrent: () => isCurrentPaymentOperation(
        token, operationRef.current, focus, focusVersion.current, sessionIsCurrent(),
        appStateRef.current === 'active' && navigation.isFocused(),
      ),
      finish: () => {
        if (operationRef.current !== token) return;
        operationRef.current = null;
        if (sessionIsCurrent()) setPaymentOperation(null);
      },
    };
  }

  async function savePaymentRecords(records: PaymentRecoveryRecord[]) {
    if (!storageKey || !sessionIsCurrent()) return false;
    paymentRecordsRef.current = records;
    setPaymentRecords(records);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(records));
      return true;
    } catch {
      if (sessionIsCurrent()) setPaymentStorageState('error');
      return false;
    }
  }

  function savePaymentRecord(payment: PaymentRecoveryRecord) {
    const record = {transactionUuid: payment.transactionUuid, restriction: payment.restriction};
    return savePaymentRecords([
      record,
      ...paymentRecordsRef.current.filter((entry) => entry.transactionUuid !== record.transactionUuid),
    ]);
  }

  async function rememberRestriction(
    payment: ActivePayment,
    observed: PaymentRestriction,
  ) {
    const current = activePaymentRef.current;
    if (current?.transactionUuid !== payment.transactionUuid) return;
    const next = {
      ...current,
      restriction: retainPaymentRestriction(current.restriction, observed),
      receiptConfirmed: current.receiptConfirmed || observed === 'reconciliation_required',
    };
    if (next.restriction === 'reconciliation_required' || next.restriction === 'verification_required') {
      next.verifiedState = 'unknown';
    }
    if (next.receiptConfirmed && !confirmedReceiptsRef.current.has(next.transactionUuid)) {
      confirmedReceiptsRef.current.add(next.transactionUuid);
      if (Platform.OS === 'ios') {
        AccessibilityInfo.announceForAccessibility(
          `${t.cart.paymentReceivedTitle}. ${t.cart.paymentReconciliationInstructions}`,
        );
      }
    }
    displayPayment(next);
    if (next.restriction !== current.restriction) await savePaymentRecord(next);
  }

  async function finishPayment(payment: ActivePayment, isCurrent: () => boolean) {
    if (!isCurrent() || activePaymentRef.current?.transactionUuid !== payment.transactionUuid) return;
    confirmedReceiptsRef.current.delete(payment.transactionUuid);
    await savePaymentRecords(paymentRecordsRef.current.filter(
      (entry) => entry.transactionUuid !== payment.transactionUuid,
    ));
    if (!isCurrent()) return;
    displayPayment(null);
    void loadCart();
    Alert.alert(
      t.cart.paymentSuccessTitle,
      t.cart.paymentSuccessMessage.replace('{gateway}', payment.gateway ? getPaymentMethodLabel(payment.gateway) : ''),
    );
    openPurchases(payment.orderCount ?? 0);
  }

  function openPurchases(justPlacedCount?: number) {
    if (user?.role === 'customer') {
      navigation.navigate('MainTabs', { screen: 'OrdersTab', params: { justPlacedCount } });
    } else {
      navigation.replace('PersonalPurchases', { justPlacedCount });
    }
  }

  function reportPaymentError(error: unknown) {
    setPaymentModalNoticeTone('error');
    setPaymentModalNotice(extractReadableError(error, t.cart.paymentVerifyError, t.common.networkError));
  }

  function reportReceiptStatusProblem(message: string) {
    setPaymentModalNoticeTone('error');
    setPaymentModalNotice(message);
  }

  async function verifyActivePayment(payment: ActivePayment, isCurrent: () => boolean) {
    try {
      const response = await verifyPayment(payment.transactionUuid);
      const current = activePaymentRef.current;
      if (!isCurrent() || current?.transactionUuid !== payment.transactionUuid) return;
      if (response.transaction_uuid !== payment.transactionUuid ||
          !Array.isArray(response.orders) ||
          (response.gateway !== 'esewa' && response.gateway !== 'khalti') ||
          (current.gateway && response.gateway !== current.gateway)) {
        throw new Error(t.cart.paymentVerifyError);
      }
      if (response.status === 'completed' &&
          typeof response.gateway_ref_id === 'string' && response.gateway_ref_id.trim() &&
          response.orders.length > 0 && response.orders.every((order) =>
            order?.payment_method === response.gateway && order.is_paid === true &&
            order.payment_status === 'paid',
          )) {
        await finishPayment({
          ...current,
          gateway: response.gateway,
          orderCount: response.orders.length,
        }, isCurrent);
        return;
      }
      if (current.restriction === 'reconciliation_required') {
        reportReceiptStatusProblem(t.cart.paymentReceiptStatusConflict);
        return;
      }
      if (response.status === 'completed') throw new Error(t.cart.paymentVerifyError);
      const next = {
        ...current,
        gateway: response.gateway,
        amount: response.amount,
        orderCount: response.orders.length,
        verifiedState: verifiedPaymentState(response.status, response.orders, response.gateway),
      };
      displayPayment(next);
      if (response.status === 'canceled' || response.status === 'failed') {
        await rememberRestriction(next, 'closed');
        if (response.status === 'failed' && isCurrent() &&
            activePaymentRef.current?.restriction === 'closed') {
          setPaymentModalNoticeTone('warning');
          setPaymentModalNotice(t.cart.paymentFailedMessage);
        }
        return;
      }
      if (next.verifiedState === 'initiated' && next.restriction === 'none') {
        setPaymentModalNoticeTone('warning');
        setPaymentModalNotice(t.cart.paymentStillPending);
      }
    } catch (error) {
      if (!isCurrent() || activePaymentRef.current?.transactionUuid !== payment.transactionUuid) return;
      const restriction = axios.isAxiosError(error)
        ? paymentRestrictionFromResponse(error.response?.status, error.response?.data)
        : 'none';
      if (restriction === 'reconciliation_required') {
        await rememberRestriction(payment, restriction);
      } else {
        const current = activePaymentRef.current;
        displayPayment({...current, verifiedState: 'unknown'});
        if (current.restriction === 'reconciliation_required') {
          reportReceiptStatusProblem(t.cart.paymentReceiptRefreshFailed);
        } else {
          reportPaymentError(error);
        }
      }
    }
  }

  async function openKhaltiPayment(payment: ActivePayment, isCurrent: () => boolean) {
    let response;
    try {
      response = await resumePayment(payment.transactionUuid);
    } catch (error) {
      if (!isCurrent() || activePaymentRef.current?.transactionUuid !== payment.transactionUuid) return;
      const restriction = axios.isAxiosError(error)
        ? paymentRestrictionFromResponse(error.response?.status, error.response?.data)
        : 'none';
      if (restriction !== 'none') {
        await rememberRestriction(payment, restriction);
        if (restriction === 'verification_required' && isCurrent()) {
          await verifyActivePayment(payment, isCurrent);
        }
      } else {
        displayPayment({...activePaymentRef.current, verifiedState: 'unknown'});
        reportPaymentError(error);
      }
      return;
    }
    const current = activePaymentRef.current;
    if (!isCurrent() || current?.transactionUuid !== payment.transactionUuid ||
        current.restriction !== 'none') return;
    if (response?.status === 'completed') {
      await finishPayment(payment, isCurrent);
      return;
    }
    const url = resumableKhaltiUrl(response);
    if (!url || AppState.currentState !== 'active') {
      displayPayment({...current, verifiedState: 'unknown'});
      setPaymentModalNotice(t.cart.paymentVerifyError);
      return;
    }
    displayPayment({...current, verifiedState: 'initiated'});
    try {
      await Linking.openURL(url);
    } catch {
      if (isCurrent()) setPaymentModalNotice(t.cart.paymentOpenUrlFailed);
    }
  }

  const updateCheckoutJournal = useCallback((journal: CheckoutJournal) => {
    checkoutJournalRef.current = journal;
    journalFailed.current = false;
    setCheckoutJournal(journal);
    setCheckoutStorageError(false);
  }, []);

  function reportCheckoutStorageError() {
    if (!sessionIsCurrent()) return;
    journalFailed.current = true;
    setCheckoutStorageError(true);
  }

  const loadJournal = useCallback(async () => {
    if (!user || !sessionIsCurrent() || operationRef.current || journalReading.current) return;
    journalReading.current = true;
    try {
      const journal = await loadCheckoutJournal(user.id, sessionIsCurrent);
      if (sessionIsCurrent()) {
        const original = confirmedCheckoutForm.current;
        if (original && !sameCheckoutIntent(journal.pending, original.intent)) confirmedCheckoutForm.current = null;
        updateCheckoutJournal(journal);
      }
    } catch {
      reportCheckoutStorageError();
    } finally {
      journalReading.current = false;
    }
  }, [sessionIsCurrent, updateCheckoutJournal, user?.id]);

  useEffect(() => {
    void loadJournal();
  }, [loadJournal]);

  function checkoutError(error: unknown) {
    const reply = axios.isAxiosError(error) ? error.response : undefined;
    return {
      status: reply?.status,
      code: reply?.status === 409 ? reply.data?.code : undefined,
      winner: reply?.data?.checkout_key,
    };
  }

  function requireMatchingCheckout(response: CheckoutResponse, key: string, allowAlternate = false) {
    if (!agreesWithCheckout(response, key, allowAlternate)) throw new Error(t.cart.checkoutUnknown);
    return response;
  }

  function checkoutPayment(response: CheckoutResponse): ActivePayment | null {
    const session = response.payment;
    if (!session) return null;
    const saved = paymentRecordsRef.current.find(({ transactionUuid }) => transactionUuid === session.transaction_uuid);
    const restriction = retainPaymentRestriction(
      saved?.restriction ?? 'none',
      response.payment_state === 'reconciliation_required' ? 'reconciliation_required'
        : response.payment_state === 'cancelled' ? 'closed' : 'none',
    );
    return {
      transactionUuid: session.transaction_uuid,
      gateway: session.gateway,
      amount: session.amount,
      orderCount: response.orders.length,
      restriction,
      verifiedState: 'unknown',
      receiptConfirmed: response.payment_state === 'reconciliation_required' ||
        confirmedReceiptsRef.current.has(session.transaction_uuid),
    };
  }

  async function rememberCheckoutResult(response: CheckoutResponse, isCurrent: () => boolean) {
    if (!isCurrent()) return;
    setRecoveredCheckout(response);
    if (!checkoutJournalRef.current?.pending) setCheckoutNotice('');
    setPreviousCheckoutNotice('');
    const payment = checkoutPayment(response);
    if (!payment || !payment.receiptConfirmed) return;
    if (!confirmedReceiptsRef.current.has(payment.transactionUuid)) {
      confirmedReceiptsRef.current.add(payment.transactionUuid);
    }
    await savePaymentRecord(payment);
  }

  async function finishCheckoutIntent(
    intent: CheckoutIntent, response: CheckoutResponse | null, isCurrent: () => boolean,
  ) {
    if (!user || !isCurrent() || !sameCheckoutIntent(checkoutJournalRef.current?.pending, intent)) return;
    const walletKey = response && response.payment_method !== 'cod' ? response.checkout_key : null;
    let saved: CheckoutJournal;
    try {
      saved = await resolveCheckoutIntent(user.id, intent, walletKey, isCurrent);
    } catch (error) {
      if (response && sessionIsCurrent()) setUnpersistedCheckoutResult(response);
      reportCheckoutStorageError();
      throw error;
    }
    // A storage write can finish after blur. Reconcile durable state for the same account.
    if (!sessionIsCurrent()) return;
    updateCheckoutJournal(saved);
    setUnpersistedCheckoutResult(null);
    setPreviousCheckoutNotice('');
    cartRevisionRef.current = '';
    confirmedCheckoutForm.current = null;
    void loadCart();
    if (response) await rememberCheckoutResult(response, sessionIsCurrent);
    else {
      setRecoveredCheckout(null);
      setCheckoutNotice(t.cart.checkoutDiscarded);
    }
  }

  async function submitCheckoutIntent(review: CheckoutReview, retry = false) {
    const { intent, payload } = review;
    const journal = checkoutJournalRef.current;
    if (!user || journalFailed.current || journalReading.current || !journal ||
        cartRevisionRef.current !== intent.revision ||
        (retry ? confirmedCheckoutForm.current !== review || !sameCheckoutIntent(journal.pending, intent)
          : journal.pending !== null) ||
        (payload.payment_method !== 'cod' && paymentStorageState !== 'ready')) return;
    const operation = beginPaymentOperation('checkout');
    if (!operation) return;
    setCheckoutNotice('');
    setPreviousCheckoutNotice('');
    setActionError('');
    setRecoveredCheckout(null);
    setUnpersistedCheckoutResult(null);
    try {
      let saved: CheckoutJournal;
      try {
        saved = await persistCheckoutIntent(user.id, intent, operation.isCurrent, retry);
      } catch {
        reportCheckoutStorageError();
        return;
      }
      if (!sessionIsCurrent()) return;
      confirmedCheckoutForm.current = review;
      updateCheckoutJournal(saved);
      if (!operation.isCurrent() || cartRevisionRef.current !== intent.revision) return;
      const response = requireMatchingCheckout(await checkoutCart(intent, payload, authSession), intent.key);
      await finishCheckoutIntent(intent, response, operation.isCurrent);
      if (operation.isCurrent() && response.payment_method === 'cod') {
        openPurchases(response.orders.length);
      }
    } catch (error) {
      if (!operation.isCurrent()) return;
      const { code, status, winner } = checkoutError(error);
      if (code === 'checkout_abandoned') {
        try {
          await finishCheckoutIntent(intent, null, operation.isCurrent);
        } catch {
          // Keep the local record for a later recovery attempt.
        }
      } else if (code === 'cart_already_consumed' && isCheckoutKey(winner)) {
        try {
          const response = requireMatchingCheckout(await getCheckout(winner, authSession), winner);
          await finishCheckoutIntent(intent, response, operation.isCurrent);
        } catch {
          if (operation.isCurrent()) setCheckoutNotice(t.cart.checkoutUnknown);
        }
      } else if (code === 'cart_changed') {
        setCheckoutNotice(t.cart.checkoutCartChanged);
        void loadCart();
      } else if (code === 'checkout_key_conflict') {
        setCheckoutNotice(t.cart.checkoutDetailsChanged);
      } else if (status === 400) {
        setCheckoutNotice(t.cart.checkoutRejected);
      } else if (status === 503) {
        setCheckoutNotice(t.cart.checkoutServiceUnavailable);
      } else {
        setCheckoutNotice(t.cart.checkoutUnknown);
      }
    } finally {
      operation.finish();
    }
  }

  function handleCheckout() {
    if (cartWritesBlocked()) return;
    setActionError('');
    setSubmittedOnce(true);
    setPhoneTouched(true);
    const cleanName = recipientName.trim();
    const cleanArea = deliveryArea.trim();
    const cleanLandmark = deliveryLandmark.trim();
    if (!cleanName || !isPhoneValid || (isDelivery && (!cleanArea || !cleanLandmark))) {
      setActionError(!cleanName ? t.cart.recipientRequired : !isPhoneValid ? t.cart.invalidNepalPhone : t.common.required);
      return;
    }

    const intent = reviewedCheckout(cart.checkout_key, cart.cart_revision);
    if (!intent || cartRevisionRef.current !== intent.revision) {
      setActionError(t.cart.checkoutReviewChanged);
      void loadCart();
      return;
    }
    const payload: CheckoutPayload = {
      recipient_name: cleanName,
      delivery_province: deliveryProvince,
      delivery_city: deliveryCity.trim(),
      ...(isDelivery ? {
        delivery_area: cleanArea,
        delivery_landmark: cleanLandmark,
        delivery_address: `${cleanArea}, ${cleanLandmark}`,
        address_label: addressLabel,
      } : {}),
      delivery_phone: deliveryPhone,
      fulfillment_type: fulfillmentType,
      payment_method: paymentMethod,
      customer_note: customerNote.trim(),
    };
    if (paymentMethod !== 'cod' && paymentStorageState !== 'ready') {
      setActionError(t.cart.paymentRecoveryStorageError);
      return;
    }
    const review: CheckoutReview = {
      intent,
      payload,
      total: cart.cart_total,
      pickupShops: isDelivery ? [] : [...new Set(cart.items.map(({ product_detail: product }) =>
        [product.shop_name, localizeCity(product.shop_city, language)].filter(Boolean).join(' · '),
      ).filter(Boolean))],
    };
    reviewRef.current = review;
    setCheckoutReview(review);
  }

  function closeCheckoutReview() {
    if (!reviewRef.current) return;
    reviewRef.current = null;
    setCheckoutReview(null);
  }

  function confirmCheckoutReview(review: CheckoutReview) {
    if (reviewRef.current !== review || !sessionIsCurrent() || !navigation.isFocused() ||
        appStateRef.current !== 'active') return;
    if (cartRevisionRef.current !== review.intent.revision) {
      closeCheckoutReview();
      setActionError(t.cart.checkoutReviewChanged);
      void loadCart();
      return;
    }
    closeCheckoutReview();
    return submitCheckoutIntent(review);
  }

  async function checkCheckoutStatus(key: string, pending?: CheckoutIntent) {
    if (pending && (journalFailed.current || journalReading.current ||
        key !== pending.key || !sameCheckoutIntent(checkoutJournalRef.current?.pending, pending))) return;
    const operation = beginPaymentOperation('recover');
    if (!operation) return;
    if (pending) setPreviousCheckoutNotice('');
    const setNotice = !pending && checkoutJournalRef.current?.pending ? setPreviousCheckoutNotice : setCheckoutNotice;
    setNotice('');
    try {
      const response = requireMatchingCheckout(await getCheckout(key, authSession), key);
      if (pending) await finishCheckoutIntent(pending, response, operation.isCurrent);
      else await rememberCheckoutResult(response, operation.isCurrent);
    } catch (error) {
      if (!operation.isCurrent()) return;
      const { code } = checkoutError(error);
      if (pending && code === 'checkout_abandoned') {
        try {
          await finishCheckoutIntent(pending, null, operation.isCurrent);
        } catch {
          // Keep the local record for a later recovery attempt.
        }
      } else {
        setNotice(t.cart.checkoutUnknown);
      }
    } finally {
      operation.finish();
    }
  }

  async function discardCheckoutIntent(intent: CheckoutIntent) {
    if (journalFailed.current || journalReading.current ||
        !sameCheckoutIntent(checkoutJournalRef.current?.pending, intent)) return;
    const operation = beginPaymentOperation('discard');
    if (!operation) return;
    setPreviousCheckoutNotice('');
    try {
      const result = await discardCheckout(intent, authSession);
      const response = 'code' in result && result.code === 'checkout_abandoned'
        ? null : requireMatchingCheckout(result as CheckoutResponse, intent.key, true);
      await finishCheckoutIntent(intent, response, operation.isCurrent);
    } catch {
      if (operation.isCurrent()) setCheckoutNotice(t.cart.checkoutDiscardUnknown);
    } finally {
      operation.finish();
    }
  }

  function confirmDiscardCheckout(intent: CheckoutIntent) {
    if (operationRef.current || discardConfirmation.current || journalFailed.current ||
        journalReading.current || !sessionIsCurrent() || !navigation.isFocused() ||
        !sameCheckoutIntent(checkoutJournalRef.current?.pending, intent)) return;
    const token = {};
    discardConfirmation.current = token;
    const reviewedFocus = focusVersion.current;
    const close = () => {
      if (discardConfirmation.current !== token) return false;
      discardConfirmation.current = null;
      return true;
    };
    Alert.alert(t.cart.checkoutDiscard, t.cart.checkoutDiscardMessage, [
      { text: t.common.cancel, style: 'cancel', onPress: close },
      { text: t.cart.checkoutDiscard, style: 'destructive', onPress: () => {
        if (close() && focusVersion.current === reviewedFocus) {
          void discardCheckoutIntent(intent);
        }
      } },
    ], { cancelable: true, onDismiss: close });
  }

  async function continueCheckoutPayment(key: string) {
    const operation = beginPaymentOperation('continue');
    if (!operation) return;
    const setNotice = checkoutJournalRef.current?.pending ? setPreviousCheckoutNotice : setCheckoutNotice;
    setNotice('');
    try {
      let response = requireMatchingCheckout(await getCheckout(key, authSession), key);
      if (!operation.isCurrent()) return;
      let setupFailed = false;
      if (response.payment_state === 'not_started' && checkoutPayment(response)?.restriction === 'none') {
        try {
          await initializeCheckoutPayment(key, authSession);
        } catch {
          // The request may have reached the server. Recover its authoritative state.
          setupFailed = true;
        }
        if (!operation.isCurrent()) return;
        response = requireMatchingCheckout(await getCheckout(key, authSession), key);
      }
      await rememberCheckoutResult(response, operation.isCurrent);
      if (operation.isCurrent() && setupFailed && response.payment_state === 'not_started') {
        setNotice(t.cart.checkoutPaymentUnavailable);
      }
      if (!operation.isCurrent() || response.payment_state !== 'ready') return;
      const session = response.payment;
      const next = checkoutPayment(response);
      if (!session || !next || next.restriction !== 'none' || paymentStorageState !== 'ready') return;
      const saved = await savePaymentRecord(next);
      if (!operation.isCurrent() || !saved) return;
      displayPayment(next);
      setPaymentModalNotice('');
      if (session.gateway === 'khalti') {
        await openKhaltiPayment(next, operation.isCurrent);
      } else if (session.payment_url && esewaBridgeUrl(response) === session.payment_url) {
        try {
          await Linking.openURL(session.payment_url);
        } catch {
          if (operation.isCurrent()) setPaymentModalNotice(t.cart.paymentOpenUrlFailed);
        }
      } else {
        setPaymentModalNotice(t.cart.paymentOpenUrlFailed);
      }
    } catch {
      if (operation.isCurrent()) setNotice(t.cart.checkoutUnknown);
    } finally {
      operation.finish();
    }
  }

  const checkoutHandlers = useRef({ checkCheckoutStatus, recoveredCheckout });
  checkoutHandlers.current = { checkCheckoutStatus, recoveredCheckout };
  useEffect(() => {
    const pending = checkoutJournal?.pending;
    if (pending) void checkoutHandlers.current.checkCheckoutStatus(pending.key, pending);
  }, [checkoutJournal?.pending?.key]);

  useEffect(() => navigation.addListener('focus', () => {
    const pending = checkoutJournalRef.current?.pending;
    const { checkCheckoutStatus: check, recoveredCheckout: recovered } = checkoutHandlers.current;
    if (pending) void check(pending.key, pending);
    else if (recovered && recovered.payment_method !== 'cod') void check(recovered.checkout_key);
  }), [navigation]);

  const handleVerifyPayment = async () => {
    const payment = activePaymentRef.current;
    if (!payment) return;
    const operation = beginPaymentOperation('verify');
    if (!operation) return;
    displayPayment({...payment, verifiedState: 'unknown'});
    setPaymentModalNotice('');
    try {
      await verifyActivePayment(payment, operation.isCurrent);
    } finally {
      operation.finish();
    }
  };

  const handleSelectPayment = async (record: PaymentRecoveryRecord) => {
    if (paymentStorageState === 'loading') return;
    const operation = beginPaymentOperation('verify');
    if (!operation) return;
    const payment: ActivePayment = {
      ...record,
      verifiedState: 'unknown',
      receiptConfirmed: confirmedReceiptsRef.current.has(record.transactionUuid),
    };
    displayPayment(payment);
    setPaymentModalNotice('');
    try {
      await verifyActivePayment(payment, operation.isCurrent);
    } finally {
      operation.finish();
    }
  };

  const recoveryHandlers = useRef({ handleVerifyPayment, handleSelectPayment });
  recoveryHandlers.current = { handleVerifyPayment, handleSelectPayment };
  useEffect(() => {
    if (paymentStorageState !== 'ready' || !checkoutJournal || checkoutJournal.pending || recoveryStarted.current) return;
    recoveryStarted.current = true;
    const existing = paymentRecordsRef.current[0];
    if (existing) void recoveryHandlers.current.handleSelectPayment(existing);
  }, [checkoutJournal, paymentStorageState]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasBackgrounded = appStateRef.current === 'background' || appStateRef.current === 'inactive';
      appStateRef.current = nextState;
      if (nextState === 'background' || nextState === 'inactive') {
        focusVersion.current += 1;
        closeCheckoutReview();
        discardConfirmation.current = null;
      }
      if (wasBackgrounded && nextState === 'active') {
        if (activePaymentRef.current) {
          void recoveryHandlers.current.handleVerifyPayment();
        } else {
          const pending = checkoutJournalRef.current?.pending;
          const { checkCheckoutStatus: check, recoveredCheckout: recovered } = checkoutHandlers.current;
          if (pending) void check(pending.key, pending);
          else if (recovered && recovered.payment_method !== 'cod') void check(recovered.checkout_key);
        }
      }
    });
    return () => subscription.remove();
  }, []);

  const handleReopenPaymentPage = async () => {
    const payment = activePaymentRef.current;
    if (!payment || paymentStorageState !== 'ready' ||
        !recoveredPaymentActions(payment.gateway, payment.restriction, payment.verifiedState).canReopen) return;
    const operation = beginPaymentOperation('resume');
    if (!operation) return;
    displayPayment({...payment, verifiedState: 'unknown'});
    setPaymentModalNotice('');
    try {
      await openKhaltiPayment(payment, operation.isCurrent);
    } finally {
      operation.finish();
    }
  };

  const handleCancelPayment = async () => {
    const payment = activePaymentRef.current;
    if (!payment || !recoveredPaymentActions(payment.gateway, payment.restriction, payment.verifiedState).canCancel) return;
    const operation = beginPaymentOperation('cancel');
    if (!operation) return;
    displayPayment({...payment, verifiedState: 'unknown'});
    setPaymentModalNotice('');
    try {
      const response = await cancelPayment(payment.transactionUuid);
      if (!operation.isCurrent()) return;
      if (response.transaction_uuid !== payment.transactionUuid || response.status !== 'canceled') {
        throw new Error(t.cart.paymentVerifyError);
      }
      await rememberRestriction(payment, 'closed');
      if (!operation.isCurrent()) return;
      displayPayment(null);
      void loadCart();
      Alert.alert(t.cart.paymentCanceledTitle, t.cart.paymentCanceledMessage);
    } catch (error) {
      if (!operation.isCurrent()) return;
      const restriction = axios.isAxiosError(error)
        ? paymentRestrictionFromResponse(error.response?.status, error.response?.data)
        : 'none';
      if (restriction === 'reconciliation_required') {
        await rememberRestriction(payment, restriction);
      } else {
        reportPaymentError(error);
      }
    } finally {
      operation.finish();
    }
  };

  const viewPaymentOrders = () => {
    if (operationRef.current) return;
    displayPayment(null);
    openPurchases();
  };

  const focusCheckoutRecovery = () => {
    if (!sessionIsCurrent() || !navigation.isFocused()) return;
    const target = findNodeHandle(checkoutHeading.current);
    if (target) AccessibilityInfo.setAccessibilityFocus(target);
  };

  const closePaymentModal = () => {
    if (operationRef.current) return;
    displayPayment(null);
    if (Platform.OS === 'android') requestAnimationFrame(focusCheckoutRecovery);
  };

  const paymentActions = recoveredPaymentActions(
    pendingPayment?.gateway,
    pendingPayment?.restriction ?? 'closed',
    pendingPayment?.verifiedState ?? 'unknown',
  );
  const receiptDisplay = paymentReceiptDisplay(
    pendingPayment?.restriction ?? 'none',
    pendingPayment?.receiptConfirmed ?? false,
  );
  const isRecoveryView = !paymentActions.showPaymentInstructions;
  const hasPaymentOperation = paymentOperation !== null;
  const checkingOut = paymentOperation === 'checkout';
  const pendingIntent = checkoutJournal?.pending;
  const originalReview = pendingIntent && confirmedCheckoutForm.current &&
    sameCheckoutIntent(pendingIntent, confirmedCheckoutForm.current.intent)
    ? confirmedCheckoutForm.current : null;
  const canRetryCheckout = originalReview && originalReview.intent.revision === cart.cart_revision &&
    (originalReview.payload.payment_method === 'cod' || paymentStorageState === 'ready');
  const darkPrimary = isDark ? { backgroundColor: colors.primaryDark } : undefined;

  function checkoutTerms(review: CheckoutReview) {
    const { payload, pickupShops, total } = review;
    const delivery = payload.fulfillment_type === 'delivery';
    const rows = [
      [t.cart.fulfillmentSectionTitle, delivery ? t.cart.fulfillmentDeliveryTitle : t.cart.fulfillmentPickupTitle],
      [t.cart.recipientName, payload.recipient_name],
      [t.cart.checkoutContactPhone, `${t.cart.phonePrefix} ${payload.delivery_phone}`],
      ...(delivery ? [
        [t.cart.checkoutDeliveryAddress, [payload.delivery_address, localizeCity(payload.delivery_city, language),
          t.cart.provinceKoshi].filter(Boolean).join(', ')],
        [t.cart.addressLabelTitle, payload.address_label === 'office' ? t.cart.addressOffice : t.cart.addressHome],
        [t.cart.deliveryFeeLabel, t.cart.freeLabel],
      ] : [
        [t.cart.checkoutPickupShops, pickupShops.join('\n')],
        [t.cart.checkoutContactRegion, [localizeCity(payload.delivery_city, language), t.cart.provinceKoshi].join(', ')],
      ]),
      [t.cart.paymentMethodLabel, getPaymentMethodLabel(payload.payment_method ?? 'cod')],
      [t.cart.checkoutCustomerNote, payload.customer_note],
      [t.cart.totalInclTaxLabel, formatCurrencyNPR(total, t.marketplace.currencyPrefix, language)],
    ];
    return (
      <View style={styles.checkoutTerms}>
        {rows.map(([label, value]) => value ? (
          <View key={label} accessible accessibilityLabel={`${label}, ${value}`} style={styles.checkoutTerm}>
            <Text style={styles.modalMessage}>{label}</Text>
            <Text style={styles.checkoutTermValue}>{value}</Text>
          </View>
        ) : null)}
      </View>
    );
  }

  function focusText(ref: React.RefObject<React.ComponentRef<typeof Text> | null>) {
    if (!sessionIsCurrent() || !navigation.isFocused()) return;
    const target = findNodeHandle(ref.current);
    if (target) AccessibilityInfo.setAccessibilityFocus(target);
  }

  function dismissCheckoutReview() {
    closeCheckoutReview();
    if (Platform.OS !== 'ios') requestAnimationFrame(() => focusText(checkoutTotalLabel));
  }

  const reviewModal = (
    <Modal
      visible={Boolean(checkoutReview)}
      animationType="none"
      onShow={() => focusText(reviewHeading)}
      onDismiss={() => { if (!checkoutJournalRef.current?.pending && !operationRef.current) focusText(checkoutTotalLabel); }}
      onRequestClose={dismissCheckoutReview}
    >
      {checkoutReview && <ScrollView
        accessibilityViewIsModal
        style={styles.container}
        contentContainerStyle={[styles.scrollContent, {
          paddingTop: Math.max(insets.top, SPACING.md),
          paddingBottom: Math.max(insets.bottom, SPACING.md),
        }]}
      >
        <Card>
          <Text ref={reviewHeading} accessibilityRole="header" style={styles.modalTitle}>{t.cart.checkoutReview}</Text>
          {checkoutTerms(checkoutReview)}
          {cart.cart_revision !== checkoutReview.intent.revision && (
            <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>{t.cart.checkoutReviewChanged}</Text>
          )}
          <View style={styles.modalActions}>
            <Button
              title={t.cart.checkoutConfirm}
              onPress={() => void confirmCheckoutReview(checkoutReview)}
              disabled={cart.cart_revision !== checkoutReview.intent.revision}
              style={darkPrimary}
              fullWidth
            />
            <Button title={t.cart.checkoutEdit} onPress={dismissCheckoutReview} variant="secondary" fullWidth />
          </View>
        </Card>
      </ScrollView>}
    </Modal>
  );

  const heldCheckout = pendingIntent || checkoutStorageError ? unpersistedCheckoutResult : null;
  const previousCheckout = recoveredCheckout?.checkout_key === heldCheckout?.checkout_key ? null : recoveredCheckout;
  const recoveredPayment = previousCheckout ? checkoutPayment(previousCheckout) : null;
  const state = recoveredPayment?.restriction === 'reconciliation_required'
    ? 'reconciliation_required' : previousCheckout?.payment_state;
  const checkoutStatusText =
    state === 'reconciliation_required' ? (recoveredPayment?.receiptConfirmed
      ? t.cart.paymentReconciliationInstructions : t.cart.paymentReceiptPreviouslyConfirmedInstructions)
      : state === 'dispatching' ? t.cart.checkoutPaymentStarting
      : state === 'uncertain' ? t.cart.checkoutPaymentUncertain
      : state === 'not_started' ? t.cart.checkoutPaymentNotStarted
      : state === 'ready' ? t.cart.checkoutPaymentReady
      : state === 'settled' ? t.cart.paymentSuccessTitle
      : state === 'cancelled' ? t.cart.paymentCanceledTitle
      : state === 'verification_required' ? t.cart.paymentRecoveryInstructions
      : state === 'unavailable' ? t.cart.checkoutPaymentUnavailable
      : state === 'not_applicable' ? t.cart.checkoutOrderPlaced : '';
  const checkoutAnnouncement = checkoutStorageError ? t.cart.checkoutStorageUnavailable
    : checkoutNotice || previousCheckoutNotice ||
      (pendingIntent ? t.cart.checkoutPendingMessage : checkoutStatusText);
  const showingPendingCheckout = checkingOut || Boolean(pendingIntent);
  const hadPendingCheckout = useRef(false);
  const lastCheckoutAnnouncement = useRef('');
  useEffect(() => {
    const shouldFocus = showingPendingCheckout || hadPendingCheckout.current;
    hadPendingCheckout.current = showingPendingCheckout;
    if (!shouldFocus) return;
    const frame = requestAnimationFrame(focusCheckoutRecovery);
    return () => cancelAnimationFrame(frame);
  }, [showingPendingCheckout]);

  useEffect(() => {
    if (!checkoutAnnouncement || checkoutAnnouncement === lastCheckoutAnnouncement.current ||
        !sessionIsCurrent() || !navigation.isFocused()) return;
    lastCheckoutAnnouncement.current = checkoutAnnouncement;
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(checkoutAnnouncement, { queue: true });
    }
  }, [checkoutAnnouncement, navigation, sessionIsCurrent]);

  const priorCheckoutKeys = checkoutJournal?.walletKeys.filter(
    (key) => key !== previousCheckout?.checkout_key && key !== heldCheckout?.checkout_key,
  ) ?? [];
  const checkoutRecovery = checkoutStorageError || checkingOut || pendingIntent || previousCheckout ||
    unpersistedCheckoutResult || checkoutNotice || previousCheckoutNotice ||
    priorCheckoutKeys.length > 0 ? (
      <Card>
        <Text ref={checkoutHeading} accessibilityRole="header" style={styles.modalTitle}>
          {pendingIntent || checkingOut ? t.cart.checkoutPendingTitle : t.cart.checkoutRecoveryTitle}
        </Text>
        <View style={styles.modalActions}>
          {checkoutStorageError && (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>{t.cart.checkoutStorageUnavailable}</Text>
              <Button title={t.common.retry} onPress={() => void loadJournal()} disabled={hasPaymentOperation} variant="secondary" />
            </>
          )}
          {checkoutNotice ? (
            <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>{checkoutNotice}</Text>
          ) : null}
          {checkingOut && !pendingIntent && (
            <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>{t.cart.checkoutSubmitting}</Text>
          )}
          {pendingIntent && (
            <>
              <Text accessibilityLiveRegion={checkoutNotice ? 'none' : 'polite'} style={styles.modalMessage}>
                {checkingOut ? t.cart.checkoutSubmitting : t.cart.checkoutPendingMessage}
              </Text>
              {originalReview ? (
                <>
                  <Text accessibilityRole="header" style={styles.checkoutTermValue}>{t.cart.checkoutOriginalTerms}</Text>
                  {checkoutTerms(originalReview)}
                  {!checkingOut && cart.cart_revision && originalReview.intent.revision !== cart.cart_revision &&
                    checkoutNotice !== t.cart.checkoutCartChanged && (
                    <Text style={styles.modalMessage}>{t.cart.checkoutCartChanged}</Text>
                  )}
                </>
              ) : (
                <Text style={styles.modalMessage}>{t.cart.checkoutTermsUnavailable}</Text>
              )}
              <Button
                title={t.cart.checkoutCheck}
                onPress={() => void checkCheckoutStatus(pendingIntent.key, pendingIntent)}
                loading={paymentOperation === 'recover'}
                disabled={hasPaymentOperation || checkoutStorageError}
                style={darkPrimary}
              />
              {canRetryCheckout && (
                <Button
                  title={t.cart.checkoutRetry}
                  onPress={() => void submitCheckoutIntent(originalReview, true)}
                  disabled={hasPaymentOperation || checkoutStorageError}
                  variant="secondary"
                />
              )}
              <Button
                title={t.cart.checkoutDiscard}
                onPress={() => confirmDiscardCheckout(pendingIntent)}
                loading={paymentOperation === 'discard'}
                disabled={hasPaymentOperation || checkoutStorageError}
                variant="destructiveOutline"
              />
            </>
          )}
          {unpersistedCheckoutResult && (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.checkoutTermValue}>{t.cart.checkoutOrderPlaced}</Text>
              <Button
                title={t.cart.paymentViewOrders}
                onPress={viewPaymentOrders}
                disabled={hasPaymentOperation}
                variant="secondary"
              />
            </>
          )}
          {pendingIntent && (previousCheckout || priorCheckoutKeys.length > 0 || previousCheckoutNotice) && (
            <Text accessibilityRole="header" style={styles.checkoutTermValue}>{t.cart.paymentPreviousTitle}</Text>
          )}
          {previousCheckoutNotice ? (
            <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>{previousCheckoutNotice}</Text>
          ) : null}
          {previousCheckout && (
            <>
              {state !== 'not_applicable' && state !== 'settled' && (
                <Text style={styles.checkoutTermValue}>{t.cart.checkoutOrderPlaced}</Text>
              )}
              <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>{checkoutStatusText}</Text>
              {(state === 'not_started' || state === 'ready') && recoveredPayment?.restriction === 'none' && (
                <Button
                  title={t.cart.checkoutContinuePayment}
                  onPress={() => void continueCheckoutPayment(previousCheckout.checkout_key)}
                  disabled={hasPaymentOperation || paymentStorageState !== 'ready'}
                  loading={paymentOperation === 'continue'}
                  style={darkPrimary}
                />
              )}
              {recoveredPayment && (state === 'reconciliation_required' || state === 'verification_required' ||
                (state === 'ready' && recoveredPayment.restriction !== 'none')) && (
                <Button
                  title={t.cart.paymentRecoveryTitle}
                  onPress={() => void handleSelectPayment(recoveredPayment)}
                  disabled={hasPaymentOperation || paymentStorageState !== 'ready'}
                />
              )}
              {(state === 'dispatching' || state === 'uncertain' || state === 'unavailable') && (
                <Button
                  title={t.cart.checkoutCheck}
                  onPress={() => void checkCheckoutStatus(previousCheckout.checkout_key)}
                  loading={paymentOperation === 'recover'}
                  disabled={hasPaymentOperation}
                  style={darkPrimary}
                />
              )}
              <Button
                title={t.cart.paymentViewOrders}
                onPress={viewPaymentOrders}
                disabled={hasPaymentOperation}
                variant="secondary"
              />
            </>
          )}
          {priorCheckoutKeys.map((key) => (
            <Button
              key={key}
              title={t.cart.checkoutPrevious.replace('{reference}', key.slice(-8))}
              onPress={() => void checkCheckoutStatus(key)}
              disabled={hasPaymentOperation}
              variant="secondary"
            />
          ))}
        </View>
      </Card>
    ) : null;

  const earlierPaymentRecords = paymentRecords.filter(
    (record) => record.transactionUuid !== heldCheckout?.payment?.transaction_uuid,
  );
  const previousPayments = earlierPaymentRecords.length > 0 || paymentStorageState === 'error' ? (
    <Card>
      <Text style={styles.modalTitle}>{t.cart.paymentPreviousTitle}</Text>
      {earlierPaymentRecords.some((record) => record.restriction === 'reconciliation_required' ||
          record.restriction === 'verification_required') && (
        <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>
          {t.cart.paymentRecoveryInstructions}
        </Text>
      )}
      {paymentStorageState === 'error' && (
        <Button title={t.common.retry} onPress={() => void loadPaymentRecords()} variant="secondary"
          disabled={hasPaymentOperation} fullWidth />
      )}
      <View style={styles.modalActions}>
        {earlierPaymentRecords.map((record) => (
          <View key={record.transactionUuid}>
            {record.restriction === 'reconciliation_required' && (
              <Text style={styles.modalMessage}>
                {confirmedReceiptsRef.current.has(record.transactionUuid) ? t.cart.paymentReceivedTitle
                  : t.cart.paymentReceiptPreviouslyConfirmedTitle}
              </Text>
            )}
            <Button
              title={t.cart.paymentPreviousAction.replace('{reference}', record.transactionUuid.slice(-8))}
              onPress={() => void handleSelectPayment(record)}
              variant="secondary"
              disabled={hasPaymentOperation || paymentStorageState === 'loading'}
              fullWidth
            />
          </View>
        ))}
      </View>
    </Card>
  ) : null;

  const paymentModal = (
    <Modal
      visible={Boolean(pendingPayment)}
      transparent
      animationType="fade"
      onRequestClose={closePaymentModal}
      onDismiss={focusCheckoutRecovery}
    >
      <View style={styles.modalBackdrop}>
        <ScrollView style={styles.modalCard} contentContainerStyle={styles.modalCardContent}>
          <View style={styles.modalHeaderRow}>
            <View style={styles.modalGatewayBadge}>
              <AppIcon
                name={
                  pendingPayment?.gateway === 'khalti' ? 'credit-card' : 'wallet'
                }
                size={ICON_SIZES.sm}
                color={activeOnLightTint}
              />
              <Text style={styles.modalGatewayText}>
                {pendingPayment?.gateway ? getPaymentMethodLabel(pendingPayment.gateway) : ''}
              </Text>
            </View>
          </View>

          <Text accessibilityRole="header" style={styles.modalTitle}>
            {receiptDisplay === 'confirmed' ? t.cart.paymentReceivedTitle
              : receiptDisplay === 'last_confirmed' ? t.cart.paymentReceiptPreviouslyConfirmedTitle
                : isRecoveryView ? t.cart.paymentRecoveryTitle : t.cart.completePaymentTitle}
          </Text>
          <Text accessibilityLiveRegion="polite" style={styles.modalMessage}>
            {receiptDisplay === 'confirmed' ? t.cart.paymentReconciliationInstructions
              : receiptDisplay === 'last_confirmed' ? t.cart.paymentReceiptPreviouslyConfirmedInstructions
                : isRecoveryView ? t.cart.paymentRecoveryInstructions : t.cart.completePaymentInstructions}
          </Text>

          {!isRecoveryView && pendingPayment?.amount ? (
            <View style={styles.modalAmountBox}>
              <Text style={styles.modalAmountLabel}>
                {t.cart.paymentAmountLabel}
              </Text>
              <Text style={styles.modalAmountValue}>
                {formatCurrencyNPR(
                  pendingPayment.amount,
                  t.marketplace.currencyPrefix,
                  language,
                )}
              </Text>
            </View>
          ) : null}

          {paymentModalNotice ? (
            <View
              accessibilityLiveRegion="polite"
              style={[
                styles.modalNoticeBox,
                paymentModalNoticeTone === 'error'
                  ? styles.modalNoticeError
                  : styles.modalNoticeWarning,
              ]}
            >
              <AppIcon
                name="alert"
                size={ICON_SIZES.sm}
                color={
                  paymentModalNoticeTone === 'error'
                    ? colors.errorDark
                    : colors.warning
                }
              />
              <Text
                style={[
                  styles.modalNoticeText,
                  paymentModalNoticeTone === 'error'
                    ? styles.modalNoticeTextError
                    : styles.modalNoticeTextWarning,
                ]}
              >
                {paymentModalNotice}
              </Text>
            </View>
          ) : null}

          <View style={styles.modalActions}>
            <Button
              title={isRecoveryView ? t.cart.paymentRecoveryTitle : t.cart.verifyPayment}
              onPress={() => void handleVerifyPayment()}
              variant="primary"
              fullWidth
              loading={paymentOperation === 'verify'}
              disabled={hasPaymentOperation}
              icon={
                <AppIcon
                  name="check-circle"
                  size={ICON_SIZES.sm}
                  color={colors.textOnPrimary}
                />
              }
            />
            {paymentActions.canReopen && paymentStorageState === 'ready' && (
              <Button
              title={t.cart.reopenPaymentPage}
              onPress={handleReopenPaymentPage}
              variant="secondary"
              fullWidth
              loading={paymentOperation === 'resume'}
              disabled={hasPaymentOperation}
              icon={
                <AppIcon
                  name="open-in-new"
                  size={ICON_SIZES.sm}
                  color={colors.secondary}
                />
              }
              />
            )}
            {paymentActions.canCancel && (
              <Button
              title={t.cart.cancelPayment}
              onPress={handleCancelPayment}
              variant="destructiveOutline"
              fullWidth
              loading={paymentOperation === 'cancel'}
              disabled={hasPaymentOperation}
              />
            )}
            <Button
              title={t.cart.paymentViewOrders}
              onPress={viewPaymentOrders}
              variant="secondary"
              disabled={hasPaymentOperation}
              fullWidth
            />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );

  const selectedMethodLabel = getPaymentMethodLabel(paymentMethod);
  if (checkingOut || pendingIntent || checkoutStorageError) {
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.scrollContent, {
          paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl,
        }]}
      >
        {checkoutRecovery}
        {previousPayments}
        {paymentModal}
      </ScrollView>
    );
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
          {checkoutRecovery}
          <SkeletonCard />
          <SkeletonCard />
        </View>
        {paymentModal}
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={styles.centerContainer}>
        <ErrorState
          message={loadError}
          retryLabel={t.common.retry}
          onRetry={loadCart}
          retrying={refreshing}
        />
        {checkoutRecovery}
        {previousPayments}
        {paymentModal}
      </View>
    );
  }

  if (cart.items.length === 0) {
    return (
      <View style={styles.container}>
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.emptyWrap}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >
          {checkoutRecovery}
          {previousPayments}
          <EmptyState
            iconName="cart"
            title={t.cart.emptyTitle}
            message={t.cart.emptyMessage}
            actionLabel={t.cart.browseMarketplace}
            onAction={() =>
              navigation.navigate('MainTabs', { screen: 'MarketplaceTab' })
            }
          />
        </ScrollView>
        {paymentModal}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        accessibilityElementsHidden={Boolean(checkoutReview)}
        importantForAccessibility={checkoutReview ? 'no-hide-descendants' : 'auto'}
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <FeedbackBanner message={actionError} variant="error" />
        {checkoutRecovery}

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionCount}>
            {t.cart.itemsInCart.replace(
              '{count}',
              language === 'ne'
                ? toNepaliDigits(cart.item_count)
                : String(cart.item_count),
            )}
          </Text>
          <Pressable
            onPress={handleClearCart}
            disabled={hasPaymentOperation || !checkoutJournal}
            accessibilityRole="button"
            accessibilityLabel={t.cart.clearCart}
            style={({ pressed }) => [
              styles.clearLinkBtn,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon name="trash" size={ICON_SIZES.xs} color={colors.errorDark} />
            <Text style={styles.clearLinkText}>{t.cart.clearCart}</Text>
          </Pressable>
        </View>

        {/* Cart Items */}
        {cart.items.map((item) => {
          const product = item.product_detail;
          const name = getLocalizedProductName(product, language);
          const isBusy = mutatingId === item.id || !checkoutJournal || hasPaymentOperation;
          const unitPriceLabel = formatCurrencyNPR(
            product.effective_price,
            t.marketplace.currencyPrefix,
            language,
          );
          const lineTotalLabel = formatCurrencyNPR(
            item.line_total,
            t.marketplace.currencyPrefix,
            language,
          );
          const shopCityDisplay = localizeCity(product.shop_city, language);
          const itemQtyDisplay =
            language === 'ne'
              ? toNepaliDigits(item.quantity)
              : String(item.quantity);

          return (
            <Card key={item.id} variant="default" padding="md" style={styles.itemCard}>
              <View style={styles.itemTopRow}>
                <Pressable
                  onPress={() =>
                    navigation.navigate('ProductDetail', { productId: product.id })
                  }
                  style={styles.itemTitleCol}
                >
                  <Text numberOfLines={2} style={styles.itemTitle}>
                    {name}
                  </Text>
                  <View style={styles.shopMetaRow}>
                    <AppIcon
                      name="storefront"
                      size={ICON_SIZES.xs}
                      color={colors.textSecondary}
                    />
                    <Text numberOfLines={1} style={styles.shopMetaText}>
                      {product.shop_name}
                      {shopCityDisplay ? ` · ${shopCityDisplay}` : ''}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => handleRemoveItem(item)}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.cart.removeItem}: ${name}`}
                  style={({ pressed }) => [
                    styles.removeIconBtn,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <AppIcon name="trash" size={ICON_SIZES.sm} color={colors.errorDark} />
                </Pressable>
              </View>

              <View style={styles.itemBottomRow}>
                <View style={styles.priceStack}>
                  <Text style={styles.unitLabel}>{unitPriceLabel}</Text>
                  <Text style={styles.lineTotalLabel}>
                    {t.cart.itemSubtotal}: {lineTotalLabel}
                  </Text>
                </View>

                <View style={styles.stepperGroup}>
                  <Pressable
                    onPress={() => handleUpdateQty(item, item.quantity - 1)}
                    disabled={isBusy || item.quantity <= 1}
                    accessibilityRole="button"
                    accessibilityLabel={t.cart.decreaseQty}
                    style={({ pressed }) => [
                      styles.stepperBtn,
                      (isBusy || item.quantity <= 1) && styles.stepperBtnDisabled,
                      pressed && !isBusy && item.quantity > 1 && styles.pressedFade,
                    ]}
                  >
                    <AppIcon
                      name="minus"
                      size={ICON_SIZES.sm}
                      color={
                        isBusy || item.quantity <= 1
                          ? colors.textMuted
                          : colors.textPrimary
                      }
                    />
                  </Pressable>

                  <Text style={styles.qtyValue} maxFontSizeMultiplier={1.4}>
                    {itemQtyDisplay}
                  </Text>

                  <Pressable
                    onPress={() => handleUpdateQty(item, item.quantity + 1)}
                    disabled={isBusy || item.quantity >= product.stock}
                    accessibilityRole="button"
                    accessibilityLabel={t.cart.increaseQty}
                    style={({ pressed }) => [
                      styles.stepperBtn,
                      (isBusy || item.quantity >= product.stock) &&
                        styles.stepperBtnDisabled,
                      pressed &&
                        !isBusy &&
                        item.quantity < product.stock &&
                        styles.pressedFade,
                    ]}
                  >
                    <AppIcon
                      name="plus"
                      size={ICON_SIZES.sm}
                      color={
                        isBusy || item.quantity >= product.stock
                          ? colors.textMuted
                          : colors.textPrimary
                      }
                    />
                  </Pressable>
                </View>
              </View>
            </Card>
          );
        })}

        {/* Frequently Bought Together Strip */}
        <FrequentlyBoughtTogetherStrip
          products={recommendations}
          language={language}
          title={t.ai.frequentlyBoughtTitle}
          subtitle={t.ai.frequentlyBoughtSubtitle}
          currencyPrefix={t.marketplace.currencyPrefix}
          addLabel={t.ai.addOne}
          addingProductId={addingRecId}
          onPressProduct={(id) =>
            navigation.navigate('ProductDetail', { productId: id })
          }
          onAddProduct={handleAddRecommendedProduct}
        />

        {/* Card 1: Delivery or Pickup Selector */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.cart.fulfillmentSectionTitle}
            icon={<AppIcon name="truck" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <View style={styles.fulfillmentRow}>
            {(
              [
                {
                  key: 'delivery' as FulfillmentType,
                  title: t.cart.fulfillmentDeliveryTitle,
                  sub: t.cart.fulfillmentDeliverySub,
                  icon: 'truck' as const,
                },
                {
                  key: 'pickup' as FulfillmentType,
                  title: t.cart.fulfillmentPickupTitle,
                  sub: t.cart.fulfillmentPickupSub,
                  icon: 'storefront' as const,
                },
              ]
            ).map((opt) => {
              const selected = fulfillmentType === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setFulfillmentType(opt.key)}
                  disabled={checkingOut}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.fulfillmentCard,
                    selected && styles.fulfillmentCardActive,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <View style={styles.fulfillmentCardTop}>
                    <AppIcon
                      name={opt.icon}
                      size={ICON_SIZES.md}
                      color={selected ? activeOnLightTint : colors.textSecondary}
                    />
                    {selected ? (
                      <AppIcon
                        name="check-circle"
                        size={ICON_SIZES.sm}
                        color={activeOnLightTint}
                      />
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.fulfillmentTitle,
                      selected && styles.fulfillmentTitleActive,
                    ]}
                  >
                    {opt.title}
                  </Text>
                  <Text style={styles.fulfillmentSub}>{opt.sub}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Card 2: Daraz-style Delivery Information */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={isDelivery ? t.cart.deliveryInfoTitle : t.cart.pickupInfoTitle}
            icon={<AppIcon name="pin" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <TextInput
            label={t.cart.recipientName}
            placeholder={t.cart.recipientNamePlaceholder}
            value={recipientName}
            onChangeText={setRecipientName}
            error={nameInlineError}
            required
            editable={!checkingOut}
          />

          <TextInput
            label={t.cart.deliveryPhone}
            placeholder={t.cart.phonePlaceholderShort}
            value={deliveryPhone}
            onChangeText={handlePhoneChange}
            onBlur={() => setPhoneTouched(true)}
            keyboardType="number-pad"
            maxLength={MAX_PHONE_DIGITS}
            leftAccessory={
              <View style={styles.phonePrefixBadge}>
                <Text style={styles.phonePrefixText}>{t.cart.phonePrefix}</Text>
              </View>
            }
            error={phoneInlineError}
            required
            editable={!checkingOut}
          />

          <Text style={styles.fieldLabel}>{t.cart.provinceLabel}</Text>
          <View style={styles.provinceRow}>
            <View style={styles.provinceChipActive}>
              <AppIcon name="check" size={ICON_SIZES.xs} color={activeOnLightTint} />
              <Text style={styles.provinceChipText}>{t.cart.provinceKoshi}</Text>
            </View>
          </View>

          <Text style={styles.fieldLabel}>{t.cart.deliveryCity} *</Text>
          <View style={styles.cityChipsRow}>
            {APP_CONFIG.SUPPORTED_CITIES.map((option) => {
              const selected = deliveryCity === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setDeliveryCity(option)}
                  disabled={checkingOut}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.cityChip,
                    selected && styles.cityChipActive,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <Text
                    style={[
                      styles.cityChipText,
                      selected && styles.cityChipTextActive,
                    ]}
                  >
                    {localizeCity(option, language)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {isDelivery ? (
            <>
              <TextInput
                label={t.cart.areaLabel}
                placeholder={t.cart.areaPlaceholder}
                value={deliveryArea}
                onChangeText={setDeliveryArea}
                error={areaInlineError}
                required
                editable={!checkingOut}
              />

              <TextInput
                label={t.cart.landmarkLabel}
                placeholder={t.cart.landmarkPlaceholder}
                value={deliveryLandmark}
                onChangeText={setDeliveryLandmark}
                error={landmarkInlineError}
                required
                editable={!checkingOut}
              />

              <Text style={styles.fieldLabel}>{t.cart.addressLabelTitle}</Text>
              <View style={styles.labelToggleRow}>
                {(
                  [
                    {
                      key: 'home' as AddressLabel,
                      label: t.cart.addressHome,
                      icon: 'home' as const,
                    },
                    {
                      key: 'office' as AddressLabel,
                      label: t.cart.addressOffice,
                      icon: 'briefcase' as const,
                    },
                  ]
                ).map((itemLabel) => {
                  const selected = addressLabel === itemLabel.key;
                  return (
                    <Pressable
                      key={itemLabel.key}
                      onPress={() => setAddressLabel(itemLabel.key)}
                      disabled={checkingOut}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={({ pressed }) => [
                        styles.addressLabelChip,
                        selected && styles.addressLabelChipActive,
                        pressed && styles.pressedFade,
                      ]}
                    >
                      <AppIcon
                        name={itemLabel.icon}
                        size={ICON_SIZES.sm}
                        color={selected ? colors.statusUpcomingText : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.addressLabelText,
                          selected && styles.addressLabelTextActive,
                        ]}
                      >
                        {itemLabel.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          <TextInput
            label={t.cart.customerNote}
            placeholder={t.cart.customerNotePlaceholder}
            value={customerNote}
            onChangeText={setCustomerNote}
            multiline
            numberOfLines={2}
            editable={!checkingOut}
          />
        </Card>

        {/* Card 3: Payment Method Selector */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.cart.paymentMethodSectionTitle}
            icon={<AppIcon name="wallet" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <View style={styles.paymentOptionsList}>
            {(
              [
                {
                  key: 'cod' as PaymentMethod,
                  title: t.cart.paymentCodTitle,
                  sub: t.cart.paymentCodSubtitle,
                  icon: 'cash' as const,
                },
                {
                  key: 'esewa' as PaymentMethod,
                  title: t.cart.paymentEsewaTitle,
                  sub: t.cart.paymentEsewaSubtitle,
                  icon: 'wallet' as const,
                },
                {
                  key: 'khalti' as PaymentMethod,
                  title: t.cart.paymentKhaltiTitle,
                  sub: t.cart.paymentKhaltiSubtitle,
                  icon: 'credit-card' as const,
                },
              ]
            ).map((opt) => {
              const selected = paymentMethod === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setPaymentMethod(opt.key)}
                  disabled={checkingOut}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.paymentOptionCard,
                    selected && styles.paymentOptionCardActive,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <View
                    style={[
                      styles.paymentOptionIconWrap,
                      selected && styles.paymentOptionIconWrapActive,
                    ]}
                  >
                    <AppIcon
                      name={opt.icon}
                      size={ICON_SIZES.md}
                      color={selected ? colors.primary : colors.textSecondary}
                    />
                  </View>

                  <View style={styles.paymentOptionTextCol}>
                    <Text
                      style={[
                        styles.paymentOptionTitle,
                        selected && styles.paymentOptionTitleActive,
                      ]}
                    >
                      {opt.title}
                    </Text>
                    <Text style={styles.paymentOptionSub}>{opt.sub}</Text>
                  </View>

                  {selected ? (
                    <AppIcon
                      name="check-circle"
                      size={ICON_SIZES.md}
                      color={activeOnLightTint}
                    />
                  ) : (
                    <View style={styles.radioOuter} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Card 4: Order Summary & Checkout CTA */}
        <Card variant="default" padding="lg" style={styles.sectionCard}>
          <SectionHeader
            title={t.cart.orderSummaryTitle}
            icon={<AppIcon name="receipt" size={ICON_SIZES.md} color={colors.secondary} />}
          />

          <View style={styles.summaryRows}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>
                {t.cart.itemsTotalRow.replace(
                  '{count}',
                  language === 'ne'
                    ? toNepaliDigits(cart.item_count)
                    : String(cart.item_count),
                )}
              </Text>
              <Text style={styles.summaryValue}>
                {formatCurrencyNPR(
                  cart.cart_total,
                  t.marketplace.currencyPrefix,
                  language,
                )}
              </Text>
            </View>

            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t.cart.deliveryFeeLabel}</Text>
              <Text style={styles.summaryFree}>{t.cart.freeLabel}</Text>
            </View>

            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{t.cart.paymentMethodLabel}</Text>
              <Text style={styles.summaryValue}>{selectedMethodLabel}</Text>
            </View>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.grandTotalRow}>
            <Text ref={checkoutTotalLabel} style={styles.grandTotalLabel}>{t.cart.totalInclTaxLabel}</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrencyNPR(
                cart.cart_total,
                t.marketplace.currencyPrefix,
                language,
              )}
            </Text>
          </View>

          <Button
            title={t.cart.checkoutReview}
            onPress={handleCheckout}
            variant="primary"
            fullWidth
            loading={checkingOut}
            disabled={!checkoutJournal || checkoutStorageError || hasPaymentOperation || refreshing ||
              mutatingId !== null || addingRecId !== null ||
              (paymentMethod !== 'cod' && paymentStorageState !== 'ready')}
            style={darkPrimary}
            icon={
              <AppIcon
                name="receipt"
                size={ICON_SIZES.sm}
                color={colors.textOnPrimary}
              />
            }
          />
        </Card>
        {previousPayments}
      </ScrollView>
      {reviewModal}
      {paymentModal}
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ThemeColors, isDark: boolean) {
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centerContainer: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    skeletonWrap: {
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    emptyWrap: {
      flexGrow: 1,
      justifyContent: 'center',
    },
    scrollContent: {
      padding: SPACING.md,
      flexGrow: 1,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    sectionCount: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    clearLinkBtn: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
    },
    clearLinkText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.errorDark,
    },
    itemCard: {
      marginBottom: SPACING.sm,
    },
    itemTopRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    itemTitleCol: {
      flex: 1,
      minWidth: 0,
    },
    itemTitle: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    shopMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.xxs,
    },
    shopMetaText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    removeIconBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemBottomRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
      paddingTop: SPACING.sm,
      borderTopWidth: BORDER_WIDTH.hairline,
      borderTopColor: colors.divider,
    },
    priceStack: {
      flexGrow: 1,
      minWidth: COMPONENT_SIZES.dayBadgeSize * 2.5,
    },
    unitLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
    },
    lineTotalLabel: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
      marginTop: SPACING.xxs,
    },
    stepperGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    stepperBtn: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.sm,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperBtnDisabled: {
      opacity: OPACITY.disabled,
    },
    qtyValue: {
      minWidth: SPACING.lg,
      textAlign: 'center',
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
    },
    sectionCard: {
      marginTop: SPACING.sm,
    },
    fulfillmentRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    fulfillmentCard: {
      flex: 1,
      minWidth: 0,
      minHeight: TOUCH_TARGET.min * 2,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      justifyContent: 'space-between',
      gap: SPACING.xs,
    },
    fulfillmentCardActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
    },
    fulfillmentCardTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    fulfillmentTitle: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    fulfillmentTitleActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    fulfillmentSub: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
    },
    phonePrefixBadge: {
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.xs,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    phonePrefixText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.secondary,
    },
    fieldLabel: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    provinceRow: {
      flexDirection: 'row',
      marginBottom: SPACING.md,
    },
    provinceChipActive: {
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.primary,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
    },
    provinceChipText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: activeOnLightTint,
    },
    cityChipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    cityChip: {
      minHeight: TOUCH_TARGET.min,
      minWidth: COMPONENT_SIZES.roleOptionMinWidth,
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    cityChipActive: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
      borderWidth: BORDER_WIDTH.focus,
    },
    cityChipText: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    cityChipTextActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.semibold,
    },
    labelToggleRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    addressLabelChip: {
      flex: 1,
      minHeight: TOUCH_TARGET.min,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      paddingHorizontal: SPACING.md,
    },
    addressLabelChipActive: {
      backgroundColor: colors.medallionBg,
      borderColor: colors.medallionRing,
      borderWidth: BORDER_WIDTH.medium,
    },
    addressLabelText: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textSecondary,
    },
    addressLabelTextActive: {
      color: colors.statusUpcomingText,
      fontWeight: FONT_WEIGHTS.bold,
    },
    summaryRows: {
      gap: SPACING.sm,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    summaryLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      flexShrink: 1,
    },
    summaryValue: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    summaryFree: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.success,
    },
    summaryDivider: {
      height: BORDER_WIDTH.hairline,
      backgroundColor: colors.divider,
      marginVertical: SPACING.md,
    },
    grandTotalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    grandTotalLabel: {
      ...TYPOGRAPHY.subtitle,
      color: colors.textPrimary,
      flex: 1,
    },
    grandTotalValue: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    paymentOptionsList: {
      gap: SPACING.sm,
    },
    paymentOptionCard: {
      minHeight: TOUCH_TARGET.min + SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      backgroundColor: colors.surfaceElevated,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.md,
    },
    paymentOptionCardActive: {
      backgroundColor: colors.primaryLight,
      borderWidth: BORDER_WIDTH.focus,
      borderColor: colors.primary,
    },
    paymentOptionIconWrap: {
      width: TOUCH_TARGET.min,
      height: TOUCH_TARGET.min,
      borderRadius: BORDER_RADIUS.md,
      backgroundColor: colors.surface,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    paymentOptionIconWrapActive: {
      borderColor: colors.primary,
    },
    paymentOptionTextCol: {
      flex: 1,
      minWidth: 0,
    },
    paymentOptionTitle: {
      ...TYPOGRAPHY.bodyLarge,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    paymentOptionTitleActive: {
      color: activeOnLightTint,
      fontWeight: FONT_WEIGHTS.bold,
    },
    paymentOptionSub: {
      ...TYPOGRAPHY.caption,
      color: colors.textSecondary,
      marginTop: SPACING.xxs,
    },
    radioOuter: {
      width: COMPONENT_SIZES.checkboxSize,
      height: COMPONENT_SIZES.checkboxSize,
      borderRadius: BORDER_RADIUS.full,
      borderWidth: BORDER_WIDTH.medium,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      flexShrink: 0,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: colors.modalBackdrop,
      justifyContent: 'center',
      alignItems: 'center',
      padding: SPACING.md,
    },
    modalCard: {
      width: '100%',
      maxWidth: COMPONENT_SIZES.authCardMaxWidth,
      maxHeight: '90%',
      flexGrow: 0,
      backgroundColor: colors.surface,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      ...SHADOWS.lg,
    },
    modalCardContent: {
      padding: SPACING.lg,
    },
    modalHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    modalGatewayBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.primaryLight,
      borderRadius: BORDER_RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
    },
    modalGatewayText: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.bold,
      color: activeOnLightTint,
    },
    checkoutTerms: {
      gap: SPACING.sm,
      marginVertical: SPACING.sm,
    },
    checkoutTerm: {
      gap: SPACING.xxs,
    },
    checkoutTermValue: {
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.semibold,
      color: colors.textPrimary,
    },
    modalTitle: {
      ...TYPOGRAPHY.title,
      color: colors.textPrimary,
      marginBottom: SPACING.xs,
    },
    modalMessage: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      marginBottom: SPACING.md,
    },
    modalAmountBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceElevated,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: BORDER_WIDTH.hairline,
      borderColor: colors.border,
      padding: SPACING.md,
      marginBottom: SPACING.md,
    },
    modalAmountLabel: {
      ...TYPOGRAPHY.body,
      color: colors.textSecondary,
      fontWeight: FONT_WEIGHTS.medium,
    },
    modalAmountValue: {
      ...TYPOGRAPHY.title,
      fontWeight: FONT_WEIGHTS.bold,
      color: colors.primary,
    },
    modalNoticeBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      padding: SPACING.sm,
      marginBottom: SPACING.md,
    },
    modalNoticeWarning: {
      backgroundColor: colors.warningLight,
    },
    modalNoticeError: {
      backgroundColor: colors.errorLight,
    },
    modalNoticeText: {
      flex: 1,
      minWidth: 0,
      ...TYPOGRAPHY.body,
      fontWeight: FONT_WEIGHTS.medium,
    },
    modalNoticeTextWarning: {
      color: colors.warning,
    },
    modalNoticeTextError: {
      color: colors.errorDark,
    },
    modalActions: {
      gap: SPACING.sm,
    },
    pressedFade: {
      opacity: OPACITY.pressed,
    },
  });
}
