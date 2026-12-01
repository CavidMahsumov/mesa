import { useEffect } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { isCustomerSessionUsable, readCustomerSession } from '@/features/customer/customerSession';

// Telefon kamerası "mesa://table/<açar>" QR-ını oxuyanda tətbiq bu ekranla açılır və masanın menyusuna keçir.
export default function TableDeepLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();

  useEffect(() => {
    const qrToken = typeof token === 'string' ? token : '';
    readCustomerSession().then((session) => {
      if (!qrToken) router.replace('/');
      else if (isCustomerSessionUsable(session)) router.replace(`/customer/menu?qr=${encodeURIComponent(qrToken)}` as Href);
      else router.replace('/customer/login' as Href);
    }).catch(() => router.replace('/'));
  }, [token]);

  return null;
}
