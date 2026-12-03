import React, {
  ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedbackBanner } from '../components/auth/AuthChrome';
import { AppIcon, Button, Card, SectionHeader } from '../components/ui';
import { APP_CONFIG } from '../constants/config';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COLORS,
  FONT_WEIGHTS,
  ICON_SIZES,
  OPACITY,
  SHADOWS,
  SPACING,
  TOUCH_TARGET,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  scanHandwrittenPujaList,
  sendAiChat,
} from '../services/aiService';
import { addToCart } from '../services/orderService';
import {
  AIScanListResponse,
  AISource,
  Product,
} from '../types/api';
import { toNepaliDigits } from '../utils/bsCalendar';
import { extractReadableError } from '../utils/errorMessages';
import {
  formatCurrencyNPR,
  formatQuantity,
  getLocalizedProductName,
  localizeCity,
} from '../utils/marketplaceUtils';

type AssistantTab = 'chat' | 'scan';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: AISource;
  suggestedProducts?: Product[];
}

function resolveInitialCity(userCity?: string): string {
  const cleaned = userCity?.trim();
  if (!cleaned) {
    return '';
  }
  const match = APP_CONFIG.SUPPORTED_CITIES.find(
    (c) => c.toLowerCase() === cleaned.toLowerCase(),
  );
  return match || '';
}

function resolveImageMimeType(asset: ImagePicker.ImagePickerAsset): 'image/jpeg' | 'image/png' {
  const rawMime = (asset.mimeType || '').toLowerCase();
  const uriLower = (asset.uri || '').toLowerCase();
  if (rawMime.includes('png') || uriLower.endsWith('.png')) {
    return 'image/png';
  }
  return 'image/jpeg';
}

