import { useAuthStore } from './authStore'
import type { CurrentUser, LoginRequest, LoginResponse, MenuCategory, MenuCategoryWriteRequest, MenuItem, MenuItemWriteRequest, RestaurantTable, TableWriteRequest } from './authTypes'

export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5037').replace(/\/$/, '')

async function readError(response: Response) {
  const body = await response.json().catch(() => null) as { message?: string; title?: string } | null
  return body?.message ?? body?.title ?? `Sorğu uğursuz oldu (${response.status}).`
}

// Eyni anda yalnız bir yeniləmə gedir: server istifadə olunmuş refresh tokeni ikinci dəfə görsə,
// bunu oğurluq sayıb bütün sessiyaları bağlayır.
let refreshInFlight: Promise<string | null> | null = null

async function refreshAccessToken(failedToken: string): Promise<string | null> {
  const session = useAuthStore.getState().session
  // Başqa sorğu artıq yeniləyibsə, yeni tokeni götürürük.
  if (session && session.accessToken !== failedToken) return session.accessToken
  if (!session?.refreshToken) return null

  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      })
      if (!response.ok) {
        useAuthStore.getState().clearSession()
        return null
      }
      const next = await response.json() as LoginResponse
      useAuthStore.getState().setSession(next)
      return next.accessToken
    } catch {
      // Şəbəkə xətası sessiyanı silmir — növbəti sorğuda yenidən cəhd olunur.
      return null
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

// Access token bitibsə (401), tokeni yeniləyib sorğunu bir dəfə təkrarlayır.
async function authFetch(accessToken: string, url: string, init: RequestInit = {}) {
  const send = (token: string) => fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  const response = await send(accessToken)
  if (response.status !== 401) return response
  const freshToken = await refreshAccessToken(accessToken)
  return freshToken ? send(freshToken) : response
}

// SignalR yenidən qoşulanda ən son tokeni götürsün.
export const currentAccessToken = (fallback: string) => useAuthStore.getState().session?.accessToken ?? fallback

// Server tərəfdə refresh token ləğv olunur, sonra sessiya silinir.
export async function logout() {
  const refreshToken = useAuthStore.getState().session?.refreshToken
  useAuthStore.getState().clearSession()
  if (!refreshToken) return
  await fetch(`${apiBaseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  }).catch(() => undefined)
}

export async function login(request: LoginRequest): Promise<LoginResponse> {
  const response = await fetch(`${apiBaseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<LoginResponse>
}

export async function getCurrentUser(accessToken: string): Promise<CurrentUser> {
  const response = await authFetch(accessToken, `${apiBaseUrl}/api/auth/me`)

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<CurrentUser>
}

export async function getTables(accessToken: string): Promise<RestaurantTable[]> {
  const response = await authFetch(accessToken, `${apiBaseUrl}/api/tables`)

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<RestaurantTable[]>
}

export async function createTable(accessToken: string, request: TableWriteRequest): Promise<RestaurantTable> {
  const response = await authFetch(accessToken, `${apiBaseUrl}/api/tables`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<RestaurantTable>
}

export async function updateTable(
  accessToken: string,
  tableId: string,
  request: TableWriteRequest,
): Promise<RestaurantTable> {
  const response = await authFetch(accessToken, `${apiBaseUrl}/api/tables/${tableId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<RestaurantTable>
}

export async function authorizedRequest<T>(accessToken: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await authFetch(accessToken, `${apiBaseUrl}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

  if (!response.ok) throw Object.assign(new Error(await readError(response)), { status: response.status })
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const getMenuCategories = (token: string) =>
  authorizedRequest<MenuCategory[]>(token, '/api/menu-categories')

export const createMenuCategory = (token: string, request: MenuCategoryWriteRequest) =>
  authorizedRequest<MenuCategory>(token, '/api/menu-categories', 'POST', request)

export const deleteMenuCategory = (token: string, id: string) =>
  authorizedRequest<void>(token, `/api/menu-categories/${id}`, 'DELETE')

export const updateMenuCategory = (token: string, id: string, request: MenuCategoryWriteRequest) =>
  authorizedRequest<MenuCategory>(token, `/api/menu-categories/${id}`, 'PUT', request)

export const getMenuItems = (token: string) =>
  authorizedRequest<MenuItem[]>(token, '/api/menu-items')

export const createMenuItem = (token: string, request: MenuItemWriteRequest) =>
  authorizedRequest<MenuItem>(token, '/api/menu-items', 'POST', request)

export const updateMenuItem = (token: string, id: string, request: MenuItemWriteRequest) =>
  authorizedRequest<MenuItem>(token, `/api/menu-items/${id}`, 'PUT', request)

export const setMenuItemAvailability = (token: string, id: string, isAvailable: boolean) =>
  authorizedRequest<void>(token, `/api/menu-items/${id}/availability`, 'PUT', isAvailable)

// points = null — yemək balla alınmır.
export const setMenuItemReward = (token: string, id: string, points: number | null) =>
  authorizedRequest<void>(token, `/api/menu-items/${id}/reward`, 'PUT', { points })

// Yalnız dəyişən yeməklər göndərilir; biri səhvdirsə, heç biri yazılmır.
export const setMenuItemRewards = (token: string, items: { menuItemId: string; points: number | null }[]) =>
  authorizedRequest<void>(token, '/api/menu-items/rewards', 'PUT', { items })

export const deactivateMenuItem = (token: string, id: string) =>
  authorizedRequest<void>(token, `/api/menu-items/${id}`, 'DELETE')

// Açıq hesabı və ya rezervi olan masanı server silmir (409).
export const deleteTable = (token: string, tableId: string) =>
  authorizedRequest<void>(token, `/api/tables/${tableId}`, 'DELETE')

// Köhnə QR dərhal işləməz olur — çap olunmuş kağız itəndə və ya oğurlananda.
export const regenerateTableQr = (token: string, tableId: string) =>
  authorizedRequest<{ qrToken: string }>(token, `/api/tables/${tableId}/qr/regenerate`, 'POST')
