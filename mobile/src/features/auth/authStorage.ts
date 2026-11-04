import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'mesa-waiter-session';

export type MobileSession = {
  accessToken: string;
  expiresAt: string;
  userId: string;
  fullName: string;
  email: string;
  roles: string[];
  // Köhnə sessiyalarda olmaya bilər — onda access token bitən kimi yenidən giriş lazımdır.
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
};

// Access token qısaömürlüdür (15 dəq) və avtomatik yenilənir, ona görə sessiyanın ömrünü refresh token müəyyən edir.
export function isSessionUsable(session: MobileSession | null): session is MobileSession {
  if (!session) return false;
  const expiresAt = session.refreshToken ? session.refreshTokenExpiresAt : session.expiresAt;
  return Boolean(expiresAt) && new Date(expiresAt as string).getTime() > Date.now();
}

export async function saveSession(session: MobileSession) {
  const value = JSON.stringify(session);
  if (Platform.OS === 'web') {
    localStorage.setItem(SESSION_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, value);
}

export async function readSession(): Promise<MobileSession | null> {
  const value = Platform.OS === 'web'
    ? localStorage.getItem(SESSION_KEY)
    : await SecureStore.getItemAsync(SESSION_KEY);
  if (!value) return null;
  try {
    return JSON.parse(value) as MobileSession;
  } catch {
    await clearSession();
    return null;
  }
}

export async function clearSession() {
  if (Platform.OS === 'web') {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
