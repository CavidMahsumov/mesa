import { apiBaseUrl, authorizedRequest } from '../auth/authApi'
import type { LoginResponse } from '../auth/authTypes'

export type RestaurantProfile = { name: string; code: string; contactName: string | null; contactEmail: string | null; createdAt: string }
export type RegisterRestaurant = { restaurantName: string; restaurantCode: string; fullName: string; email: string; password: string }
export type RegisterResult = { restaurantCode: string; session: LoginResponse }

// Giriş tələb etmir: yeni restoran hesabı və onun ilk admini yaranır.
export async function registerRestaurant(request: RegisterRestaurant): Promise<RegisterResult> {
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl}/api/restaurants/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })
  } catch {
    throw new Error('Sistemə qoşulmaq alınmadı. İnterneti yoxla və yenidən cəhd et.')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string } | null
    throw new Error(body?.message ?? 'Qeydiyyat alınmadı. Yenidən cəhd et.')
  }
  return response.json() as Promise<RegisterResult>
}

export const getRestaurant = (token: string) =>
  authorizedRequest<RestaurantProfile>(token, '/api/restaurants/mine')

export const renameRestaurant = (token: string, name: string) =>
  authorizedRequest<RestaurantProfile>(token, '/api/restaurants/mine', 'PUT', { name })

export const closeRestaurant = (token: string, password: string) =>
  authorizedRequest<void>(token, '/api/restaurants/mine/close', 'POST', { password })

const LETTERS: Record<string, string> = { ə: 'e', ı: 'i', ö: 'o', ü: 'u', ş: 's', ç: 'c', ğ: 'g' }

// Serverlə eyni qayda: yalnız latın hərfi, rəqəm və tire, 3–20 simvol.
export const codeFromName = (name: string) =>
  [...name.toLocaleLowerCase('az')].map((letter) => LETTERS[letter] ?? letter).join('').replace(/[^a-z0-9]/g, '').slice(0, 14).toUpperCase()

export const cleanCode = (value: string) =>
  [...value.toLocaleLowerCase('az')].map((letter) => LETTERS[letter] ?? letter).join('').replace(/[^a-z0-9-]/g, '').slice(0, 20).toUpperCase()
