export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:5037'
).replace(/\/$/, '');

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
