import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/** Small persistent key-value store for non-sensitive preferences (theme, language, city, flags). */
export const kv = {
  async get<T>(key: string, fallback: T): Promise<T> {
    try {
      const raw = await AsyncStorage.getItem(`irl.${key}`);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    try {
      await AsyncStorage.setItem(`irl.${key}`, JSON.stringify(value));
    } catch {
      // A full disk must never break the UI; the value simply is not remembered.
    }
  },
  async remove(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(`irl.${key}`);
    } catch {
      // ignore
    }
  },
};

const REFRESH_KEY = 'irl.refreshToken';

/** The refresh token is the only credential kept on the device, in the platform keystore. */
export const secureTokens = {
  async read(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(REFRESH_KEY);
    } catch {
      return null;
    }
  },
  async write(token: string | null): Promise<void> {
    try {
      if (token) await SecureStore.setItemAsync(REFRESH_KEY, token);
      else await SecureStore.deleteItemAsync(REFRESH_KEY);
    } catch {
      // If the keystore is unavailable the person simply signs in again next launch.
    }
  },
};
