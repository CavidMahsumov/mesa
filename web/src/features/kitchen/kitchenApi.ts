import { authorizedRequest } from '../auth/authApi'

// Backend enum-ları rəqəm kimi göndərir.
export const KitchenStatus = { Preparing: 1, Ready: 2 } as const
export type KitchenStatusValue = (typeof KitchenStatus)[keyof typeof KitchenStatus]

export const DiscountType = { Percent: 1, Amount: 2 } as const
export type DiscountTypeValue = (typeof DiscountType)[keyof typeof DiscountType]

export type KitchenOrderLine = {
  id: string
  menuItemName: string
  unitPrice: number
  quantity: number
  kitchenStatus: KitchenStatusValue
  notes: string | null
  sentToKitchenAt: string
  // Hansı ekranda bişirilir: null — əsas Mətbəx.
  stationId?: string | null
  stationName?: string | null
  stationIcon?: string | null
  // Yeməyi müştəri özü QR ilə sifariş edib.
  orderedByCustomer?: boolean
  // Balla alınan hədiyyə yemək; adi yeməkdə 0.
  redeemedPoints?: number
  servedAt?: string | null
}

export type KitchenOrder = {
  id: string
  tableId: string
  tableNumber: number
  // Köhnə backend göndərməyə bilər.
  waiterId?: string
  waiterName: string
  status: number
  createdAt: string
  // Rəqəmləri server hesablayır: ara cəm → endirim → servis → cəmi.
  subtotal: number
  serviceChargeApplied: boolean
  serviceChargePercent: number
  serviceChargeAmount: number
  discountType: DiscountTypeValue | null
  discountValue: number
  discountAmount: number
  totalAmount: number
  // Rezervdə qabaqcadan ödənilib, hesab bağlananda çıxılır.
  prepaidAmount?: number
  items: KitchenOrderLine[]
}

// Sifariş açılandan bir dəqiqə sonra göndərilən yemək "sonradan əlavə olunmuş" sayılır.
export const isAddedLater = (order: Pick<KitchenOrder, 'createdAt'>, item: Pick<KitchenOrderLine, 'sentToKitchenAt'>) =>
  new Date(item.sentToKitchenAt).getTime() - new Date(order.createdAt).getTime() > 60000

// Mətbəx üçün gözləmə hələ bişməyən ən köhnə yeməkdən sayılır, sifarişin açılmasından yox.
export const waitStartOf = (order: KitchenOrder) => {
  const pending = order.items.filter((item) => item.kitchenStatus !== KitchenStatus.Ready)
  const times = (pending.length > 0 ? pending : order.items).map((item) => new Date(item.sentToKitchenAt).getTime())
  return times.length > 0 ? Math.min(...times) : new Date(order.createdAt).getTime()
}

// station: "kitchen" — yalnız Mətbəx, id — həmin yer, boş — hamısı (filtr yalnız admin üçün işləyir).
export const getOpenOrders = (token: string, station?: string) =>
  authorizedRequest<KitchenOrder[]>(token, `/api/orders/open${station ? `?station=${encodeURIComponent(station)}` : ''}`)

export const markOrderItemReady = (token: string, orderItemId: string) =>
  authorizedRequest<void>(token, `/api/orders/items/${orderItemId}/ready`, 'PATCH')

// Səhv yerə düşən yemək başqa hazırlanma yerinə keçir; null — əsas Mətbəx.
export const moveOrderItem = (token: string, orderItemId: string, stationId: string | null) =>
  authorizedRequest<void>(token, `/api/orders/items/${orderItemId}/station`, 'PATCH', { stationId })

export const errorStatus = (error: unknown) =>
  error instanceof Error && 'status' in error ? Number((error as Error & { status: number }).status) : 0
