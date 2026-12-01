import { API_BASE_URL } from '@/lib/api';
import { clearCustomerSession, readCustomerSession, saveCustomerSession, type CustomerSession } from './customerSession';

// QR-ın içindəki ünvan: "mesa://table/<açar>". Açar 32 (yeni) və ya 64 (köhnə masalar) simvoldur.
const QR_PATTERN = /^mesa:\/\/table\/([A-Za-z0-9_-]{16,128})$/;

export function parseTableQr(data: string): string | null {
  return QR_PATTERN.exec(data.trim())?.[1] ?? null;
}

export type CustomerTable = { tableId: string; tableNumber: number; capacity: number; restaurantId: string; restaurantName: string };
export type CustomerMenuCategory = { id: string; name: string; description: string | null; sortOrder: number };
export type CustomerMenuItem = { id: string; menuCategoryId: string; name: string; description: string | null; price: number; imageUrl: string | null; rewardPoints?: number | null };
export type CustomerMenu = { table: CustomerTable; categories: CustomerMenuCategory[]; items: CustomerMenuItem[] };
export type CustomerOrderLine = { id: string; menuItemName: string; quantity: number; unitPrice: number; kitchenStatus: 1 | 2; notes: string | null; sentToKitchenAt: string; redeemedPoints?: number };
// redeem — yemək balla alınır (yalnız qeydiyyatlı müştəri).
export type CustomerOrderItemRequest = { menuItemId: string; quantity: number; notes: string | null; redeem?: boolean };

// Serverin ingiliscə domen mesajlarını müştəri üçün anlaşılan dilə çeviririk.
const KNOWN_MESSAGES: [string, string][] = [
  ['not found or are unavailable', 'Seçdiyin yeməklərdən biri artıq menyuda yoxdur. Menyunu yenilə.'],
  ['not enough stock', 'Bu yeməyin ərzağı bitib. Başqa yemək seç və ya ofisianta yaxınlaş.'],
  ['recipe is missing', 'Bu yemək hazırda sifariş üçün açıq deyil.'],
  ['Restaurant was not found', 'Restoran hazırda sifariş qəbul etmir.'],
  ['Table was not found', 'Bu masa hazırda aktiv deyil.'],
];

function friendly(message: string) {
  return KNOWN_MESSAGES.find(([fragment]) => message.includes(fragment))?.[1] ?? message;
}

export class CustomerApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Eyni anda yalnız bir yeniləmə: istifadə olunmuş refresh token ikinci dəfə gəlsə, server bütün sessiyaları bağlayır.
let refreshInFlight: Promise<CustomerSession | null> | null = null;

function refreshSession(session: CustomerSession) {
  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(API_BASE_URL + '/api/customer-auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!response.ok) {
        await clearCustomerSession();
        return null;
      }
      const next = await response.json() as CustomerSession;
      await saveCustomerSession(next);
      return next;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

// Müştəri sorğusu: access token bitibsə (401) tokeni yeniləyib bir dəfə təkrarlayır.
export async function customerRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = await readCustomerSession();
  if (!session) throw new CustomerApiError('Sessiya bitib, yenidən daxil ol.', 401);

  const send = (token: string) => fetch(API_BASE_URL + path, {
    ...init,
    headers: { ...(init.headers as Record<string, string> | undefined), Authorization: 'Bearer ' + token },
  });

  let response: Response;
  try {
    response = await send(session.accessToken);
    if (response.status === 401) {
      const fresh = await refreshSession(session);
      if (!fresh) throw new CustomerApiError('Sessiya bitib, yenidən daxil ol.', 401);
      response = await send(fresh.accessToken);
    }
  } catch (error) {
    if (error instanceof CustomerApiError) throw error;
    throw new CustomerApiError('Sistemə qoşulmaq alınmadı. Şəbəkəni yoxla.', 0);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    throw new CustomerApiError(friendly(payload?.message || 'Sorğu alınmadı. Yenidən cəhd et.'), response.status);
  }
  return response.json() as Promise<T>;
}

export const getMenuByQr = (qrToken: string) =>
  customerRequest<CustomerMenu>(`/api/customer/tables/${encodeURIComponent(qrToken)}/menu`);

export const placeCustomerOrder = (qrToken: string, items: CustomerOrderItemRequest[]) =>
  customerRequest<{ orderId: string; addedToExisting: boolean }>('/api/customer/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qrToken, items }),
  });

// Bal — hər restoranda ayrıca. Hesab bağlananda QR ilə sifariş vermiş qeydiyyatlı müştəriyə yazılır.
export type PointBalance = { restaurantId: string; restaurantName: string; points: number; pointsEnabled: boolean };
export type RestaurantPoints = { points: number; pointsEnabled: boolean; pointsPerOrder: number };

export const getMyPoints = () => customerRequest<PointBalance[]>('/api/customer/points');

export const getRestaurantPoints = (restaurantId: string) =>
  customerRequest<RestaurantPoints>(`/api/customer/points/${encodeURIComponent(restaurantId)}`);

export const getTableByQr = (qrToken: string) =>
  customerRequest<CustomerTable>(`/api/customer/tables/${encodeURIComponent(qrToken)}`);

export const getMyTableOrder = (qrToken: string) =>
  customerRequest<CustomerOrderLine[]>(`/api/customer/orders/current?qrToken=${encodeURIComponent(qrToken)}`);
