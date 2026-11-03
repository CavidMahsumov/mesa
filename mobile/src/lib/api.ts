import Constants from 'expo-constants';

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

export async function apiRequest<T>(path: string, token?: string): Promise<T> {
  const response = await fetch(API_BASE_URL + path, {
    headers: token ? { Authorization: 'Bearer ' + token } : undefined,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string; title?: string } | null;
    const error = new Error(body?.message || body?.title || 'Sorğu uğursuz oldu.');
    Object.assign(error, { status: response.status });
    throw error;
  }

  return response.json() as Promise<T>;
}

export async function apiSend<T>(
  path: string,
  token: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const response = await fetch(API_BASE_URL + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: string; title?: string } | null;
    const error = new Error(payload?.message || payload?.title || 'Sorğu uğursuz oldu.');
    Object.assign(error, { status: response.status });
    throw error;
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
