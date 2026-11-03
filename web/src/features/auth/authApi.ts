import type { CurrentUser, LoginRequest, LoginResponse, MenuCategory, MenuCategoryWriteRequest, MenuItem, MenuItemWriteRequest, RestaurantTable, TableWriteRequest } from './authTypes'

export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5037').replace(/\/$/, '')

async function readError(response: Response) {
  const body = await response.json().catch(() => null) as { message?: string; title?: string } | null
  return body?.message ?? body?.title ?? `Sorğu uğursuz oldu (${response.status}).`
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
  const response = await fetch(`${apiBaseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<CurrentUser>
}

export async function getTables(accessToken: string): Promise<RestaurantTable[]> {
  const response = await fetch(`${apiBaseUrl}/api/tables`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<RestaurantTable[]>
}

export async function createTable(accessToken: string, request: TableWriteRequest): Promise<RestaurantTable> {
  const response = await fetch(`${apiBaseUrl}/api/tables`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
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
  const response = await fetch(`${apiBaseUrl}/api/tables/${tableId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
  })

  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<RestaurantTable>
}

export async function authorizedRequest<T>(accessToken: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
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

export const deactivateMenuItem = (token: string, id: string) =>
  authorizedRequest<void>(token, `/api/menu-items/${id}`, 'DELETE')
