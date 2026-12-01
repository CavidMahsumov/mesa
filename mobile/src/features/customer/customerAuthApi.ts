import { API_BASE_URL } from '@/lib/api';
import { clearCurrentTable } from './currentTable';
import { clearCustomerSession, readCustomerSession, type CustomerSession } from './customerSession';

export type CustomerRegisterRequest = { firstName: string; lastName: string; phoneNumber: string; password: string };
export type CustomerLoginRequest = { phoneNumber: string; password: string };
export type CustomerGuestRequest = { firstName: string; lastName: string; phoneNumber: string };

// Server mesajı Azərbaycan dilindədir (məs. "Bu nömrə ilə hesab artıq var"), olduğu kimi göstərilir.
async function post(path: string, body: unknown): Promise<CustomerSession> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Server 15 saniyə ərzində cavab vermədi. Şəbəkəni yoxla.');
    }
    throw new Error('Sistemə qoşulmaq alınmadı. Şəbəkəni yoxla.');
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(payload?.message || 'Giriş alınmadı. Bir az sonra yenidən yoxla.');
  }
  return response.json() as Promise<CustomerSession>;
}

export const registerCustomer = (request: CustomerRegisterRequest) => post('/api/customer-auth/register', request);

export const loginCustomer = (request: CustomerLoginRequest) => post('/api/customer-auth/login', request);

export const enterAsGuest = (request: CustomerGuestRequest) => post('/api/customer-auth/guest', request);

// Çıxış: sessiya telefondan silinir, serverdə refresh token ləğv olunur.
export async function logoutCustomer() {
  const session = await readCustomerSession();
  await clearCustomerSession();
  await clearCurrentTable();
  if (!session?.refreshToken) return;
  await fetch(API_BASE_URL + '/api/customer-auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  }).catch(() => undefined);
}
