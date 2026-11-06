import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Müştəri sessiyası ofisiant sessiyasından ayrı saxlanır — iki giriş bir-birinə qarışmır.
const SESSION_KEY = 'mesa-customer-session';

export type CustomerSession = {
  accessToken: string;
  expiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  customerId: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  isGuest: boolean;
};

export async function saveCustomerSession(session: CustomerSession) {
  const value = JSON.stringify(session);
  if (Platform.OS === 'web') {
    localStorage.setItem(SESSION_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, value);
}

export async function readCustomerSession(): Promise<CustomerSession | null> {
  const value = Platform.OS === 'web'
    ? localStorage.getItem(SESSION_KEY)
    : await SecureStore.getItemAsync(SESSION_KEY);
  if (!value) return null;
  try {
    return JSON.parse(value) as CustomerSession;
  } catch {
    await clearCustomerSession();
    return null;
  }
}

export async function clearCustomerSession() {
  if (Platform.OS === 'web') {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

// Sessiyanın ömrünü refresh token müəyyən edir (14 gün); access token lazım olanda yenilənəcək.
export function isCustomerSessionUsable(session: CustomerSession | null): session is CustomerSession {
  return Boolean(session?.refreshTokenExpiresAt) && new Date(session!.refreshTokenExpiresAt).getTime() > Date.now();
}
