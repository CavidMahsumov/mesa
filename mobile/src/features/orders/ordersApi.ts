import { apiRequest, apiSend } from '@/lib/api';

// Backend enum-ları rəqəm kimi göndərir.
export const KitchenStatus = { Preparing: 1, Ready: 2 } as const;
export type KitchenStatusValue = (typeof KitchenStatus)[keyof typeof KitchenStatus];

export type OrderLine = {
  id: string;
  menuItemName: string;
  unitPrice: number;
  quantity: number;
  kitchenStatus: KitchenStatusValue;
  notes: string | null;
  sentToKitchenAt: string;
  // Hazırlanma yeri; null əsas mətbəx deməkdir.
  stationId: string | null;
  stationName: string;
  stationIcon: string | null;
  // Yeməyi müştəri özü QR ilə sifariş edib; köhnə backend göndərməyə bilər.
  orderedByCustomer?: boolean;
  // Balla alınan hədiyyə yemək; adi yeməkdə 0.
  redeemedPoints?: number;
  // Ofisiant masaya verəndə serverdə yazılır.
  servedAt?: string | null;
};

// Rezervin yeməkləri indi mətbəxə düşdü və masa bu ofisiantdadır.
export type ReservationDueNotification = { tableNumber: number; customerName: string; startsAt: string; itemCount: number };

export type TableReservation = {
  id: string;
  tableId: string;
  tableNumber: number;
  customerName: string;
  customerPhone: string;
  partySize: number;
  startsAt: string;
  endsAt: string | null;
  status: number;
  notes: string | null;
};

export function getReservations(token: string, from: Date, to: Date) {
  return apiRequest<TableReservation[]>(`/api/reservations?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`, token);
}

// Müştəri gəldi: qabaqcadan ödədiyi məbləğ bu masanın hesabından çıxılacaq.
export function seatReservation(token: string, reservationId: string) {
  return apiSend<void>(`/api/reservations/${reservationId}/seat`, token, 'POST');
}

export function setItemServed(token: string, orderItemId: string, served: boolean) {
  return apiSend<void>(`/api/orders/items/${orderItemId}/served`, token, 'PATCH', { served });
}

// Müştəri QR ilə sifariş verəndə masanın ofisiantına gəlir.
export type CustomerOrderPlacedNotification = { tableNumber: number; itemCount: number; addedToExisting: boolean };

export type WaiterOrder = {
  id: string;
  tableId: string;
  tableNumber: number;
  waiterName: string;
  status: number;
  createdAt: string;
  // Rəqəmləri server hesablayır: ara cəm → endirim → servis → cəmi.
  subtotal: number;
  serviceChargeApplied: boolean;
  serviceChargePercent: number;
  serviceChargeAmount: number;
  discountType: 1 | 2 | null;
  discountValue: number;
  discountAmount: number;
  totalAmount: number;
  // Rezervdə qabaqcadan ödənilib, hesabdan çıxılır.
  prepaidAmount?: number;
  items: OrderLine[];
};

export type OrderItemReadyNotification = {
  orderId: string;
  orderItemId: string;
  waiterId: string;
  tableNumber: number;
  menuItemName: string;
  quantity: number;
  stationName: string;
  stationIcon: string | null;
};

export type WaiterOption = { id: string; fullName: string };

// Masa bir ofisiantdan digərinə keçəndə hər ikisinə gəlir.
export type TableTransferredNotification = {
  tableId: string;
  tableNumber: number;
  fromWaiterId: string;
  fromWaiterName: string;
  toWaiterId: string;
  toWaiterName: string;
};

// Növbədə olmayan ofisiantda müştəri sifarişi və rezerv gəlmir.
export async function getShift(token: string) {
  return (await apiRequest<{ onShift: boolean }>('/api/shift', token)).onShift;
}

export async function setShift(token: string, onShift: boolean) {
  return (await apiSend<{ onShift: boolean }>('/api/shift', token, 'PUT', { onShift })).onShift;
}

export function getWaiters(token: string) {
  return apiRequest<WaiterOption[]>('/api/orders/waiters', token);
}

export function transferTable(token: string, tableId: string, waiterId: string) {
  return apiSend<TableTransferredNotification>(`/api/orders/tables/${tableId}/transfer`, token, 'POST', { waiterId });
}

export type Station = { name: string; icon: string };

// Köhnə backend stansiya göndərmirsə yemək əsas mətbəxdən gəlir.
export const stationOf = (source: { stationName?: string | null; stationIcon?: string | null }): Station => ({
  name: source.stationName?.trim() || 'Mətbəx',
  icon: source.stationIcon?.trim() || '🍳',
});

const BACK_VOWELS = 'aıou';
const FRONT_VOWELS = 'eəiöü';

// Çıxışlıq hal şəkilçisi son saitə görə seçilir: Bar → Bardan, Mətbəx → Mətbəxdən.
export function ablative(name: string) {
  const lower = name.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
  for (let index = lower.length - 1; index >= 0; index -= 1) {
    if (BACK_VOWELS.includes(lower[index])) return `${name}dan`;
    if (FRONT_VOWELS.includes(lower[index])) return `${name}dən`;
  }
  return `${name}dan`;
}

// Azərbaycan əlifbasında böyük "i" hərfi "İ"-dir.
export const upperAz = (text: string) => text.replace(/i/g, 'İ').toUpperCase();

// Sifariş açılandan bir dəqiqə sonra göndərilən yemək "sonradan əlavə olunmuş" sayılır.
export const isAddedLater = (order: Pick<WaiterOrder, 'createdAt'>, item: Pick<OrderLine, 'sentToKitchenAt'>) =>
  new Date(item.sentToKitchenAt).getTime() - new Date(order.createdAt).getTime() > 60000;

export type CreateOrderResult = { id: string; addedToExisting: boolean };

export function getMyOrders(token: string) {
  return apiRequest<WaiterOrder[]>('/api/orders/my', token);
}

// Admin restoran üçün təyin etdiyi servis faizi; 0 olanda servis düyməsi göstərilmir.
export async function getServiceChargePercent(token: string) {
  const result = await apiRequest<{ percent: number }>('/api/settings/service-charge', token);
  return result.percent;
}

export function setOrderServiceCharge(token: string, orderId: string, applied: boolean) {
  return apiSend<void>(`/api/orders/${orderId}/service-charge`, token, 'PATCH', { applied });
}
