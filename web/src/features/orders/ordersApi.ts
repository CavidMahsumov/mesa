import { authorizedRequest } from '../auth/authApi'
import { errorStatus, type DiscountTypeValue } from '../kitchen/kitchenApi'

export { DiscountType, getOpenOrders, isAddedLater, markOrderItemReady, KitchenStatus, type DiscountTypeValue, type KitchenOrder as OpenOrder, type KitchenOrderLine as OpenOrderLine } from '../kitchen/kitchenApi'

// Restoranın servis faizi (0–30). Hesabda servis açılanda bu faiz götürülür.
export const getServiceChargePercent = async (token: string) =>
  (await authorizedRequest<{ percent: number }>(token, '/api/settings/service-charge')).percent

export const setServiceChargePercent = async (token: string, percent: number) =>
  (await authorizedRequest<{ percent: number }>(token, '/api/settings/service-charge', 'PUT', { percent })).percent

// Bal sistemi: hesab bağlananda QR ilə sifariş vermiş qeydiyyatlı müştəriyə yazılan bal.
// gamePoints — yemək gözləyərkən oyunda udana yazılan bal (hər hesabda bir dəfə).
export type PointsSetting = { enabled: boolean; pointsPerOrder: number; gameEnabled?: boolean; gamePoints?: number }

export const getPointsSetting = (token: string) =>
  authorizedRequest<PointsSetting>(token, '/api/settings/points')

export const setPointsSetting = (token: string, setting: PointsSetting) =>
  authorizedRequest<PointsSetting>(token, '/api/settings/points', 'PUT', setting)

export const setOrderServiceCharge = (token: string, orderId: string, applied: boolean) =>
  authorizedRequest<void>(token, `/api/orders/${orderId}/service-charge`, 'PATCH', { applied })

export const applyOrderDiscount = (token: string, orderId: string, type: DiscountTypeValue, value: number) =>
  authorizedRequest<void>(token, `/api/orders/${orderId}/discount`, 'PUT', { type, value })

export const removeOrderDiscount = (token: string, orderId: string) =>
  authorizedRequest<void>(token, `/api/orders/${orderId}/discount`, 'DELETE')

export const completeOrder = (token: string, orderId: string, cashAmount: number, cardAmount: number) =>
  authorizedRequest<void>(token, `/api/orders/${orderId}/complete`, 'POST', { cashAmount, cardAmount })

export const cancelOrder = (token: string, orderId: string) =>
  authorizedRequest<void>(token, `/api/orders/${orderId}/cancel`, 'POST')

export const cancelOrderItem = (token: string, orderItemId: string) =>
  authorizedRequest<void>(token, `/api/orders/items/${orderItemId}/cancel`, 'POST')

// Hazır yemək itki kimi silinir: hesabdan çıxır, ərzaq anbara qayıtmır.
export const writeOffOrderItem = (token: string, orderItemId: string, reason: string) =>
  authorizedRequest<void>(token, `/api/orders/items/${orderItemId}/waste`, 'POST', { reason })

// Rezervdə qabaqcadan ödənilən çıxılandan sonra masada alınacaq məbləğ.
export const amountDue = (order: { totalAmount: number; prepaidAmount?: number }) =>
  Math.max(0, Math.round((order.totalAmount - (order.prepaidAmount ?? 0)) * 100) / 100)

export type WaiterOption = { id: string; fullName: string }

export const getWaiters = (token: string) =>
  authorizedRequest<WaiterOption[]>(token, '/api/orders/waiters')

// Masanın açıq hesabı (yeməklər, məbləğ) olduğu kimi başqa ofisianta keçir.
export const transferTable = (token: string, tableId: string, waiterId: string) =>
  authorizedRequest<{ tableNumber: number; toWaiterName: string }>(token, `/api/orders/tables/${tableId}/transfer`, 'POST', { waiterId })

// Domen qaydalarının ingiliscə mesajlarını admin üçün başa düşülən dilə çeviririk.
const knownMessages: [string, string][] = [
  ['must be ready before completing', 'Hesabı bağlamaq üçün bütün yeməklər hazır olmalıdır.'],
  ['no active items cannot be completed', 'Bu sifarişdə aktiv yemək qalmayıb — onu ləğv et.'],
  ['ready order item cannot be cancelled', 'Hazır yemək ləğv edilə bilməz — itki kimi sil.'],
  ['only an open order can be modified', 'Bu sifariş artıq bağlanıb və ya ləğv olunub.'],
  ['already cancelled', 'Bu yemək artıq ləğv olunub.'],
  ['kartın cəmi', 'Hesabın məbləği dəyişib — məbləği yoxlayıb yenidən bağla.'],
  ['artıq bu ofisiantdadır', 'Masa artıq bu ofisiantdadır.'],
  ['ofisiant tapılmadı', 'Seçilən ofisiant artıq aktiv deyil — başqasını seç.'],
  ['açıq hesab yoxdur', 'Bu masanın hesabı artıq bağlanıb. Siyahı yeniləndi.'],
]

export function orderErrorMessage(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  const known = knownMessages.find(([fragment]) => message.includes(fragment))
  if (known) return known[1]
  if (errorStatus(error) === 404) return 'Sifariş tapılmadı — yəqin ki, artıq bağlanıb. Siyahı yeniləndi.'
  if (errorStatus(error) === 403) return 'Bu əməliyyat üçün admin icazəsi lazımdır.'
  // Domen yoxlamaları (endirim, servis faizi) Azərbaycan dilində mesaj qaytarır — texniki sonluğu kəsirik.
  if (errorStatus(error) === 400 && error instanceof Error) return error.message.replace(/\s*\(Parameter '.*'\)$/, '')
  return fallback
}
