import Constants from 'expo-constants';
import { clearSession, readSession, saveSession, type MobileSession } from '@/features/auth/authStorage';

const CONFIGURED_URL = (process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:5010').replace(/\/$/, '');

// Development zamanı backend Metro ilə eyni kompüterdə işləyir. Metro-nun IP-si (hostUri, "192.168.1.87:8081")
// telefona həmişə düzgün çatır, ona görə Wi-Fi IP-si dəyişəndə .env.local-ı əl ilə düzəltmək lazım olmur.
// Port .env.local-dakı ünvandan götürülür; build-də (production) .env-dəki ünvan olduğu kimi işlənir.
function resolveApiBaseUrl() {
  const metroHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (!__DEV__ || !metroHost || !/^\d{1,3}(\.\d{1,3}){3}$/.test(metroHost)) return CONFIGURED_URL;
  const port = CONFIGURED_URL.match(/:(\d+)$/)?.[1] ?? '5010';
  return `http://${metroHost}:${port}`;
}

export const API_BASE_URL = resolveApiBaseUrl();

// Yenilənmiş tokenlər: köhnə token → yenisi. Ekranlar girişdəki tokeni saxlaya bilər,
// sorğu göndərilməzdən əvvəl o, ən son tokenə çevrilir.
const replacedTokens = new Map<string, string>();

export function latestToken(token: string) {
  let current = token;
  for (let next = replacedTokens.get(current); next; next = replacedTokens.get(current)) current = next;
  return current;
}

// Eyni anda yalnız bir yeniləmə gedir: server istifadə olunmuş refresh tokeni ikinci dəfə görsə,
// bunu oğurluq sayıb bütün sessiyaları bağlayır.
let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(failedToken: string): Promise<string | null> {
  const session = await readSession();
  if (!session?.refreshToken) return null;
  // Başqa sorğu artıq yeniləyibsə, saxlanmış yeni tokeni götürürük.
  if (session.accessToken !== failedToken) {
    replacedTokens.set(failedToken, session.accessToken);
    return session.accessToken;
  }

  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(API_BASE_URL + '/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!response.ok) {
        await clearSession();
        return null;
      }
      const next = await response.json() as MobileSession;
      await saveSession(next);
      replacedTokens.set(failedToken, next.accessToken);
      return next.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// Access token bitibsə (401), tokeni yeniləyib sorğunu bir dəfə təkrarlayır.
async function authorizedFetch(path: string, token: string | undefined, init: RequestInit = {}) {
  const send = (current?: string) => fetch(API_BASE_URL + path, {
    ...init,
    headers: { ...(init.headers as Record<string, string> | undefined), ...(current ? { Authorization: 'Bearer ' + current } : {}) },
  });
  if (!token) return send();
  const current = latestToken(token);
  const response = await send(current);
  if (response.status !== 401) return response;
  const fresh = await refreshAccessToken(current);
  return fresh ? send(fresh) : response;
}

async function throwIfFailed(response: Response) {
  if (response.ok) return;
  const body = await response.json().catch(() => null) as { message?: string; title?: string } | null;
  const error = new Error(body?.message || body?.title || 'Sorğu uğursuz oldu.');
  Object.assign(error, { status: response.status });
  throw error;
}

export async function apiRequest<T>(path: string, token?: string): Promise<T> {
  const response = await authorizedFetch(path, token);
  await throwIfFailed(response);
  return response.json() as Promise<T>;
}

export async function apiSend<T>(
  path: string,
  token: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const response = await authorizedFetch(path, token, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await throwIfFailed(response);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

// Çıxış: sessiya telefondan silinir, serverdə refresh token ləğv olunur.
export async function logout() {
  const session = await readSession();
  await clearSession();
  if (!session?.refreshToken) return;
  await fetch(API_BASE_URL + '/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  }).catch(() => undefined);
}
