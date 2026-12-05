import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';

const isWeb = Platform.OS === 'web';
let migrationPromise: Promise<void> | null = null;

async function migrateLegacyAsyncStorageTokens(): Promise<void> {
  if (isWeb) {
    return;
  }
  try {
    const entries = await AsyncStorage.multiGet([
      ACCESS_TOKEN_KEY,
      REFRESH_TOKEN_KEY,
    ]);
    const keysToRemove: string[] = [];

    for (const [key, legacyValue] of entries) {
      if (legacyValue) {
        const existingSecure = await SecureStore.getItemAsync(key);
        if (!existingSecure) {
          await SecureStore.setItemAsync(key, legacyValue);
        }
        keysToRemove.push(key);
      }
    }

    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
    }
  } catch {
    // Non-fatal: continue using SecureStore safely even if AsyncStorage read fails
  }
}

function ensureMigrated(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = migrateLegacyAsyncStorageTokens();
  }
  return migrationPromise;
}

async function readSecureItem(key: string): Promise<string | null> {
  await ensureMigrated();
  if (isWeb) {
    return AsyncStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function writeSecureItem(key: string, value: string): Promise<void> {
  await ensureMigrated();
  if (isWeb) {
    await AsyncStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteSecureItem(key: string): Promise<void> {
  if (isWeb) {
    await AsyncStorage.removeItem(key);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore missing entry errors
  }
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Ensure any legacy AsyncStorage copy is cleared too
  }
}

export function getAccessToken(): Promise<string | null> {
  return readSecureItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): Promise<string | null> {
  return readSecureItem(REFRESH_TOKEN_KEY);
}

export function setAccessToken(token: string): Promise<void> {
  return writeSecureItem(ACCESS_TOKEN_KEY, token);
}

export function setRefreshToken(token: string): Promise<void> {
  return writeSecureItem(REFRESH_TOKEN_KEY, token);
}

export async function setTokens(
  access: string,
  refresh?: string | null,
): Promise<void> {
  await writeSecureItem(ACCESS_TOKEN_KEY, access);
  if (refresh) {
    await writeSecureItem(REFRESH_TOKEN_KEY, refresh);
  }
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    deleteSecureItem(ACCESS_TOKEN_KEY),
    deleteSecureItem(REFRESH_TOKEN_KEY),
  ]);
}
