import { canShop } from '../utils/shopping';
import React, { useCallback, useMemo } from 'react';
import { ActivityIndicator, PixelRatio, StyleSheet, Text, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  NavigatorScreenParams,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProfileNavigationTarget } from '../components/profile/ProfileContent';
import { ProfileDrawer } from '../components/profile/ProfileDrawer';
import { AppIcon } from '../components/ui';
import {
  BORDER_RADIUS,
  BORDER_WIDTH,
  COMPONENT_SIZES,
  FONT_WEIGHTS,
  ICON_SIZES,
  SPACING,
  ThemeColors,
  TYPOGRAPHY,
} from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ProfileDrawerProvider } from '../context/ProfileDrawerContext';
import { useTheme } from '../context/ThemeContext';

// Screens (Sprints 1–5)
import AdminDashboardScreen from '../screens/AdminDashboardScreen';
import AdminShopsScreen from '../screens/AdminShopsScreen';
import AdminUsersScreen from '../screens/AdminUsersScreen';
import AiAssistantScreen from '../screens/AiAssistantScreen';
import CalendarScreen from '../screens/CalendarScreen';
import CartScreen from '../screens/CartScreen';
import CelebrationPlannerScreen from '../screens/CelebrationPlannerScreen';
import FestivalDetailScreen from '../screens/FestivalDetailScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import GlobalSearchScreen from '../screens/GlobalSearchScreen';
import HomeScreen from '../screens/HomeScreen';
import LoginScreen from '../screens/LoginScreen';
import MarketplaceScreen from '../screens/MarketplaceScreen';
import MyProductsScreen from '../screens/MyProductsScreen';
import MyShopScreen from '../screens/MyShopScreen';
import OrderTrackingScreen from '../screens/OrderTrackingScreen';
import OrdersScreen from '../screens/OrdersScreen';
import PanditBookingDetailScreen from '../screens/PanditBookingDetailScreen';
import PanditBookingsScreen from '../screens/PanditBookingsScreen';
import PanditDashboardScreen from '../screens/PanditDashboardScreen';
import PanditDetailScreen from '../screens/PanditDetailScreen';
import PanditsScreen from '../screens/PanditsScreen';
import ProductDetailScreen from '../screens/ProductDetailScreen';
import RegisterScreen from '../screens/RegisterScreen';
import RiderDashboardScreen from '../screens/RiderDashboardScreen';
import RitualDetailScreen from '../screens/RitualDetailScreen';
import RitualsScreen from '../screens/RitualsScreen';
import SellerOrdersScreen from '../screens/SellerOrdersScreen';
import ShopDetailScreen from '../screens/ShopDetailScreen';

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type MainTabParamList = {
  HomeTab: undefined;
  CalendarTab: undefined;
  MarketplaceTab: undefined;
  OrdersTab: { justPlacedCount?: number } | undefined;
};

export type AppStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  FestivalDetail: { slug: string };
  Rituals: undefined;
  RitualDetail: { slug: string };
  Pandits: undefined;
  PanditDetail: { panditId: number; preselectedRitualId?: number };
  PanditBookings: undefined;
  PanditBookingDetail: { bookingId: number };
  ShopDetail: { shopId: number };
  ProductDetail: { productId: number };
  Cart: undefined;
  PersonalPurchases: { justPlacedCount?: number } | undefined;
  GlobalSearch: undefined;
  CelebrationPlanner:
    | {
        festivalId?: number;
        ritualId?: number;
        trackedId?: number;
        custom?: boolean;
        occasion?: { name_en: string; name_ne: string; slug: string; date_start?: string };
      }
    | undefined;
  AiAssistant:
    | {
        festivalSlug?: string;
        festivalName?: string;
        initialTab?: 'chat' | 'scan';
        initialPrompt?: string;
      }
    | undefined;
  SellerOrders: undefined;
  OrderTracking: { orderId: number; personal?: boolean };
  MyShop: undefined;
  MyProducts: undefined;
  AdminDashboard: undefined;
  AdminShops: undefined;
  AdminUsers: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

export const navigationRef = createNavigationContainerRef<AppStackParamList>();

const TAB_LABEL_MAX_SCALE = 1.35;

function TabBarLabel({
  label,
  color,
  style,
}: {
  label: string;
  color: string;
  style: object;
}) {
  return (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE}
      style={[style, { color }]}
    >
      {label}
    </Text>
  );
}

