import { authorizedRequest } from '../auth/authApi'

// Backend enum-ları rəqəm kimi göndərir.
export const ReservationStatus = { Confirmed: 1, Seated: 2, Completed: 3, Cancelled: 4, NoShow: 5 } as const
export const ReservationPaymentStatus = { Paid: 1, Refunded: 2, Kept: 3, Applied: 4 } as const

export type ReservationLine = { menuItemId: string; menuItemName: string; unitPrice: number; quantity: number; notes: string | null }

export type Reservation = {
  id: string
  tableId: string
  tableNumber: number
  customerName: string
  customerPhone: string
  partySize: number
  startsAt: string
  // null — vaxtsız: hesab bağlanana qədər masa tutulur.
  endsAt: string | null
  status: number
  notes: string | null
  freeCancelUntil: string
  paidAmount: number
  refundedAmount: number
  paymentStatus: number
  restaurantOrderId: string | null
  sentToKitchenAt: string | null
  // Yeməklər mətbəxə göndərilə bilməyəndə səbəbi.
  kitchenIssue: string | null
  itemsTotal: number
  items: ReservationLine[]
}

export type KitchenReservation = {
  id: string
  tableNumber: number
  customerName: string
  partySize: number
  startsAt: string
  sendAt: string
  kitchenIssue: string | null
  items: ReservationLine[]
}

export type ReservationSetting = {
  enabled: boolean
  deposit: number
  prepayPercent: number
  freeCancelHours: number
  durationMinutes: number
  kitchenLeadMinutes: number
}

// SignalR "ReservationDue": rezervin yeməkləri indi mətbəxə düşdü.
export type ReservationDue = { tableNumber: number; customerName: string; startsAt: string; itemCount: number }

export const isActiveReservation = (reservation: Reservation) =>
  reservation.status === ReservationStatus.Confirmed || reservation.status === ReservationStatus.Seated

// Sifariş xidmətinin ingiliscə səbəbləri admin və mətbəx üçün.
const KITCHEN_ISSUES: [string, string][] = [
  ['not enough stock', 'ərzaq çatmır.'],
  ['recipe is missing', 'yeməyin resepti yoxdur.'],
  ['not found or are unavailable', 'yeməklərdən biri menyuda söndürülüb.'],
  ['Table was not found', 'masa aktiv deyil.'],
  ['missing or inactive', 'reseptdəki ərzaq aktiv deyil.'],
]

export const kitchenIssueText = (issue: string) =>
  KITCHEN_ISSUES.find(([fragment]) => issue.includes(fragment))?.[1] ?? issue

export const getReservations = (token: string, from: Date, to: Date) =>
  authorizedRequest<Reservation[]>(token, `/api/reservations?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`)

export const getKitchenReservations = (token: string, station?: string) =>
  authorizedRequest<KitchenReservation[]>(token, `/api/reservations/kitchen${station ? `?station=${encodeURIComponent(station)}` : ''}`)

export const seatReservation = (token: string, id: string) =>
  authorizedRequest<void>(token, `/api/reservations/${id}/seat`, 'POST')

export const cancelReservation = (token: string, id: string) =>
  authorizedRequest<void>(token, `/api/reservations/${id}/cancel`, 'POST')

export const markReservationNoShow = (token: string, id: string) =>
  authorizedRequest<void>(token, `/api/reservations/${id}/no-show`, 'POST')

export const changeReservationEnd = (token: string, id: string, endsAt: string | null) =>
  authorizedRequest<{ warnings: string[] }>(token, `/api/reservations/${id}/end`, 'PUT', { endsAt })

export const getReservationSetting = (token: string) =>
  authorizedRequest<ReservationSetting>(token, '/api/settings/reservations')

export const setReservationSetting = (token: string, setting: ReservationSetting) =>
  authorizedRequest<ReservationSetting>(token, '/api/settings/reservations', 'PUT', setting)
