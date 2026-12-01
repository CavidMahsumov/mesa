import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import Animated, { SlideInUp, SlideOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HubConnectionBuilder, LogLevel, type HubConnection } from '@microsoft/signalr';
import { API_BASE_URL, latestToken } from '@/lib/api';
import { clearSession, isSessionUsable, readSession } from '@/features/auth/authStorage';
import {
  ablative, getMyOrders, getServiceChargePercent, getWaiters, KitchenStatus, setItemServed, setOrderServiceCharge, stationOf, transferTable as transferTableRequest, upperAz,
  type CustomerOrderPlacedNotification, type OrderItemReadyNotification, type ReservationDueNotification, type Station, type TableTransferredNotification, type WaiterOption, type WaiterOrder,
} from './ordersApi';

type ReadyToast = { key: number; tableNumber: number; text: string; extra: number; station: Station };

type OrdersLiveValue = {
  orders: WaiterOrder[];
  loading: boolean;
  error: string;
  live: boolean;
  servedIds: ReadonlySet<string>;
  // Mətbəxdə hazır olub, hələ masaya verilməyən yeməklərin sayı.
  pickupCount: number;
  refresh: () => Promise<void>;
  toggleServed: (orderItemId: string) => void;
  // Restoranın servis faizi; 0 olanda servis düyməsi gizlədilir.
  serviceChargePercent: number;
  setServiceCharge: (orderId: string, applied: boolean) => Promise<void>;
  // Masanı ötürmək üçün digər aktiv ofisiantlar (özün siyahıda olmursan).
  loadOtherWaiters: () => Promise<WaiterOption[]>;
  transferTable: (tableId: string, waiterId: string) => Promise<TableTransferredNotification>;
};

const OrdersLiveContext = createContext<OrdersLiveValue | null>(null);

const POLL_WHEN_OFFLINE_MS = 20000;
const NO_ORDERS: WaiterOrder[] = [];

