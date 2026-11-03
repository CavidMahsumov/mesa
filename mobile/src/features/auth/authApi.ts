import { API_BASE_URL } from '@/lib/api';
import type { MobileSession } from './authStorage';

export type MobileLoginRequest = {
  restaurantCode: string;
  email: string;
  password: string;
};

export async function login(request: MobileLoginRequest): Promise<MobileSession> {
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    response = await fetch(API_BASE_URL + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Server 15 saniyə ərzində cavab vermədi. Expo Go-da layihəni yenilə və şəbəkəni yoxla.');
    }
    throw new Error('Sistemə qoşulmaq alınmadı. Şəbəkəni yoxla.');
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 401) {
    throw new Error('Restoran kodu, email və ya şifrə yanlışdır.');
  }
  if (response.status === 403) {
    throw new Error('Bu hesabın giriş icazəsi yoxdur.');
  }
  if (!response.ok) {
    throw new Error('Giriş zamanı xəta baş verdi. Bir az sonra yenidən yoxla.');
  }

  return response.json() as Promise<MobileSession>;
}
