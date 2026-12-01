import { customerRequest, type CustomerMenuCategory, type CustomerMenuItem } from './customerApi';

export type ReservableRestaurant = {
  id: string;
  name: string;
  deposit: number;
  prepayPercent: number;
  freeCancelHours: number;
  durationMinutes: number;
};

export type ReservableTable = { id: string; number: number; capacity: number };
// exact = false: istənilən ölçüdə boş masa yoxdur, daha böyükləri göstərilir.
export type TableAvailability = { exact: boolean; tables: ReservableTable[] };
export type RestaurantMenu = { categories: CustomerMenuCategory[]; items: CustomerMenuItem[] };
export type ReservationItemRequest = { menuItemId: string; quantity: number; notes: string | null };

export type CreateReservationRequest = {
  restaurantId: string;
  tableId: string;
  startsAt: string;
  partySize: number;
  notes: string | null;
  items: ReservationItemRequest[];
  // Ekranda göstərilən məbləğ; server başqa məbləğ hesablasa, ödəniş tutulmur.
  expectedAmount: number;
};

// Backend enum-ları rəqəm kimi göndərir.
export const ReservationStatus = { Confirmed: 1, Seated: 2, Completed: 3, Cancelled: 4, NoShow: 5 } as const;
export const ReservationPaymentStatus = { Paid: 1, Refunded: 2, Kept: 3, Applied: 4 } as const;

export type CustomerReservation = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  tableNumber: number;
  partySize: number;
  startsAt: string;
  endsAt: string | null;
  status: number;
  notes: string | null;
  freeCancelUntil: string;
  paidAmount: number;
  refundedAmount: number;
  paymentStatus: number;
  sentToKitchenAt: string | null;
  itemsTotal: number;
  items: { menuItemId: string; menuItemName: string; unitPrice: number; quantity: number; notes: string | null }[];
};

export const getReservableRestaurants = () =>
  customerRequest<ReservableRestaurant[]>('/api/customer/restaurants');

export const getRestaurantMenu = (restaurantId: string) =>
  customerRequest<RestaurantMenu>(`/api/customer/restaurants/${encodeURIComponent(restaurantId)}/menu`);

export const getAvailableTables = (restaurantId: string, startsAt: Date, partySize: number) =>
  customerRequest<TableAvailability>(
    `/api/customer/restaurants/${encodeURIComponent(restaurantId)}/tables?startsAt=${encodeURIComponent(startsAt.toISOString())}&partySize=${partySize}`,
  );

export const getMyReservations = () =>
  customerRequest<CustomerReservation[]>('/api/customer/reservations');

export const createReservation = (request: CreateReservationRequest) =>
  customerRequest<CustomerReservation>('/api/customer/reservations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });

export const cancelMyReservation = (id: string) =>
  customerRequest<CustomerReservation>(`/api/customer/reservations/${encodeURIComponent(id)}/cancel`, { method: 'POST' });

const WEEKDAYS = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];

export const two = (value: number) => String(value).padStart(2, '0');
export const timeLabel = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;
export const weekdayLabel = (date: Date) => WEEKDAYS[date.getDay()];
export const dayLabel = (date: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;
export const fullDateLabel = (date: Date) => `${dayLabel(date)}, ${weekdayLabel(date)} · ${timeLabel(date)}`;