export function OrdersLiveProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<{ token: string; userId: string } | null>(null);
  // Bütün məlumat tokenə bağlıdır ki, hesab dəyişəndə əvvəlki ofisiantın sifarişləri bir an belə görünməsin.
  const [ordersState, setOrdersState] = useState<{ token: string; orders: WaiterOrder[] } | null>(null);
  const [errorState, setErrorState] = useState<{ token: string; message: string } | null>(null);
  const [liveToken, setLiveToken] = useState<string | null>(null);
  // Toxunuş dərhal görünsün deyə server cavab verənə qədər saxlanılan qeydlər.
  const [pendingServed, setPendingServed] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<ReadyToast | null>(null);
  const [serviceChargeState, setServiceChargeState] = useState<{ token: string; percent: number } | null>(null);
  const token = session?.token ?? null;
  const userId = session?.userId ?? null;
  const tokenRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  // Özümüzün ötürdüyü masalar — onlar üçün ayrıca bildiriş göstərmirik.
  const ownTransfersRef = useRef<Set<string>>(new Set());

  // Hər ekran dəyişəndə sessiyanı yoxlayırıq: giriş ekranında bağlantı bağlanır, girişdən sonra yenidən açılır.
  useEffect(() => {
    let active = true;
    const pending = pathname === '/' ? Promise.resolve(null) : readSession();
    pending.then((current) => {
      if (!active) return;
      setSession((previous) => {
        if (!isSessionUsable(current) || !current.roles.includes('Waiter')) return null;
        // Token yeniləndikdə köhnə token yenisinə çevrilir — sessiya eyni qalır, siyahı yenidən yüklənmir.
        return previous && latestToken(previous.token) === current.accessToken
          ? previous
          : { token: current.accessToken, userId: current.userId };
      });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [pathname]);

  useEffect(() => { tokenRef.current = token; }, [token]);
  useEffect(() => { userIdRef.current = userId; }, [userId]);

  const refresh = useCallback(async () => {
    const requestToken = tokenRef.current;
    if (!requestToken) return;
    try {
      const result = await getMyOrders(requestToken);
      if (tokenRef.current !== requestToken) return;
      setOrdersState({ token: requestToken, orders: result });
      setErrorState(null);
    } catch (reason) {
      const status = reason instanceof Error && 'status' in reason ? Number((reason as Error & { status: number }).status) : 0;
      if (status === 401) {
        await clearSession();
        router.replace('/');
        return;
      }
      if (tokenRef.current !== requestToken) return;
      setErrorState({ token: requestToken, message: reason instanceof Error ? reason.message : 'Sifarişləri yükləmək mümkün olmadı.' });
    }
  }, []);

  useEffect(() => {
    if (token) void refresh();
  }, [token, refresh]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    getServiceChargePercent(token)
      .then((percent) => { if (active) setServiceChargeState({ token, percent }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [token]);

  const serviceChargePercent = token && serviceChargeState?.token === token ? serviceChargeState.percent : 0;

  const setServiceCharge = useCallback(async (orderId: string, applied: boolean) => {
    if (!token) return;
    await setOrderServiceCharge(token, orderId, applied);
    await refresh();
  }, [token, refresh]);

  const loadOtherWaiters = useCallback(async () => {
    if (!token) return [];
    const waiters = await getWaiters(token);
    return waiters.filter((waiter) => waiter.id !== userId);
  }, [token, userId]);

  const transferTable = useCallback(async (tableId: string, waiterId: string) => {
    if (!token) throw new Error('Sessiya bitib, yenidən daxil ol.');
    ownTransfersRef.current.add(tableId);
    try {
      const result = await transferTableRequest(token, tableId, waiterId);
      await refresh();
      return result;
    } finally {
      // Canlı bildiriş cavabdan bir az gec gələ bilər.
      setTimeout(() => ownTransfersRef.current.delete(tableId), 5000);
    }
  }, [token, refresh]);

  useEffect(() => {
    if (!token) return;
    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let toastKey = 0;
    const connection: HubConnection = new HubConnectionBuilder()
      .withUrl(API_BASE_URL + '/hubs/orders', { accessTokenFactory: () => latestToken(token) })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.None)
      .build();

    connection.on('OrderItemReady', (notification: OrderItemReadyNotification) => {
      Vibration.vibrate([0, 180, 90, 180]);
      setToast((current) => ({
        key: ++toastKey,
        tableNumber: notification.tableNumber,
        text: `${notification.quantity}× ${notification.menuItemName}`,
        station: stationOf(notification),
        // Bir neçə yemək ardıcıl hazır olanda köhnə bildirişi itirmirik, sayını göstəririk.
        extra: current ? current.extra + 1 : 0,
      }));
      void refresh();
    });
    connection.on('CustomerOrderPlaced', (notification: CustomerOrderPlacedNotification) => {
      void refresh();
      Vibration.vibrate([0, 180, 90, 180]);
      Alert.alert(
        `Masa ${notification.tableNumber}: müştəri sifariş verdi`,
        notification.addedToExisting
          ? `Müştəri QR ilə ${notification.itemCount} porsiya əlavə etdi. Sifariş artıq mətbəxdədir.`
          : `Masa sənə verildi. Müştəri QR ilə ${notification.itemCount} porsiya sifariş etdi, sifariş artıq mətbəxdədir.`,
      );
    });
    connection.on('ReservationDue', (notification: ReservationDueNotification) => {
      void refresh();
      Vibration.vibrate([0, 180, 90, 180]);
      const time = new Date(notification.startsAt).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' });
      Alert.alert(
        `Masa ${notification.tableNumber}: rezerv ${time}`,
        `${notification.customerName} gələcək. ${notification.itemCount} porsiya artıq mətbəxdədir, masa sənə verildi. Müştəri gələndə Masalar ekranında «Gəldi» düyməsinə toxun.`,
      );
    });
    connection.on('TableTransferred', (notification: TableTransferredNotification) => {
      void refresh();
      if (ownTransfersRef.current.has(notification.tableId)) return;
      if (notification.toWaiterId === userIdRef.current) {
        Vibration.vibrate([0, 180, 90, 180]);
        Alert.alert(`Masa ${notification.tableNumber} artıq səndədir`, `${notification.fromWaiterName} masanı sənə ötürdü. Hesab və yeməklər Sifarişlərim bölməsindədir.`);
      } else if (notification.fromWaiterId === userIdRef.current) {
        Alert.alert(`Masa ${notification.tableNumber} ötürüldü`, `Admin bu masanı ${notification.toWaiterName} adlı ofisianta verdi.`);
      }
    });
    connection.onreconnecting(() => setLiveToken(null));
    connection.onreconnected(() => { setLiveToken(token); void refresh(); });
    connection.onclose(() => setLiveToken(null));

    const start = async () => {
      try {
        await connection.start();
        if (disposed) return;
        setLiveToken(token);
        void refresh();
      } catch {
        if (!disposed) retryTimer = setTimeout(() => void start(), 5000);
      }
    };
    void start();

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      void connection.stop();
    };
  }, [token, refresh]);

  const live = token !== null && liveToken === token;

  // Canlı bağlantı qopanda siyahı köhnəlməsin deyə arabir özümüz yeniləyirik.
  useEffect(() => {
    if (!token || live) return;
    const timer = setInterval(() => void refresh(), POLL_WHEN_OFFLINE_MS);
    return () => clearInterval(timer);
  }, [token, live, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const orders = token && ordersState?.token === token ? ordersState.orders : NO_ORDERS;
  const error = token && errorState?.token === token ? errorState.message : '';
  const loading = !(token && ordersState?.token === token) && !error;

  const servedIds = useMemo<ReadonlySet<string>>(() => new Set(
    orders.flatMap((order) => order.items)
      .filter((item) => pendingServed[item.id] ?? Boolean(item.servedAt))
      .map((item) => item.id),
  ), [orders, pendingServed]);

  const toggleServed = useCallback((orderItemId: string) => {
    if (!token) return;
    const served = !servedIds.has(orderItemId);
    setPendingServed((current) => ({ ...current, [orderItemId]: served }));
    setItemServed(token, orderItemId, served)
      .catch((reason) => Alert.alert('Qeyd saxlanmadı', reason instanceof Error ? reason.message : 'Yenidən cəhd et.'))
      .then(() => refresh())
      .finally(() => setPendingServed((current) => {
        const next = { ...current };
        delete next[orderItemId];
        return next;
      }));
  }, [servedIds, token, refresh]);

  const pickupCount = useMemo(() => orders.reduce((sum, order) => sum + order.items.filter((item) =>
    item.kitchenStatus === KitchenStatus.Ready && !servedIds.has(item.id)).length, 0), [orders, servedIds]);

  const value = useMemo<OrdersLiveValue>(() => ({
    orders, loading, error, live, servedIds, pickupCount, refresh, toggleServed, serviceChargePercent, setServiceCharge, loadOtherWaiters, transferTable,
  }), [orders, loading, error, live, servedIds, pickupCount, refresh, toggleServed, serviceChargePercent, setServiceCharge, loadOtherWaiters, transferTable]);

  return (
    <OrdersLiveContext.Provider value={value}>
      {children}
      {toast && token ? <ReadyToastBanner toast={toast} onOpen={() => { setToast(null); if (pathname !== '/orders') router.push('/orders' as Href); }} onClose={() => setToast(null)} /> : null}
    </OrdersLiveContext.Provider>
  );
}

export function useOrdersLive() {
  const value = useContext(OrdersLiveContext);
  if (!value) throw new Error('useOrdersLive OrdersLiveProvider daxilində istifadə olunmalıdır.');
  return value;
}

function ReadyToastBanner({ toast, onOpen, onClose }: { toast: ReadyToast; onOpen: () => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const pickupPlace = ablative(toast.station.name);
  return (
    <Animated.View
      key={toast.key}
      entering={SlideInUp.springify().damping(16)}
      exiting={SlideOutUp.duration(220)}
      style={[styles.toastWrap, { top: insets.top + 8 }]}
      pointerEvents="box-none"
    >
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Masa ${toast.tableNumber}: ${toast.text} hazırdır, ${pickupPlace} götür. Sifarişlərə bax.`} style={({ pressed }) => [styles.toast, pressed && styles.toastPressed]}>
        <View style={styles.toastBell}><Text style={styles.toastBellText}>✓</Text></View>
        <View style={styles.toastBody}>
          <Text style={styles.toastEyebrow} numberOfLines={1}>{toast.station.icon} {upperAz(pickupPlace)} GÖTÜR · MASA {toast.tableNumber}</Text>
          <Text style={styles.toastTitle} numberOfLines={1}>{toast.text} hazırdır</Text>
          {toast.extra > 0 ? <Text style={styles.toastExtra}>+{toast.extra} yemək də hazırdır</Text> : null}
        </View>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Bildirişi bağla"><Text style={styles.toastClose}>×</Text></Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toastWrap: { position: 'absolute', left: 12, right: 12, zIndex: 100, alignItems: 'center' },
  toast: {
    width: '100%', maxWidth: 520, minHeight: 81, flexDirection: 'row', alignItems: 'center', gap: 13,
    paddingHorizontal: 16, paddingVertical: 13, borderLeftWidth: 4, borderLeftColor: '#db6c49', backgroundColor: '#1d2a24',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 18, shadowOffset: { width: 0, height: 9 }, elevation: 10,
  },
  toastPressed: { opacity: 0.9 },
  toastBell: { width: 45, height: 45, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#d9e2bf' },
  toastBellText: { color: '#1d2a24', fontSize: 20, fontWeight: '700' },
  toastBody: { flex: 1 },
  toastEyebrow: { color: '#e9a58e', fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  toastTitle: { marginTop: 4, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 18 },
  toastExtra: { marginTop: 3, color: '#b4bdb0', fontSize: 12 },
  toastClose: { color: '#b4bdb0', fontSize: 24, paddingHorizontal: 4 },
});