export default function AiAssistantScreen({ route, navigation }: any) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t, language } = useLanguage();

  const festivalSlugParam: string = route?.params?.festivalSlug || '';
  const festivalNameParam: string = route?.params?.festivalName || '';
  const initialTab: AssistantTab =
    route?.params?.initialTab === 'scan' ? 'scan' : 'chat';

  const [activeTab, setActiveTab] = useState<AssistantTab>(initialTab);
  const [selectedCity, setSelectedCity] = useState<string>(() =>
    resolveInitialCity(user?.city),
  );
  const [budgetText, setBudgetText] = useState('');

  // Mode 1: Chat state
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatNotice, setChatNotice] = useState('');
  const [addingProductId, setAddingProductId] = useState<number | null>(null);
  const [addingKitMsgId, setAddingKitMsgId] = useState<string | null>(null);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [budgetFocused, setBudgetFocused] = useState(false);
  const chatScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // Mode 2: Vision Scan state
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<AIScanListResponse | null>(null);
  const [addingScannedKit, setAddingScannedKit] = useState(false);

  const quickPrompts = useMemo(
    () => [
      t.ai.promptDashain,
      t.ai.promptTihar,
      t.ai.promptShivaratri,
      t.ai.promptUdhauli,
    ],
    [
      t.ai.promptDashain,
      t.ai.promptShivaratri,
      t.ai.promptTihar,
      t.ai.promptUdhauli,
    ],
  );

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, []);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setIsKeyboardOpen(true);
      if (Platform.OS === 'android') {
        setAndroidKeyboardHeight(e.endCoordinates?.height || 0);
      }
      if (activeTab === 'chat') {
        scrollToBottom();
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setIsKeyboardOpen(false);
      if (Platform.OS === 'android') {
        setAndroidKeyboardHeight(0);
      }
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [activeTab, scrollToBottom]);

  const handleNewChat = useCallback(() => {
    if (sendingChat) {
      return;
    }
    setMessages([]);
    setInputText('');
    setChatError('');
    setChatNotice('');
    setAddingProductId(null);
    setAddingKitMsgId(null);
  }, [sendingChat]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight:
        activeTab === 'chat' && messages.length > 0
          ? () => (
              <Pressable
                onPress={handleNewChat}
                disabled={sendingChat}
                accessibilityRole="button"
                accessibilityLabel={t.ai.newChatLabel}
                style={({ pressed }) => [
                  styles.headerNewChatBtn,
                  sendingChat && styles.sendButtonDisabled,
                  pressed && !sendingChat && styles.pressedFade,
                ]}
              >
                <AppIcon
                  name="chat-plus"
                  size={ICON_SIZES.md}
                  color={COLORS.primary}
                />
              </Pressable>
            )
          : undefined,
    });
  }, [
    activeTab,
    handleNewChat,
    messages.length,
    navigation,
    sendingChat,
    t.ai.newChatLabel,
  ]);

  const handleSendChat = useCallback(
    async (overridePrompt?: string) => {
      const cleanMessage = (overridePrompt ?? inputText).trim();
      if (!cleanMessage || sendingChat) {
        return;
      }

      setChatError('');
      setChatNotice('');
      if (!overridePrompt) {
        setInputText('');
      }

      const historyPayload = messages.slice(-20).map((m) => ({
        role: m.role,
        content: m.text,
      }));

      const userMsg: ChatMessageItem = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: cleanMessage,
      };
      setMessages((prev) => [...prev, userMsg]);
      scrollToBottom();

      const parsedBudget = Number(budgetText.trim());
      const budgetPayload =
        budgetText.trim() && Number.isFinite(parsedBudget) && parsedBudget >= 1
          ? parsedBudget
          : undefined;

      setSendingChat(true);
      try {
        const res = await sendAiChat({
          message: cleanMessage,
          city: selectedCity || undefined,
          festival_slug: festivalSlugParam || undefined,
          budget: budgetPayload,
          language,
          history: historyPayload,
        });
        const aiMsg: ChatMessageItem = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          source: res.source,
          suggestedProducts: res.suggested_products,
        };
        setMessages((prev) => [...prev, aiMsg]);
        scrollToBottom();
      } catch (error) {
        setChatError(
          extractReadableError(error, t.common.error, t.common.networkError),
        );
      } finally {
        setSendingChat(false);
      }
    },
    [
      budgetText,
      festivalSlugParam,
      inputText,
      language,
      messages,
      scrollToBottom,
      selectedCity,
      sendingChat,
      t.common.error,
      t.common.networkError,
    ],
  );

  const handleAddSingleProduct = async (product: Product) => {
    if (!product.is_available || product.stock <= 0 || addingProductId !== null) {
      return;
    }
    setChatError('');
    setChatNotice('');
    setAddingProductId(product.id);
    try {
      await addToCart({ product: product.id, quantity: 1 });
      const localizedName = getLocalizedProductName(product, language);
      setChatNotice(t.cart.addedToCart.replace('{name}', localizedName));
    } catch (error) {
      setChatError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingProductId(null);
    }
  };

  const handleAddKitAndGoToCart = async (
    products: Product[],
    messageKey: string,
  ) => {
    const inStockProducts = products.filter((p) => p.is_available && p.stock > 0);
    if (inStockProducts.length === 0) {
      return;
    }
    setChatError('');
    setChatNotice('');
    setAddingKitMsgId(messageKey);
    try {
      for (const product of inStockProducts) {
        await addToCart({ product: product.id, quantity: 1 });
      }
      navigation.navigate('Cart');
    } catch (error) {
      setChatError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingKitMsgId(null);
    }
  };

  const runImageScan = async (sourceMode: 'camera' | 'gallery') => {
    if (scanning) {
      return;
    }
    setScanError('');

    try {
      if (sourceMode === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setScanError(t.ai.permissionCameraDenied);
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setScanError(t.ai.permissionGalleryDenied);
          return;
        }
      }

      const pickerOptions: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.7,
        base64: true,
      };

      const pickerResult =
        sourceMode === 'camera'
          ? await ImagePicker.launchCameraAsync(pickerOptions)
          : await ImagePicker.launchImageLibraryAsync(pickerOptions);

      if (pickerResult.canceled || !pickerResult.assets?.length) {
        return;
      }

      const asset = pickerResult.assets[0];
      if (!asset.base64) {
        setScanError(t.common.error);
        return;
      }

      setPreviewUri(asset.uri);
      setScanResult(null);
      setScanning(true);

      const mimeType = resolveImageMimeType(asset);
      const response = await scanHandwrittenPujaList({
        image_base64: asset.base64,
        mime_type: mimeType,
        city: selectedCity || undefined,
      });
      setScanResult(response);
    } catch (error) {
      setScanError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setScanning(false);
    }
  };

  const matchedScannedProducts = useMemo(() => {
    if (!scanResult) {
      return [];
    }
    const unique: Product[] = [];
    const seen = new Set<number>();
    for (const row of scanResult.extracted_items) {
      const prod = row.matched_product;
      if (prod && prod.is_available && prod.stock > 0 && !seen.has(prod.id)) {
        seen.add(prod.id);
        unique.push(prod);
      }
    }
    return unique;
  }, [scanResult]);

  const handleAddScannedMatchedToCart = async () => {
    if (matchedScannedProducts.length === 0 || addingScannedKit) {
      return;
    }
    setScanError('');
    setAddingScannedKit(true);
    try {
      for (const product of matchedScannedProducts) {
        await addToCart({ product: product.id, quantity: 1 });
      }
      navigation.navigate('Cart');
    } catch (error) {
      setScanError(
        extractReadableError(error, t.common.error, t.common.networkError),
      );
    } finally {
      setAddingScannedKit(false);
    }
  };

  const renderSourceBadge = (source?: AISource) => {
    if (!source) {
      return null;
    }
    const isGroq = source === 'groq';
    return (
      <View
        style={[
          styles.sourceBadge,
          isGroq ? styles.sourceBadgeGroq : styles.sourceBadgeOffline,
        ]}
      >
        <AppIcon
          name={isGroq ? 'sparkle' : 'info'}
          size={ICON_SIZES.xs}
          color={isGroq ? COLORS.statusUpcomingText : COLORS.textSecondary}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.sourceBadgeText,
            isGroq ? styles.sourceBadgeTextGroq : styles.sourceBadgeTextOffline,
          ]}
        >
          {isGroq ? t.ai.sourceGroq : t.ai.sourceOffline}
        </Text>
      </View>
    );
  };

  const renderCityFilterStrip = () => (
    <View style={styles.filtersBlock}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cityChipsRow}
      >
        <Pressable
          onPress={() => setSelectedCity('')}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedCity === '' }}
          style={({ pressed }) => [
            styles.cityChip,
            selectedCity === '' && styles.cityChipActive,
            pressed && styles.pressedFade,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.cityChipText,
              selectedCity === '' && styles.cityChipTextActive,
            ]}
          >
            {t.ai.allCities}
          </Text>
        </Pressable>

        {APP_CONFIG.SUPPORTED_CITIES.map((city) => {
          const isSelected = selectedCity === city;
          return (
            <Pressable
              key={city}
              onPress={() => setSelectedCity(isSelected ? '' : city)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              style={({ pressed }) => [
                styles.cityChip,
                isSelected && styles.cityChipActive,
                pressed && styles.pressedFade,
              ]}
            >
              <AppIcon
                name="pin"
                size={ICON_SIZES.xs}
                color={isSelected ? COLORS.primaryDark : COLORS.textSecondary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.cityChipText,
                  isSelected && styles.cityChipTextActive,
                ]}
              >
                {localizeCity(city, language)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {activeTab === 'chat' ? (
        <View style={styles.budgetRow}>
          <Text style={styles.budgetLabel}>{t.ai.budgetLabel}</Text>
          <View style={styles.budgetInputWrap}>
            <Text style={styles.budgetPrefix}>{t.marketplace.currencyPrefix}</Text>
            <RNTextInput
              value={budgetText}
              onChangeText={(val) => setBudgetText(val.replace(/[^\d.]/g, ''))}
              placeholder={t.ai.budgetPlaceholder}
              placeholderTextColor={COLORS.textMuted}
              keyboardType="numeric"
              maxLength={8}
              onFocus={() => setBudgetFocused(true)}
              onBlur={() => setBudgetFocused(false)}
              accessibilityLabel={t.ai.budgetLabel}
              style={styles.budgetInput}
            />
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      {/* Top 2-Tab Instant Switcher (collapses filters while keyboard is open) */}
      <View
        style={[
          styles.topSection,
          isKeyboardOpen &&
            activeTab === 'chat' &&
            !budgetFocused &&
            styles.topSectionCompact,
        ]}
      >
        {festivalNameParam &&
        !(isKeyboardOpen && activeTab === 'chat' && !budgetFocused) ? (
          <View style={styles.festivalContextPill}>
            <AppIcon name="calendar" size={ICON_SIZES.xs} color={COLORS.primaryDark} />
            <Text numberOfLines={1} style={styles.festivalContextText}>
              {festivalNameParam}
            </Text>
          </View>
        ) : null}

        <View style={styles.tabBar} accessibilityRole="tablist">
          <Pressable
            onPress={() => setActiveTab('chat')}
            accessibilityRole="tab"
            accessibilityLabel={t.ai.tabChat}
            accessibilityState={{ selected: activeTab === 'chat' }}
            style={({ pressed }) => [
              styles.tabItem,
              activeTab === 'chat' && styles.tabItemActive,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon
              name="sparkle"
              size={ICON_SIZES.sm}
              color={activeTab === 'chat' ? COLORS.primaryDark : COLORS.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.tabItemText,
                activeTab === 'chat' && styles.tabItemTextActive,
              ]}
            >
              {t.ai.tabChat}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('scan')}
            accessibilityRole="tab"
            accessibilityLabel={t.ai.tabScan}
            accessibilityState={{ selected: activeTab === 'scan' }}
            style={({ pressed }) => [
              styles.tabItem,
              activeTab === 'scan' && styles.tabItemActive,
              pressed && styles.pressedFade,
            ]}
          >
            <AppIcon
              name="camera"
              size={ICON_SIZES.sm}
              color={activeTab === 'scan' ? COLORS.primaryDark : COLORS.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.tabItemText,
                activeTab === 'scan' && styles.tabItemTextActive,
              ]}
            >
              {t.ai.tabScan}
            </Text>
          </Pressable>
        </View>

        {!(isKeyboardOpen && activeTab === 'chat' && !budgetFocused)
          ? renderCityFilterStrip()
          : null}
      </View>

      {activeTab === 'chat' ? (
        <View style={styles.tabContentFlex}>
          <ScrollView
            ref={chatScrollRef}
            style={styles.chatScroll}
            contentContainerStyle={styles.chatScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Quick-Prompt Chips */}
            <View style={styles.promptsWrap}>
              {quickPrompts.map((prompt) => (
                <Pressable
                  key={prompt}
                  onPress={() => handleSendChat(prompt)}
                  disabled={sendingChat}
                  accessibilityRole="button"
                  accessibilityLabel={prompt}
                  style={({ pressed }) => [
                    styles.promptChip,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <Text style={styles.promptChipText}>{prompt}</Text>
                </Pressable>
              ))}
            </View>

            <FeedbackBanner message={chatError} variant="error" />
            <FeedbackBanner message={chatNotice} variant="success" />

            {messages.length === 0 ? (
              <Card variant="elevated" padding="lg" style={styles.welcomeCard}>
                <View style={styles.welcomeIconBadge}>
                  <AppIcon
                    name="sparkle"
                    size={ICON_SIZES.md}
                    color={COLORS.secondary}
                  />
                </View>
                <Text style={styles.welcomeTitle}>{t.ai.welcomeChatTitle}</Text>
                <Text style={styles.welcomeHint}>{t.ai.welcomeChatHint}</Text>
              </Card>
            ) : null}

            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <View key={msg.id} style={styles.userBubbleWrap}>
                    <View style={styles.userBubble}>
                      <Text style={styles.userBubbleText}>{msg.text}</Text>
                    </View>
                  </View>
                );
              }

              const suggested = msg.suggestedProducts || [];
              const inStockCount = suggested.filter(
                (p) => p.is_available && p.stock > 0,
              ).length;

              return (
                <Card
                  key={msg.id}
                  variant="default"
                  padding="md"
                  style={styles.assistantCard}
                >
                  <View style={styles.assistantHeaderRow}>
                    <View style={styles.assistantBrandRow}>
                      <AppIcon
                        name="sparkle"
                        size={ICON_SIZES.sm}
                        color={COLORS.primary}
                      />
                      <Text style={styles.assistantBrandText}>
                        {t.ai.screenTitle}
                      </Text>
                    </View>
                    {renderSourceBadge(msg.source)}
                  </View>

                  <Text style={styles.assistantReplyText}>{msg.text}</Text>

                  {suggested.length > 0 ? (
                    <View style={styles.suggestedSection}>
                      <Text style={styles.suggestedHeading}>
                        {t.ai.suggestedItemsTitle}
                      </Text>

                      {suggested.map((prod) => {
                        const prodName = getLocalizedProductName(prod, language);
                        const prodPrice = formatCurrencyNPR(
                          prod.effective_price,
                          t.marketplace.currencyPrefix,
                          language,
                        );
                        const prodCity = localizeCity(prod.shop_city, language);
                        const stockCountText =
                          language === 'ne'
                            ? toNepaliDigits(prod.stock)
                            : String(prod.stock);
                        const isAddingOne = addingProductId === prod.id;
                        const canAdd = prod.is_available && prod.stock > 0;

                        return (
                          <View key={prod.id} style={styles.compactProductRow}>
                            <Pressable
                              onPress={() =>
                                navigation.navigate('ProductDetail', {
                                  productId: prod.id,
                                })
                              }
                              accessibilityRole="button"
                              accessibilityLabel={`${prodName}, ${prodPrice}`}
                              style={styles.compactProductInfo}
                            >
                              <Text
                                numberOfLines={2}
                                style={styles.compactProductName}
                              >
                                {prodName}
                              </Text>
                              <Text
                                numberOfLines={1}
                                style={styles.compactProductMeta}
                              >
                                {prodPrice} · {prod.shop_name}
                                {prodCity ? `, ${prodCity}` : ''} ·{' '}
                                {t.ai.sellerStockCount.replace(
                                  '{count}',
                                  stockCountText,
                                )}
                              </Text>
                            </Pressable>

                            <Pressable
                              onPress={() => handleAddSingleProduct(prod)}
                              disabled={!canAdd || isAddingOne}
                              accessibilityRole="button"
                              accessibilityLabel={`${t.ai.addOne}: ${prodName}`}
                              style={({ pressed }) => [
                                styles.compactAddBtn,
                                (!canAdd || isAddingOne) &&
                                  styles.compactAddBtnDisabled,
                                pressed && canAdd && styles.pressedFade,
                              ]}
                            >
                              {isAddingOne ? (
                                <ActivityIndicator
                                  size="small"
                                  color={COLORS.textOnPrimary}
                                />
                              ) : (
                                <>
                                  <AppIcon
                                    name="plus"
                                    size={ICON_SIZES.xs}
                                    color={COLORS.textOnPrimary}
                                  />
                                  <Text style={styles.compactAddBtnText}>
                                    {t.ai.addOne}
                                  </Text>
                                </>
                              )}
                            </Pressable>
                          </View>
                        );
                      })}

                      {inStockCount > 0 ? (
                        <View style={styles.kitCtaWrap}>
                          <Button
                            title={t.ai.addKitToCart}
                            onPress={() =>
                              handleAddKitAndGoToCart(suggested, msg.id)
                            }
                            variant="primary"
                            fullWidth
                            loading={addingKitMsgId === msg.id}
                            disabled={addingKitMsgId !== null}
                            icon={
                              <AppIcon
                                name="cart"
                                size={ICON_SIZES.sm}
                                color={COLORS.textOnPrimary}
                              />
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              );
            })}

            {sendingChat ? (
              <View style={styles.thinkingRow}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.thinkingText}>{t.ai.thinking}</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Composer Bar */}
          <View
            style={[
              styles.composerBar,
              {
                paddingBottom: Math.max(insets.bottom, SPACING.sm),
                marginBottom:
                  Platform.OS === 'android' ? androidKeyboardHeight : 0,
              },
            ]}
          >
            <RNTextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder={t.ai.inputPlaceholder}
              placeholderTextColor={COLORS.textMuted}
              multiline
              maxLength={1000}
              editable={!sendingChat}
              accessibilityLabel={t.ai.inputPlaceholder}
              style={styles.composerInput}
            />
            <Pressable
              onPress={() => handleSendChat()}
              disabled={!inputText.trim() || sendingChat}
              accessibilityRole="button"
              accessibilityLabel={t.ai.sendLabel}
              style={({ pressed }) => [
                styles.sendButton,
                (!inputText.trim() || sendingChat) && styles.sendButtonDisabled,
                pressed && inputText.trim() && !sendingChat && styles.pressedFade,
              ]}
            >
              {sendingChat ? (
                <ActivityIndicator size="small" color={COLORS.textOnPrimary} />
              ) : (
                <AppIcon
                  name="send"
                  size={ICON_SIZES.md}
                  color={COLORS.textOnPrimary}
                />
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        /* Mode 2: Scan Handwritten Puja List */
        <ScrollView
          style={styles.scanScroll}
          contentContainerStyle={[
            styles.scanScrollContent,
            { paddingBottom: Math.max(insets.bottom, SPACING.md) + SPACING.xl },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Card variant="default" padding="lg" style={styles.scanIntroCard}>
            <SectionHeader
              title={t.ai.scanTitle}
              subtitle={t.ai.scanSubtitle}
              icon={
                <AppIcon
                  name="camera"
                  size={ICON_SIZES.md}
                  color={COLORS.secondary}
                />
              }
            />

            <View style={styles.scanActionsRow}>
              <View style={styles.scanActionHalf}>
                <Button
                  title={t.ai.takePhoto}
                  onPress={() => runImageScan('camera')}
                  variant="primary"
                  fullWidth
                  disabled={scanning}
                  icon={
                    <AppIcon
                      name="camera"
                      size={ICON_SIZES.sm}
                      color={COLORS.textOnPrimary}
                    />
                  }
                />
              </View>
              <View style={styles.scanActionHalf}>
                <Button
                  title={t.ai.chooseGallery}
                  onPress={() => runImageScan('gallery')}
                  variant="secondary"
                  fullWidth
                  disabled={scanning}
                  icon={
                    <AppIcon
                      name="image"
                      size={ICON_SIZES.sm}
                      color={COLORS.secondary}
                    />
                  }
                />
              </View>
            </View>
          </Card>

          <FeedbackBanner message={scanError} variant="error" />

          {previewUri ? (
            <Card variant="outlined" padding="md" style={styles.previewCard}>
              <Image
                source={{ uri: previewUri }}
                style={styles.previewImage}
                resizeMode="cover"
                accessibilityLabel={t.ai.scanTitle}
              />
            </Card>
          ) : null}

          {scanning ? (
            <Card variant="elevated" padding="lg" style={styles.scanningCard}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.scanningText}>{t.ai.scanningList}</Text>
            </Card>
          ) : null}

          {scanResult ? (
            <Card variant="default" padding="lg" style={styles.scanResultsCard}>
              <View style={styles.assistantHeaderRow}>
                <Text style={styles.scanResultsTitle}>{t.ai.extractedHeading}</Text>
                {renderSourceBadge(scanResult.source)}
              </View>

              {scanResult.notice ? (
                <View style={styles.noticeBox}>
                  <AppIcon name="info" size={ICON_SIZES.sm} color={COLORS.info} />
                  <Text style={styles.noticeBoxText}>{scanResult.notice}</Text>
                </View>
              ) : null}

              {scanResult.unmatched_count > 0 ? (
                <Text style={styles.unmatchedSummaryText}>
                  {t.ai.unmatchedSummary.replace(
                    '{count}',
                    language === 'ne'
                      ? toNepaliDigits(scanResult.unmatched_count)
                      : String(scanResult.unmatched_count),
                  )}
                </Text>
              ) : null}

              {scanResult.extracted_items.length === 0 ? (
                <Text style={styles.emptyScanText}>{t.ai.scanEmptyNotice}</Text>
              ) : (
                scanResult.extracted_items.map((row, idx) => {
                  const matched = row.matched_product;
                  const formattedQty = formatQuantity(row.quantity, language);
                  return (
                    <View
                      key={`${row.raw_text}-${idx}`}
                      style={[
                        styles.extractedRow,
                        idx === scanResult.extracted_items.length - 1 &&
                          styles.extractedRowLast,
                      ]}
                    >
                      <View style={styles.extractedTop}>
                        <Text style={styles.extractedRawText}>{row.raw_text}</Text>
                        <View style={styles.extractedQtyPill}>
                          <Text style={styles.extractedQtyText}>
                            {formattedQty}
                          </Text>
                        </View>
                      </View>

                      {matched ? (
                        <Pressable
                          onPress={() =>
                            navigation.navigate('ProductDetail', {
                              productId: matched.id,
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={getLocalizedProductName(
                            matched,
                            language,
                          )}
                          style={({ pressed }) => [
                            styles.matchedProductBox,
                            pressed && styles.pressedFade,
                          ]}
                        >
                          <View style={styles.matchedProductTextCol}>
                            <Text
                              numberOfLines={2}
                              style={styles.matchedProductName}
                            >
                              {getLocalizedProductName(matched, language)}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={styles.matchedProductMeta}
                            >
                              {formatCurrencyNPR(
                                matched.effective_price,
                                t.marketplace.currencyPrefix,
                                language,
                              )}{' '}
                              · {matched.shop_name} (
                              {localizeCity(matched.shop_city, language)})
                            </Text>
                          </View>
                          <View style={styles.matchedTag}>
                            <AppIcon
                              name="check"
                              size={ICON_SIZES.xs}
                              color={COLORS.success}
                            />
                            <Text style={styles.matchedTagText}>
                              {t.ai.matchedLocally}
                            </Text>
                          </View>
                        </Pressable>
                      ) : (
                        <View style={styles.unmatchedChip}>
                          <AppIcon
                            name="alert"
                            size={ICON_SIZES.xs}
                            color={COLORS.textSecondary}
                          />
                          <Text style={styles.unmatchedChipText}>
                            {t.ai.notAvailableLocally}
                          </Text>
                        </View>
                      )}
                    </View>
                  );
                })
              )}

              {matchedScannedProducts.length > 0 ? (
                <View style={styles.kitCtaWrap}>
                  <Button
                    title={t.ai.addMatchedToCart}
                    onPress={handleAddScannedMatchedToCart}
                    variant="primary"
                    fullWidth
                    loading={addingScannedKit}
                    disabled={addingScannedKit}
                    icon={
                      <AppIcon
                        name="cart"
                        size={ICON_SIZES.sm}
                        color={COLORS.textOnPrimary}
                      />
                    }
                  />
                </View>
              ) : null}
            </Card>
          ) : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topSection: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
    borderBottomWidth: BORDER_WIDTH.hairline,
    borderBottomColor: COLORS.divider,
    backgroundColor: COLORS.background,
    gap: SPACING.sm,
  },
  topSectionCompact: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs,
    gap: SPACING.xs,
  },
  festivalContextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.primaryLight,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.primary,
  },
  festivalContextText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.primaryDark,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    padding: SPACING.xs,
    gap: SPACING.xs,
  },
  tabItem: {
    flex: 1,
    minHeight: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
  },
  tabItemActive: {
    backgroundColor: COLORS.surface,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionRing,
    ...SHADOWS.sm,
  },
  tabItemText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textSecondary,
  },
  tabItemTextActive: {
    color: COLORS.primaryDark,
  },
  filtersBlock: {
    gap: SPACING.xs,
  },
  cityChipsRow: {
    gap: SPACING.xs,
    paddingVertical: SPACING.xxs,
  },
  cityChip: {
    minHeight: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  cityChipActive: {
    backgroundColor: COLORS.medallionBg,
    borderColor: COLORS.medallionRing,
  },
  cityChipText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.medium,
    color: COLORS.textSecondary,
  },
  cityChipTextActive: {
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.primaryDark,
  },
  budgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  budgetLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textSecondary,
  },
  budgetInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGET.min,
    minWidth: 140,
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.sm,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.sm,
    gap: SPACING.xs,
  },
  budgetPrefix: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.secondary,
  },
  budgetInput: {
    flex: 1,
    minWidth: 72,
    ...TYPOGRAPHY.body,
    color: COLORS.textPrimary,
    paddingVertical: SPACING.xs,
  },
  tabContentFlex: {
    flex: 1,
  },
  chatScroll: {
    flex: 1,
  },
  chatScrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  promptsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  promptChip: {
    minHeight: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionRing,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
  },
  promptChipText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.medium,
    color: COLORS.secondary,
  },
  welcomeCard: {
    alignItems: 'center',
    gap: SPACING.xs,
  },
  welcomeIconBadge: {
    width: 48,
    height: 48,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.medallionBg,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionRing,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  welcomeTitle: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  welcomeHint: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  userBubbleWrap: {
    alignItems: 'flex-end',
  },
  userBubble: {
    maxWidth: '85%',
    backgroundColor: COLORS.primary,
    borderRadius: BORDER_RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  userBubbleText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textOnPrimary,
  },
  assistantCard: {
    gap: SPACING.sm,
  },
  assistantHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  assistantBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flex: 1,
    minWidth: 0,
  },
  assistantBrandText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.primaryDark,
  },
  sourceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
    flexShrink: 0,
  },
  sourceBadgeGroq: {
    backgroundColor: COLORS.statusUpcomingBg,
  },
  sourceBadgeOffline: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
  },
  sourceBadgeText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
  },
  sourceBadgeTextGroq: {
    color: COLORS.statusUpcomingText,
  },
  sourceBadgeTextOffline: {
    color: COLORS.textSecondary,
  },
  assistantReplyText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textPrimary,
  },
  suggestedSection: {
    marginTop: SPACING.xs,
    paddingTop: SPACING.sm,
    borderTopWidth: BORDER_WIDTH.hairline,
    borderTopColor: COLORS.divider,
    gap: SPACING.sm,
  },
  suggestedHeading: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.bold,
    color: COLORS.secondary,
  },
  compactProductRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    padding: SPACING.sm,
  },
  compactProductInfo: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.xxs,
  },
  compactProductName: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textPrimary,
  },
  compactProductMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  compactAddBtn: {
    minHeight: TOUCH_TARGET.min,
    minWidth: 74,
    borderRadius: BORDER_RADIUS.sm,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.sm,
    flexShrink: 0,
  },
  compactAddBtnDisabled: {
    opacity: OPACITY.disabled,
  },
  compactAddBtnText: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textOnPrimary,
  },
  kitCtaWrap: {
    marginTop: SPACING.xs,
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  thinkingText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderTopWidth: BORDER_WIDTH.hairline,
    borderTopColor: COLORS.divider,
  },
  composerInput: {
    flex: 1,
    minHeight: TOUCH_TARGET.min,
    maxHeight: 112,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    ...TYPOGRAPHY.body,
    color: COLORS.textPrimary,
  },
  sendButton: {
    width: TOUCH_TARGET.min,
    height: TOUCH_TARGET.min,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sendButtonDisabled: {
    opacity: OPACITY.disabled,
  },
  scanScroll: {
    flex: 1,
  },
  scanScrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  scanIntroCard: {
    gap: SPACING.md,
  },
  scanActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  scanActionHalf: {
    flex: 1,
    minWidth: 140,
  },
  previewCard: {
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: 190,
    borderRadius: BORDER_RADIUS.md,
    backgroundColor: COLORS.surfaceElevated,
  },
  scanningCard: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  scanningText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  scanResultsCard: {
    gap: SPACING.md,
  },
  scanResultsTitle: {
    ...TYPOGRAPHY.subtitle,
    color: COLORS.textPrimary,
  },
  unmatchedSummaryText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.warning,
    fontWeight: FONT_WEIGHTS.medium,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    borderRadius: BORDER_RADIUS.sm,
    padding: SPACING.sm,
  },
  noticeBoxText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  emptyScanText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  extractedRow: {
    paddingBottom: SPACING.md,
    borderBottomWidth: BORDER_WIDTH.hairline,
    borderBottomColor: COLORS.divider,
    gap: SPACING.xs,
  },
  extractedRowLast: {
    paddingBottom: 0,
    borderBottomWidth: 0,
  },
  extractedTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  extractedRawText: {
    flex: 1,
    minWidth: 0,
    ...TYPOGRAPHY.bodyLarge,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textPrimary,
  },
  extractedQtyPill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
    flexShrink: 0,
  },
  extractedQtyText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.secondary,
  },
  matchedProductBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: BORDER_RADIUS.md,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.medallionRing,
    padding: SPACING.sm,
  },
  matchedProductTextCol: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.xxs,
  },
  matchedProductName: {
    ...TYPOGRAPHY.body,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.textPrimary,
  },
  matchedProductMeta: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  matchedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xxs,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.successLight,
    flexShrink: 0,
  },
  matchedTagText: {
    ...TYPOGRAPHY.caption,
    fontWeight: FONT_WEIGHTS.semibold,
    color: COLORS.success,
  },
  unmatchedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: BORDER_RADIUS.full,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: BORDER_WIDTH.hairline,
    borderColor: COLORS.border,
  },
  unmatchedChipText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  pressedFade: {
    opacity: OPACITY.pressed,
  },
  headerNewChatBtn: {
    minWidth: TOUCH_TARGET.min,
    minHeight: TOUCH_TARGET.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
