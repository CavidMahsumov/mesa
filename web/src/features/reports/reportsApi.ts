import { authorizedRequest } from '../auth/authApi'

export type RevenueSummary = {
  revenue: number
  orderCount: number
  averageCheck: number
  subtotal: number
  discountTotal: number
  discountedOrderCount: number
  serviceChargeTotal: number
  serviceChargeOrderCount: number
  itemsSold: number
  cancelledOrderCount: number
  cashTotal: number
  cardTotal: number
  // Rezervdə qabaqcadan ödənilib, hesabdan çıxılan.
  prepaidTotal?: number
}

export type RevenueReport = {
  from: string
  to: string
  summary: RevenueSummary
  previousPeriod: RevenueSummary
  byDay: { date: string; revenue: number; orderCount: number }[]
  byHour: { hour: number; revenue: number; orderCount: number }[]
  topItems: { name: string; quantity: number; revenue: number }[]
  byWaiter: { waiterId: string; waiterName: string; orderCount: number; revenue: number }[]
  byStation: { stationId: string | null; stationName: string; stationIcon: string | null; quantity: number; revenue: number }[]
}

// from və to "yyyy-MM-dd" iş günləridir (06:00 – növbəti gün 06:00, Bakı vaxtı), hər ikisi daxildir.
export const getRevenueReport = (token: string, from: string, to: string) =>
  authorizedRequest<RevenueReport>(token, `/api/reports/revenue?from=${from}&to=${to}`)

// ---- İş günü tarixləri (serverlə eyni qayda: Bakı UTC+4, gün 06:00-da başlayır) ----

const BAKU_OFFSET_MS = 4 * 60 * 60 * 1000
const BUSINESS_DAY_START_MS = 6 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

// Tarixləri saat qurşağından asılı olmayan UTC gecəyarısı kimi saxlayırıq — yalnız gün hesabı üçün.
const fromIso = (iso: string) => new Date(`${iso}T00:00:00Z`)
export const toIso = (date: Date) => date.toISOString().slice(0, 10)
export const addDays = (iso: string, days: number) => toIso(new Date(fromIso(iso).getTime() + days * DAY_MS))
export const daysBetween = (from: string, to: string) => Math.round((fromIso(to).getTime() - fromIso(from).getTime()) / DAY_MS) + 1

// Bakıda indi saat 02:00-dırsa, iş günü hələ dünəndir.
export const currentBusinessDate = (now = Date.now()) => toIso(new Date(now + BAKU_OFFSET_MS - BUSINESS_DAY_START_MS))

export type PresetKey = 'today' | 'yesterday' | 'week' | 'month' | 'lastMonth' | 'last30' | 'last60' | 'last90'

export const PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'today', label: 'Bu gün' },
  { key: 'yesterday', label: 'Dünən' },
  { key: 'week', label: 'Bu həftə' },
  { key: 'month', label: 'Bu ay' },
  { key: 'lastMonth', label: 'Keçən ay' },
  { key: 'last30', label: 'Son 30 gün' },
  { key: 'last60', label: 'Son 60 gün' },
  { key: 'last90', label: 'Son 90 gün' },
]

export function presetRange(key: PresetKey, today = currentBusinessDate()): { from: string; to: string } {
  const date = fromIso(today)
  switch (key) {
    case 'today': return { from: today, to: today }
    case 'yesterday': { const day = addDays(today, -1); return { from: day, to: day } }
    case 'week': {
      // Həftə bazar ertəsi başlayır.
      const weekday = (date.getUTCDay() + 6) % 7
      return { from: addDays(today, -weekday), to: today }
    }
    case 'month': return { from: `${today.slice(0, 8)}01`, to: today }
    case 'lastMonth': {
      const firstThisMonth = `${today.slice(0, 8)}01`
      const lastPrev = addDays(firstThisMonth, -1)
      return { from: `${lastPrev.slice(0, 8)}01`, to: lastPrev }
    }
    case 'last30': return { from: addDays(today, -29), to: today }
    case 'last60': return { from: addDays(today, -59), to: today }
    case 'last90': return { from: addDays(today, -89), to: today }
  }
}

const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek']
const MONTHS_LONG = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr']
const WEEKDAYS = ['B.', 'B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.']

export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
export const longDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS_LONG[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
export const weekdayOf = (iso: string) => WEEKDAYS[fromIso(iso).getUTCDay()]

export function rangeLabel(from: string, to: string) {
  if (from === to) return longDate(from)
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  const lastDayOfMonth = addDays(`${addDays(`${to.slice(0, 8)}01`, 32).slice(0, 8)}01`, -1)
  // Tam bir ay seçiləndə "Oktyabr 2026" yazırıq.
  if (from.slice(0, 7) === to.slice(0, 7) && from.endsWith('-01') && to === lastDayOfMonth) {
    return `${MONTHS_LONG[Number(from.slice(5, 7)) - 1]} ${from.slice(0, 4)}`
  }
  return `${shortDate(from)}${sameYear ? '' : ` ${from.slice(0, 4)}`} – ${shortDate(to)} ${to.slice(0, 4)}`
}