function MainTabNavigator() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const isSeller = user?.role === 'seller';
  const isDelivery = user?.role === 'delivery';
  const isPandit = user?.role === 'pandit';
  const bottomPadding = Math.max(insets.bottom, SPACING.sm);
  const clampedFontScale = Math.min(Math.max(PixelRatio.getFontScale(), 1), TAB_LABEL_MAX_SCALE);
  const labelExtraHeight = Math.ceil((clampedFontScale - 1) * TYPOGRAPHY.caption.lineHeight);
  const tabBarHeight = COMPONENT_SIZES.tabBarMinHeight + bottomPadding + labelExtraHeight;

  return (
    <Tab.Navigator
      initialRouteName={isDelivery || isPandit ? 'OrdersTab' : 'HomeTab'}
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarItemStyle: {
          minWidth: 0,
          paddingHorizontal: 0,
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: BORDER_WIDTH.hairline,
          borderTopColor: colors.divider,
          height: tabBarHeight,
          paddingBottom: bottomPadding,
          paddingTop: SPACING.xs,
          elevation: 0,
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          tabBarAccessibilityLabel: t.tabs.home,
          tabBarLabel: ({ color }) => (
            <TabBarLabel label={t.tabs.home} color={color} style={styles.tabLabel} />
          ),
          tabBarIcon: ({ focused, color }) => (
            <AppIcon
              name={focused ? 'home-filled' : 'home'}
              size={focused ? ICON_SIZES.brand : ICON_SIZES.md}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="CalendarTab"
        component={CalendarScreen}
        options={{
          tabBarAccessibilityLabel: t.tabs.calendar,
          tabBarLabel: ({ color }) => (
            <TabBarLabel label={t.tabs.calendar} color={color} style={styles.tabLabel} />
          ),
          tabBarIcon: ({ focused, color }) => (
            <AppIcon
              name={focused ? 'calendar-filled' : 'calendar'}
              size={focused ? ICON_SIZES.brand : ICON_SIZES.md}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="MarketplaceTab"
        component={MarketplaceScreen}
        options={{
          tabBarAccessibilityLabel: t.tabs.marketplace,
          tabBarLabel: ({ color }) => (
            <TabBarLabel label={t.tabs.marketplace} color={color} style={styles.tabLabel} />
          ),
          tabBarIcon: ({ focused, color }) => (
            <AppIcon
              name={focused ? 'shopping-filled' : 'shopping'}
              size={focused ? ICON_SIZES.brand : ICON_SIZES.md}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="OrdersTab"
        component={
          isDelivery
            ? RiderDashboardScreen
            : isPandit
              ? PanditDashboardScreen
              : isSeller
                ? SellerOrdersScreen
                : OrdersScreen
        }
        options={{
          tabBarAccessibilityLabel: isDelivery
            ? t.tabs.deliveries
            : isPandit
              ? t.tabs.panditPortal
              : t.tabs.orders,
          tabBarLabel: ({ color }) => (
            <TabBarLabel
              label={
                isDelivery
                  ? t.tabs.deliveries
                  : isPandit
                    ? t.tabs.panditPortal
                    : t.tabs.orders
              }
              color={color}
              style={styles.tabLabel}
            />
          ),
          tabBarIcon: ({ focused, color }) => (
            <AppIcon
              name={
                isDelivery
                  ? 'motorbike'
                  : isPandit
                    ? 'hands-pray'
                    : focused
                      ? 'orders-filled'
                      : 'orders'
              }
              size={focused ? ICON_SIZES.brand : ICON_SIZES.md}
              color={color}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { t } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const handleDrawerNavigate = useCallback((target: ProfileNavigationTarget) => {
    if (!navigationRef.isReady()) {
      return;
    }
    if (target === 'OrdersTab') {
      navigationRef.navigate('MainTabs', { screen: 'OrdersTab' });
      return;
    }
    navigationRef.navigate(target);
  }, []);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <View style={styles.loadingBadge}>
          <AppIcon name="flame" size={ICON_SIZES.xl} color={colors.primary} />
        </View>
        <Text style={styles.loadingTitle}>{t.app.name}</Text>
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={styles.loadingSpinner}
        />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <AuthStack.Navigator
        screenOptions={{
          headerShown: false,
          animation: 'none',
        }}
      >
        <AuthStack.Screen name="Login" component={LoginScreen} />
        <AuthStack.Screen name="Register" component={RegisterScreen} />
        <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      </AuthStack.Navigator>
    );
  }

  return (
    <ProfileDrawerProvider>
      <AppStack.Navigator
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.surface,
          },
          headerTintColor: colors.primary,
          headerTitleStyle: {
            ...TYPOGRAPHY.subtitle,
            fontWeight: FONT_WEIGHTS.bold,
            color: colors.textPrimary,
          },
          headerShadowVisible: false,
          headerBackTitle: t.common.back,
        }}
      >
        <AppStack.Screen
          name="MainTabs"
          component={MainTabNavigator}
          options={{ headerShown: false }}
        />
        <AppStack.Screen
          name="FestivalDetail"
          component={FestivalDetailScreen}
          options={{ title: t.festivals.title }}
        />
        <AppStack.Screen
          name="Rituals"
          component={RitualsScreen}
          options={{ title: t.rituals.screenTitle }}
        />
        <AppStack.Screen
          name="RitualDetail"
          component={RitualDetailScreen}
          options={{ title: t.rituals.detailTitle }}
        />
        <AppStack.Screen
          name="Pandits"
          component={PanditsScreen}
          options={{ title: t.pandits.screenTitle }}
        />
        <AppStack.Screen
          name="PanditDetail"
          component={PanditDetailScreen}
          options={{ title: t.pandits.detailTitle }}
        />
        <AppStack.Screen
          name="PanditBookings"
          component={PanditBookingsScreen}
          options={{ title: t.pandits.bookingsTitle }}
        />
        <AppStack.Screen
          name="PanditBookingDetail"
          component={PanditBookingDetailScreen}
          options={{ title: t.pandits.bookingDetailTitle }}
        />
        <AppStack.Screen
          name="ShopDetail"
          component={ShopDetailScreen}
          options={{ title: t.marketplace.shopDetailTitle }}
        />
        <AppStack.Screen
          name="ProductDetail"
          component={ProductDetailScreen}
          options={{ title: t.marketplace.productDetailTitle }}
        />
        {canShop(user?.role) && (
          <AppStack.Group>
            <AppStack.Screen name="Cart" component={CartScreen} options={{ title: t.cart.title }} />
            <AppStack.Screen
              name="PersonalPurchases"
              component={OrdersScreen}
              options={{ title: t.orders.personalPurchases }}
            />
          </AppStack.Group>
        )}
        <AppStack.Screen
          name="GlobalSearch"
          component={GlobalSearchScreen}
          options={{ headerShown: false }}
        />
        <AppStack.Screen
          name="CelebrationPlanner"
          component={CelebrationPlannerScreen}
          options={{ title: t.planner.screenTitle }}
        />
        <AppStack.Screen
          name="AiAssistant"
          component={AiAssistantScreen}
          options={{ title: t.ai.screenTitle }}
        />
        <AppStack.Screen
          name="SellerOrders"
          component={SellerOrdersScreen}
          options={{ title: t.orders.incomingOrders }}
        />
        <AppStack.Screen
          name="OrderTracking"
          component={OrderTrackingScreen}
          options={{ title: t.delivery.trackOrderTitle }}
        />
        <AppStack.Screen
          name="MyShop"
          component={MyShopScreen}
          options={{ title: t.seller.myShop }}
        />
        <AppStack.Screen
          name="MyProducts"
          component={MyProductsScreen}
          options={{ title: t.seller.myProducts }}
        />
        <AppStack.Screen
          name="AdminDashboard"
          component={AdminDashboardScreen}
          options={{ title: t.admin.platformOverview }}
        />
        <AppStack.Screen
          name="AdminShops"
          component={AdminShopsScreen}
          options={{ title: t.admin.shopApprovals }}
        />
        <AppStack.Screen
          name="AdminUsers"
          component={AdminUsersScreen}
          options={{ title: t.admin.manageUsers }}
        />
      </AppStack.Navigator>

      <ProfileDrawer onNavigate={handleDrawerNavigate} />
    </ProfileDrawerProvider>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.background,
      padding: SPACING.lg,
    },
    loadingBadge: {
      width: COMPONENT_SIZES.badgeContainerSize,
      height: COMPONENT_SIZES.badgeContainerSize,
      borderRadius: BORDER_RADIUS.full,
      backgroundColor: colors.primaryLight,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    loadingTitle: {
      ...TYPOGRAPHY.heading,
      color: colors.primary,
    },
    loadingSpinner: {
      marginTop: SPACING.md,
    },
    tabLabel: {
      ...TYPOGRAPHY.caption,
      fontWeight: FONT_WEIGHTS.semibold,
    },
  });
}
