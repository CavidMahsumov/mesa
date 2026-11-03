import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { OrdersLiveProvider } from '@/features/orders/OrdersLiveProvider';

export default function RootLayout() {
  return (
    <OrdersLiveProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: '#f5f5f1' },
          animation: 'fade',
        }}
      />
    </OrdersLiveProvider>
  );
}
