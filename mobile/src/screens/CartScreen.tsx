import axios from 'axios';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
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
import {
  addToCart,
  cancelPayment,
  checkoutCart,
  clearCart,
  getCart,
  removeCartItem,
  resumePayment,
  updateCartItemQuantity,
  verifyPayment,
} from '../services/orderService';
import {
  AddressLabel,
  CartItem,
  CartResponse,
  FulfillmentType,
  PaymentMethod,
  Product,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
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

type PaymentOperation = 'checkout' | 'verify' | 'resume' | 'cancel';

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
  const { user } = useAuth();
  return <CartForAccount key={user?.id ?? 'anonymous'} navigation={navigation} />;
}

function CartForAccount({ navigation }: { navigation: any }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const activeOnLightTint = isDark ? colors.textPrimary : colors.primaryDark;

  const [cart, setCart] = useState<CartResponse>({
    items: [],
    item_count: 0,
    cart_total: '0.00',
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mutatingId, setMutatingId] = useState<number | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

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

  const loadCart = useCallback(async () => {
    setLoadError('');
    try {
      const data = await getCart();
      setCart(data);
      const firstProdId = data.items[0]?.product;
      if (firstProdId) {
        const cartProductIds = new Set(data.items.map((item) => item.product));
        const recRes = await getProductRecommendations(firstProdId).catch(() => ({
          product_id: firstProdId,
          recommendations: [],
        }));
        setRecommendations(
          (recRes.recommendations || []).filter(
            (rec) => !cartProductIds.has(rec.id),
          ),
        );
      } else {
        setRecommendations([]);
      }
    } catch (error) {
      setLoadError(
        extractReadableError(error, t.common.loadFailed, t.common.networkError),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t.common.loadFailed, t.common.networkError]);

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

  const handleUpdateQty = async (item: CartItem, nextQty: number) => {
    if (nextQty < 1 || nextQty > item.product_detail.stock) {
      return;
    }
    setActionError('');
    setMutatingId(item.id);
    try {
      await updateCartItemQuantity(item.id, nextQty);
      await loadCart();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleRemoveItem = async (item: CartItem) => {
    setActionError('');
    setMutatingId(item.id);
    try {
      await removeCartItem(item.id);
      await loadCart();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleClearCart = () => {
    Alert.alert(t.cart.clearConfirmTitle, t.cart.clearConfirmMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.cart.clearCart,
        style: 'destructive',
        onPress: async () => {
          setActionError('');
          try {
            await clearCart();
            setCart({ items: [], item_count: 0, cart_total: '0.00' });
          } catch (error) {
            setActionError(
              extractReadableError(error, t.common.error, t.common.networkError),
            );
          }
        },
      },
    ]);
  };

  const handleAddRecommendedProduct = async (recProduct: Product) => {
    if (!recProduct.is_available || recProduct.stock <= 0 || addingRecId !== null) {
      return;
    }
    setActionError('');
    setAddingRecId(recProduct.id);
    try {
      await addToCart({ product: recProduct.id, quantity: 1 });
      await loadCart();
    } catch (error) {
      setActionError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingRecId(null);
    }
  };

  useLayoutEffect(() => {
    mounted.current = true;
    const unsubscribe = navigation.addListener('blur', () => {
      focusVersion.current += 1;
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
    if (!storageKey) return;
    setPaymentStorageState('loading');
    try {
      const saved = decodePaymentRecoveries(await AsyncStorage.getItem(storageKey));
      if (!mounted.current) return;
      const records = [...paymentRecordsRef.current.map((entry) => ({
        transactionUuid: entry.transactionUuid,
        restriction: retainPaymentRestriction(
          entry.restriction,
          saved.find((record) => record.transactionUuid === entry.transactionUuid)?.restriction ?? 'none',
        ),
      })), ...saved.filter((entry) => !paymentRecordsRef.current.some(
        (record) => record.transactionUuid === entry.transactionUuid,
      ))];
      if (JSON.stringify(saved) !== JSON.stringify(records)) {
        await AsyncStorage.setItem(storageKey, JSON.stringify(records));
        if (!mounted.current) return;
      }
      paymentRecordsRef.current = records;
      setPaymentRecords(records);
      setPaymentStorageState('ready');
    } catch {
      if (mounted.current) setPaymentStorageState('error');
    }
  }, [storageKey]);

  useEffect(() => {
    void loadPaymentRecords();
  }, [loadPaymentRecords]);

  function displayPayment(payment: ActivePayment | null) {
    activePaymentRef.current = payment;
    setPendingPayment(payment);
  }

  function beginPaymentOperation(kind: PaymentOperation) {
    if (!storageKey || !mounted.current || !navigation.isFocused() || operationRef.current) return null;
    const token = {};
    operationRef.current = token;
    const focus = focusVersion.current;
    setPaymentOperation(kind);
    return {
      token,
      isCurrent: () => isCurrentPaymentOperation(
        token, operationRef.current, focus, focusVersion.current, mounted.current, navigation.isFocused(),
      ),
      finish: () => {
        if (operationRef.current !== token) return;
        operationRef.current = null;
        if (mounted.current) setPaymentOperation(null);
      },
    };
  }

  async function savePaymentRecords(records: PaymentRecoveryRecord[]) {
    if (!storageKey || !mounted.current) return false;
    paymentRecordsRef.current = records;
    setPaymentRecords(records);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(records));
      return true;
    } catch {
      if (mounted.current) setPaymentStorageState('error');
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
    navigation.navigate('MainTabs', {
      screen: 'OrdersTab',
      params: { justPlacedCount: payment.orderCount ?? 0 },
    });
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

  const handleCheckout = async () => {
    setActionError('');
    setSubmittedOnce(true);
    setPhoneTouched(true);

    const cleanName = recipientName.trim();
    const cleanArea = deliveryArea.trim();
    const cleanLandmark = deliveryLandmark.trim();

    if (!cleanName) {
      setActionError(t.cart.recipientRequired);
      return;
    }

    if (!NEPAL_MOBILE_REGEX.test(deliveryPhone)) {
      setActionError(t.cart.invalidNepalPhone);
      return;
    }

    if (isDelivery && (!cleanArea || !cleanLandmark)) {
      setActionError(t.common.required);
      return;
    }

    const composedAddress = isDelivery
      ? [cleanArea, cleanLandmark].filter(Boolean).join(', ')
      : t.cart.fulfillmentPickupTitle;

    if (paymentMethod !== 'cod' && paymentStorageState !== 'ready') {
      setActionError(t.cart.paymentRecoveryStorageError);
      return;
    }
    const operation = beginPaymentOperation('checkout');
    if (!operation) return;
    setCheckingOut(true);
    try {
      const response = await checkoutCart({
        recipient_name: cleanName,
        delivery_province: deliveryProvince,
        delivery_city: deliveryCity.trim(),
        delivery_area: cleanArea,
        delivery_landmark: cleanLandmark,
        delivery_address: composedAddress,
        delivery_phone: deliveryPhone,
        address_label: addressLabel,
        fulfillment_type: fulfillmentType,
        payment_method: paymentMethod,
        customer_note: customerNote.trim(),
      });

      if (!mounted.current || operationRef.current !== operation.token) return;
      if (response.payment) {
        const session = response.payment;
        const next: ActivePayment = {
          transactionUuid: session.transaction_uuid,
          gateway: session.gateway,
          amount: session.amount,
          orderCount: response.orders.length,
          restriction: 'none',
          verifiedState: 'unknown',
          receiptConfirmed: false,
        };
        const saved = await savePaymentRecord(next);
        if (!operation.isCurrent()) return;
        setCart({ items: [], item_count: 0, cart_total: '0.00' });
        displayPayment(next);
        setPaymentModalNotice(saved ? '' : t.cart.paymentRecoveryStorageError);
        if (!saved || !navigation.isFocused()) return;
        if (session.gateway === 'khalti') {
          await openKhaltiPayment(next, operation.isCurrent);
        } else if (AppState.currentState === 'active' && session.payment_url &&
            /^https?:\/\//.test(session.payment_url)) {
          try {
            await Linking.openURL(session.payment_url);
          } catch {
            if (operation.isCurrent()) setPaymentModalNotice(t.cart.paymentOpenUrlFailed);
          }
        } else {
          setPaymentModalNotice(t.cart.paymentOpenUrlFailed);
        }
        return;
      }

      if (!operation.isCurrent()) return;
      setCart({ items: [], item_count: 0, cart_total: '0.00' });
      navigation.navigate('MainTabs', {
        screen: 'OrdersTab',
        params: { justPlacedCount: response.orders.length },
      });
    } catch (error) {
      if (!operation.isCurrent()) return;
      const selectedGatewayLabel = getPaymentMethodLabel(paymentMethod);
      if (axios.isAxiosError(error) && error.response?.status === 503) {
        const title = t.cart.gatewayUnavailableTitle.replace(
          '{gateway}',
          selectedGatewayLabel,
        );
        const msg = t.cart.gatewayUnavailableMessage.replace(
          '{gateway}',
          selectedGatewayLabel,
        );
        setActionError(msg);
        Alert.alert(title, msg);
      } else if (axios.isAxiosError(error) && error.response?.status === 502) {
        const title = t.cart.gatewayErrorTitle.replace(
          '{gateway}',
          selectedGatewayLabel,
        );
        const msg = t.cart.gatewayErrorMessage.replace(
          '{gateway}',
          selectedGatewayLabel,
        );
        setActionError(msg);
        Alert.alert(title, msg);
      } else {
        setActionError(
          extractReadableError(error, t.common.error, t.common.networkError),
        );
      }
    } finally {
      if (mounted.current) setCheckingOut(false);
      operation.finish();
    }
  };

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
    if (paymentStorageState !== 'ready' || recoveryStarted.current) return;
    recoveryStarted.current = true;
    const existing = paymentRecordsRef.current[0];
    if (existing) void recoveryHandlers.current.handleSelectPayment(existing);
  }, [paymentStorageState]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasBackgrounded = appStateRef.current === 'background' || appStateRef.current === 'inactive';
      appStateRef.current = nextState;
      if (wasBackgrounded && nextState === 'active') {
        void recoveryHandlers.current.handleVerifyPayment();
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
    navigation.navigate('MainTabs', { screen: 'OrdersTab' });
  };

  const closePaymentModal = () => {
    if (!operationRef.current) displayPayment(null);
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
  const previousPayments = paymentRecords.length > 0 || paymentStorageState === 'error' ? (
    <Card>
      <Text style={styles.modalTitle}>{t.cart.paymentPreviousTitle}</Text>
      {paymentRecords.some((record) => record.restriction === 'reconciliation_required' ||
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
        {paymentRecords.map((record) => (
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
  const checkoutCtaLabel =
    paymentMethod === 'esewa'
      ? t.cart.payWithEsewa
      : paymentMethod === 'khalti'
        ? t.cart.payWithKhalti
        : t.cart.placeOrderCta;

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.skeletonWrap}>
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
            disabled={hasPaymentOperation || (paymentMethod !== 'cod' && paymentStorageState !== 'ready')}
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
          const isBusy = mutatingId === item.id || checkingOut;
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
            <Text style={styles.grandTotalLabel}>{t.cart.totalInclTaxLabel}</Text>
            <Text style={styles.grandTotalValue}>
              {formatCurrencyNPR(
                cart.cart_total,
                t.marketplace.currencyPrefix,
                language,
              )}
            </Text>
          </View>

          <Button
            title={checkoutCtaLabel}
            onPress={handleCheckout}
            variant="primary"
            fullWidth
            loading={checkingOut}
            disabled={checkingOut}
            icon={
              <AppIcon
                name={paymentMethod === 'cod' ? 'check' : 'open-in-new'}
                size={ICON_SIZES.sm}
                color={colors.textOnPrimary}
              />
            }
          />
        </Card>
        {previousPayments}
      </ScrollView>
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
