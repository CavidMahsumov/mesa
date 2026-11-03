import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Backend-də "masaya verildi" statusu yoxdur — ofisiantın öz qeydi telefonda saxlanılır.
const keyFor = (userId: string) => `mesa-served-${userId.replace(/[^A-Za-z0-9]/g, '')}`;

export async function readServedIds(userId: string): Promise<string[]> {
  const key = keyFor(userId);
  const value = Platform.OS === 'web' ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveServedIds(userId: string, ids: string[]) {
  const key = keyFor(userId);
  const value = JSON.stringify(ids);
  if (Platform.OS === 'web') {
    localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}
