import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useOrdersLive } from '@/features/orders/OrdersLiveProvider';
import { ablative, isAddedLater, KitchenStatus, stationOf, upperAz, type OrderLine, type Station, type WaiterOption, type WaiterOrder } from '@/features/orders/ordersApi';

const colors = {
  forest: '#1d2a24',
  forestLight: '#293a30',
  paper: '#f5f5f1',
  white: '#fbfbf8',
  lime: '#d9e2bf',
  coral: '#db6c49',
  coralSoft: '#f8ebe6',
  muted: '#858b80',
  line: '#e3e5dc',
};

type LineState = 'preparing' | 'pickup' | 'served';

const lineStateOf = (item: OrderLine, servedIds: ReadonlySet<string>): LineState =>
  item.kitchenStatus !== KitchenStatus.Ready ? 'preparing' : servedIds.has(item.id) ? 'served' : 'pickup';

// Götürülməli yeməklər yuxarıda, sonra mətbəxdə olanlar, ən sonda verilənlər.
const lineOrder: Record<LineState, number> = { pickup: 0, preparing: 1, served: 2 };

function elapsedLabel(createdAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60000));
  if (minutes < 1) return 'indicə';
  if (minutes < 60) return `${minutes} dəq əvvəl`;
  const hours = Math.floor(minutes / 60);
  return `${hours} saat ${minutes % 60} dəq əvvəl`;
}

const money = (value: number) => `${value.toFixed(2)} ₼`;

// Götürülməli yeməklərin stansiyaları, təkrarsız və ilk görünmə sırası ilə.
function pickupStations(lines: OrderLine[], servedIds: ReadonlySet<string>) {
  const stations = new Map<string, Station>();
  for (const item of lines) {
    if (lineStateOf(item, servedIds) !== 'pickup') continue;
    const station = stationOf(item);
    if (!stations.has(station.name)) stations.set(station.name, station);
  }
  return [...stations.values()];
}

const stationLabel = (stations: Station[]) => stations.map((station) => `${station.icon} ${station.name}`).join(', ');

export default function OrdersScreen() {
  const { orders, loading, error, live, servedIds, pickupCount, refresh, toggleServed, serviceChargePercent, setServiceCharge } = useOrdersLive();
  const [transferOrder, setTransferOrder] = useState<WaiterOrder | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const sortedOrders = useMemo(() => {
    const hasPickup = (order: WaiterOrder) => order.items.some((item) => lineStateOf(item, servedIds) === 'pickup');
    return [...orders].sort((a, b) =>
      Number(hasPickup(b)) - Number(hasPickup(a))
      || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [orders, servedIds]);

  const heroStations = useMemo(() => pickupStations(orders.flatMap((order) => order.items), servedIds), [orders, servedIds]);
  const preparingCount = orders.reduce((sum, order) => sum + order.items.filter((item) => item.kitchenStatus !== KitchenStatus.Ready).length, 0);
  const openTotal = orders.reduce((sum, order) => sum + order.totalAmount, 0);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/tables'))} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Geri"><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.brandBlock}><Text style={styles.brand}>mesa<Text style={styles.brandDot}>.</Text></Text><Text style={styles.brandCaption}>SİFARİŞLƏRİM</Text></View>
        <LiveBadge live={live} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor="#64764f" />}
      >
        <View style={styles.hero}>
          <View style={styles.heroGlow} />
          <Text style={styles.heroEyebrow}>AÇIQ SİFARİŞLƏR · {String(orders.length).padStart(2, '0')} MASA</Text>
          <Text style={styles.heroTitle}>{pickupCount > 0 ? `${pickupCount} yemək səni\ngözləyir.` : orders.length > 0 ? 'Sifarişlər\nhazırlanır.' : 'Zal\nsakitdir.'}</Text>
          <Text style={styles.heroSubtitle}>
            {pickupCount > 0
              ? heroStations.length === 1
                ? `Narıncı düyməli yeməkləri ${heroStations[0].icon} ${ablative(heroStations[0].name)} götür və masaya apar.`
                : `Narıncı düyməli yeməkləri yanında yazılan yerdən (${stationLabel(heroStations)}) götür və masaya apar.`
              : orders.length > 0 ? 'Yemək hazır olan kimi telefon titrəyəcək və burada görünəcək.' : 'Açıq sifarişin yoxdur. Masa seç və sifariş ver.'}
          </Text>
          <View style={styles.statRow}>
            <StatTile value={pickupCount} label="GÖTÜR" hint="hazırdır" tone="coral" />
            <StatTile value={preparingCount} label="BİŞİRİLİR" hint="hazırlanır" tone="dark" />
            <StatTile value={money(openTotal)} label="HESAB" hint="açıq cəmi" tone="dark" />
          </View>
        </View>

        <FlowLegend />

        {loading ? (
          <View style={styles.stateBox}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Sifarişlər yüklənir…</Text></View>
        ) : error && orders.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateMark}>!</Text>
            <Text style={styles.stateTitle}>Sifarişlər görünmədi</Text>
            <Text style={styles.stateText}>{error}</Text>
            <Pressable style={styles.primaryButton} onPress={() => void refresh()} accessibilityRole="button"><Text style={styles.primaryButtonText}>Yenidən yoxla</Text></Pressable>
          </View>
        ) : orders.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateEmoji}>🍽️</Text>
            <Text style={styles.stateTitle}>Hələ açıq sifariş yoxdur</Text>
            <Text style={styles.stateText}>Masa seçib sifariş verəndə o, burada görünəcək.</Text>
            <Pressable style={styles.primaryButton} onPress={() => router.replace('/tables')} accessibilityRole="button"><Text style={styles.primaryButtonText}>Masa seç  →</Text></Pressable>
          </View>
        ) : (
          <View style={styles.list}>
            {error ? <View style={styles.inlineError}><Text style={styles.inlineErrorText}>Son yeniləmə alınmadı. Siyahı köhnə ola bilər — aşağı çəkib yenilə.</Text></View> : null}
            {sortedOrders.map((order, index) => (
              <OrderCard key={order.id} order={order} index={index} now={now} servedIds={servedIds} onToggleServed={toggleServed} restaurantServicePercent={serviceChargePercent} onSetServiceCharge={setServiceCharge} onTransfer={() => setTransferOrder(order)} />
            ))}
          </View>
        )}
      </ScrollView>

      <Pressable onPress={() => router.replace('/tables')} accessibilityRole="button" style={({ pressed }) => [styles.newOrderBar, pressed && styles.pressed]}>
        <View><Text style={styles.newOrderLabel}>YENİ SİFARİŞ</Text><Text style={styles.newOrderTitle}>Masa seç</Text></View>
        <View style={styles.newOrderPlus}><Text style={styles.newOrderPlusText}>+</Text></View>
      </Pressable>

      {transferOrder ? <TransferSheet key={transferOrder.id} order={transferOrder} onClose={() => setTransferOrder(null)} /> : null}
    </SafeAreaView>
  );
}

function LiveBadge({ live }: { live: boolean }) {
  return (
    <View style={[styles.liveBadge, !live && styles.liveBadgeOff]} accessibilityLabel={live ? 'Canlı bağlantı aktivdir' : 'Canlı bağlantı yoxdur, siyahı arabir yenilənir'}>
      {live ? <PulseDot color="#829a5a" /> : <View style={[styles.dot, { backgroundColor: '#b5b9ae' }]} />}
      <Text style={[styles.liveText, !live && styles.liveTextOff]}>{live ? 'CANLI' : 'QOŞULUR'}</Text>
    </View>
  );
}

function PulseDot({ color, size = 7 }: { color: string; size?: number }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(withSequence(withTiming(1.9, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
  }, [scale]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: 2 - scale.value }));
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: color }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

function StatTile({ value, label, hint, tone }: { value: number | string; label: string; hint: string; tone: 'coral' | 'dark' }) {
  const highlighted = tone === 'coral' && value !== 0;
  return (
    <View style={[styles.statTile, highlighted && styles.statTileHot]}>
      <Text style={[styles.statLabel, highlighted && styles.statLabelHot]}>{label}</Text>
      <Text style={[styles.statValue, highlighted && styles.statValueHot]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[styles.statHint, highlighted && styles.statHintHot]}>{hint}</Text>
    </View>
  );
}

// Ofisiant ilk baxışda yeməyin üç mərhələsini görsün — ayrıca izaha ehtiyac qalmasın.
function FlowLegend() {
  return (
    <View style={styles.legend}>
      <LegendStep icon={<PulseDot color={colors.muted} size={6} />} title="Bişirilir" text="Hazırlanır, gözlə" />
      <Text style={styles.legendArrow}>→</Text>
      <LegendStep icon={<View style={styles.legendHot}><Text style={styles.legendHotText}>!</Text></View>} title="Hazırdır" text="Yazılan yerdən götür" hot />
      <Text style={styles.legendArrow}>→</Text>
      <LegendStep icon={<Text style={styles.legendCheck}>✓</Text>} title="Verildi" text="Düyməyə toxundun" />
    </View>
  );
}

function LegendStep({ icon, title, text, hot }: { icon: ReactNode; title: string; text: string; hot?: boolean }) {
  return (
    <View style={styles.legendStep}>
      <View style={styles.legendIcon}>{icon}</View>
      <Text style={[styles.legendTitle, hot && { color: colors.coral }]}>{title}</Text>
      <Text style={styles.legendText}>{text}</Text>
    </View>
  );
}

function OrderCard({ order, index, now, servedIds, onToggleServed, restaurantServicePercent, onSetServiceCharge, onTransfer }: {
  order: WaiterOrder;
  index: number;
  now: number;
  servedIds: ReadonlySet<string>;
  onToggleServed: (id: string) => void;
  restaurantServicePercent: number;
  onSetServiceCharge: (orderId: string, applied: boolean) => Promise<void>;
  onTransfer: () => void;
}) {
  const lines = [...order.items].sort((a, b) => lineOrder[lineStateOf(a, servedIds)] - lineOrder[lineStateOf(b, servedIds)]);
  const pickup = lines.filter((item) => lineStateOf(item, servedIds) === 'pickup').length;
  const ready = lines.filter((item) => item.kitchenStatus === KitchenStatus.Ready).length;
  const served = lines.filter((item) => lineStateOf(item, servedIds) === 'served').length;
  const allServed = lines.length > 0 && served === lines.length;
  const stations = pickupStations(lines, servedIds);

  return (
    <Animated.View entering={FadeInDown.duration(380).delay(Math.min(index, 6) * 70)} layout={LinearTransition.springify().damping(18)} style={[styles.card, pickup > 0 && styles.cardHot]}>
      <View style={styles.cardHeader}>
        <View style={[styles.tableBlock, pickup > 0 && styles.tableBlockHot]}>
          <Text style={[styles.tableBlockLabel, pickup > 0 && styles.tableBlockLabelHot]}>MASA</Text>
          <Text style={styles.tableBlockNumber}>{order.tableNumber}</Text>
        </View>
        <View style={styles.cardHeaderBody}>
          <View style={styles.cardHeaderTop}>
            <Text style={styles.cardStatus}>
              {pickup > 0 ? `${pickup} yemək hazırdır` : allServed ? 'Hamısı verildi' : 'Hazırlanır'}
            </Text>
            <Text style={styles.cardTotal}>{money(order.totalAmount)}</Text>
          </View>
          {stations.length > 0 ? <Text style={styles.cardPickupFrom} numberOfLines={2}>GÖTÜR · {stationLabel(stations)}</Text> : null}
          <Text style={styles.cardMeta}>#{order.id.slice(0, 6).toUpperCase()} · {elapsedLabel(order.createdAt, now)}</Text>
          <ProgressSegments lines={lines} servedIds={servedIds} />
          <Text style={styles.progressText}>{ready} / {lines.length} hazır{served > 0 ? ` · ${served} verildi` : ''}</Text>
        </View>
      </View>

      <View style={styles.lines}>
        {lines.map((item) => <LineRow key={item.id} item={item} addedAt={isAddedLater(order, item) ? item.sentToKitchenAt : null} state={lineStateOf(item, servedIds)} onToggleServed={onToggleServed} />)}
      </View>

      <BillSummary order={order} restaurantServicePercent={restaurantServicePercent} onSetServiceCharge={onSetServiceCharge} />

      {allServed ? <View style={styles.cardFooter}><Text style={styles.cardFooterText}>✓ Bütün yeməklər masadadır. Hesabı kassa bağlayacaq.</Text></View> : null}

      <View style={styles.cardActions}>
        <Pressable
          onPress={() => router.push((`/menu?tableId=${encodeURIComponent(order.tableId)}&tableNumber=${order.tableNumber}`) as Href)}
          accessibilityRole="button"
          accessibilityLabel={`Masa ${order.tableNumber} hesabına yemək əlavə et`}
          style={({ pressed }) => [styles.addMoreButton, pressed && styles.pressed]}
        >
          <Text style={styles.addMorePlus}>+</Text>
          <Text style={styles.addMoreText}>Yemək əlavə et</Text>
        </Pressable>
        <Pressable
          onPress={onTransfer}
          accessibilityRole="button"
          accessibilityLabel={`Masa ${order.tableNumber} başqa ofisianta ötürülsün`}
          style={({ pressed }) => [styles.addMoreButton, styles.transferButton, pressed && styles.pressed]}
        >
          <Text style={styles.transferIcon}>⇄</Text>
          <Text style={styles.addMoreText}>Masanı ötür</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

// Növbə bitəndə ofisiant masanı (hesab və yeməklərlə birlikdə) başqa ofisianta verir.
function TransferSheet({ order, onClose }: { order: WaiterOrder; onClose: () => void }) {
  const { loadOtherWaiters, transferTable } = useOrdersLive();
  const [waiters, setWaiters] = useState<WaiterOption[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = waiters?.find((waiter) => waiter.id === chosenId) ?? null;

  useEffect(() => {
    let active = true;
    loadOtherWaiters()
      .then((result) => { if (active) setWaiters(result); })
      .catch((reason) => { if (active) setLoadError(reason instanceof Error ? reason.message : 'Ofisiantlar yüklənmədi.'); });
    return () => { active = false; };
  }, [loadOtherWaiters]);

  const submit = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      await transferTable(order.tableId, chosen.id);
      onClose();
      Alert.alert(`Masa ${order.tableNumber} ötürüldü`, `Hesab artıq ${chosen.fullName} adlı ofisiantdadır. O, telefonunda bildiriş aldı.`);
    } catch (reason) {
      setBusy(false);
      Alert.alert('Masa ötürülmədi', reason instanceof Error ? reason.message : 'Yenidən cəhd et.');
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => { if (!busy) onClose(); }}>
      <Pressable style={styles.sheetBackdrop} onPress={() => { if (!busy) onClose(); }} accessibilityLabel="Bağla" />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <Text style={styles.sheetEyebrow}>MASA {order.tableNumber} · {money(order.totalAmount)}</Text>
        <Text style={styles.sheetTitle}>Masanı kimə ötürürsən?</Text>
        <Text style={styles.sheetText}>Hesab və bütün yeməklər yeni ofisianta keçir. Masa sənin siyahından çıxacaq.</Text>

        {loadError ? (
          <Text style={styles.sheetError}>{loadError}</Text>
        ) : !waiters ? (
          <ActivityIndicator style={styles.sheetLoading} color="#64764f" />
        ) : waiters.length === 0 ? (
          <Text style={styles.sheetText}>Hazırda başqa aktiv ofisiant yoxdur. Admindən soruş.</Text>
        ) : (
          <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListContent}>
            {waiters.map((waiter) => {
              const active = waiter.id === chosenId;
              return (
                <Pressable
                  key={waiter.id}
                  onPress={() => setChosenId(waiter.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  style={({ pressed }) => [styles.waiterRow, active && styles.waiterRowActive, pressed && styles.pressed]}
                >
                  <View style={[styles.waiterAvatar, active && styles.waiterAvatarActive]}><Text style={styles.waiterAvatarText}>{waiter.fullName.slice(0, 1).toLocaleUpperCase('az')}</Text></View>
                  <Text style={[styles.waiterName, active && styles.waiterNameActive]} numberOfLines={1}>{waiter.fullName}</Text>
                  {active ? <Text style={styles.waiterCheck}>✓</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.sheetActions}>
          <Pressable onPress={onClose} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.sheetSecondary, pressed && styles.pressed]}><Text style={styles.sheetSecondaryText}>Geri</Text></Pressable>
          <Pressable onPress={() => void submit()} disabled={!chosen || busy} accessibilityRole="button" style={({ pressed }) => [styles.sheetPrimary, (!chosen || busy) && styles.sheetPrimaryDisabled, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator color="#f7f5ed" /> : <Text style={styles.sheetPrimaryText}>{chosen ? `Ötür → ${chosen.fullName.split(/\s+/)[0]}` : 'Ofisiant seç'}</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

// Hesabın bölgüsü: ara cəm, endirim (yalnız admin verir), servis haqqı və cəmi. Rəqəmləri server hesablayır.
function BillSummary({ order, restaurantServicePercent, onSetServiceCharge }: {
  order: WaiterOrder;
  restaurantServicePercent: number;
  onSetServiceCharge: (orderId: string, applied: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const percent = order.serviceChargeApplied ? order.serviceChargePercent : restaurantServicePercent;
  const canToggle = restaurantServicePercent > 0 || order.serviceChargeApplied;

  const toggle = async () => {
    setBusy(true);
    try {
      await onSetServiceCharge(order.id, !order.serviceChargeApplied);
    } catch (reason) {
      Alert.alert('Servis haqqı dəyişmədi', reason instanceof Error ? reason.message : 'Yenidən cəhd et.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.bill}>
      <View style={styles.billRow}><Text style={styles.billLabel}>Ara cəm</Text><Text style={styles.billValue}>{money(order.subtotal)}</Text></View>
      {order.discountAmount > 0 ? (
        <View style={styles.billRow}>
          <Text style={styles.billLabel}>Endirim{order.discountType === 1 ? ` (${order.discountValue}%)` : ''}</Text>
          <Text style={[styles.billValue, styles.billDiscount]}>−{money(order.discountAmount)}</Text>
        </View>
      ) : null}
      {canToggle ? (
        <Pressable
          onPress={() => void toggle()}
          disabled={busy}
          accessibilityRole="switch"
          accessibilityState={{ checked: order.serviceChargeApplied, busy }}
          accessibilityLabel={`Masa ${order.tableNumber}: servis haqqı ${percent}%`}
          style={({ pressed }) => [styles.billRow, styles.billServiceRow, (pressed || busy) && styles.pressed]}
        >
          <View style={styles.billServiceLeft}>
            <View style={[styles.billTrack, order.serviceChargeApplied && styles.billTrackOn]}><View style={[styles.billKnob, order.serviceChargeApplied && styles.billKnobOn]} /></View>
            <Text style={styles.billLabel}>Servis haqqı {percent}%</Text>
          </View>
          <Text style={styles.billValue}>{order.serviceChargeApplied ? `+${money(order.serviceChargeAmount)}` : 'əlavə et'}</Text>
        </Pressable>
      ) : null}
      {(order.prepaidAmount ?? 0) > 0 ? (
        <View style={styles.billRow}>
          <Text style={styles.billLabel}>◷ Rezervdə ödənilib</Text>
          <Text style={[styles.billValue, styles.billDiscount]}>−{money(Math.min(order.prepaidAmount ?? 0, order.totalAmount))}</Text>
        </View>
      ) : null}
      <View style={[styles.billRow, styles.billTotalRow]}><Text style={styles.billTotalLabel}>{(order.prepaidAmount ?? 0) > 0 ? 'ÖDƏNİLƏCƏK' : 'CƏMİ'}</Text><Text style={styles.billTotalValue}>{money(Math.max(0, order.totalAmount - (order.prepaidAmount ?? 0)))}</Text></View>
    </View>
  );
}

function ProgressSegments({ lines, servedIds }: { lines: OrderLine[]; servedIds: ReadonlySet<string> }) {
  return (
    <View style={styles.segments}>
      {lines.map((item) => {
        const state = lineStateOf(item, servedIds);
        return <View key={item.id} style={[styles.segment, state === 'pickup' && styles.segmentHot, state === 'served' && styles.segmentDone]} />;
      })}
    </View>
  );
}

function LineRow({ item, addedAt, state, onToggleServed }: { item: OrderLine; addedAt: string | null; state: LineState; onToggleServed: (id: string) => void }) {
  const station = stationOf(item);
  return (
    <Animated.View layout={LinearTransition.springify().damping(18)} style={[styles.line, state === 'pickup' && styles.lineHot, state === 'served' && styles.lineDone]}>
      <View style={[styles.qty, state === 'pickup' && styles.qtyHot, state === 'served' && styles.qtyDone]}>
        <Text style={[styles.qtyText, state === 'pickup' && styles.qtyTextHot]}>{item.quantity}×</Text>
      </View>
      <View style={styles.lineBody}>
        <Text style={[styles.lineName, state === 'served' && styles.lineNameDone]} numberOfLines={2}>{item.menuItemName}</Text>
        {item.notes ? <Text style={styles.lineNotes} numberOfLines={2}>“{item.notes}”</Text> : null}
        <View style={styles.tagRow}>
          {/* Hazır yeməkdə ofisiant hara getməli olduğunu dərhal görsün. */}
          <Text style={[styles.stationTag, state === 'pickup' && styles.stationTagHot, state === 'served' && styles.stationTagDone]}>
            {station.icon} {upperAz(state === 'pickup' ? `${ablative(station.name)} götür` : station.name)}
          </Text>
          {(item.redeemedPoints ?? 0) > 0 ? <Text style={styles.giftTag}>★ HƏDİYYƏ</Text> : null}
          {item.orderedByCustomer ? <Text style={styles.customerTag}>📱 MÜŞTƏRİ SİFARİŞİ</Text> : null}
          {addedAt ? <Text style={styles.addedTag}>+ SONRADAN ƏLAVƏ · {new Date(addedAt).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })}</Text> : null}
        </View>
      </View>
      {state === 'preparing' ? (
        <View style={styles.chip} accessibilityLabel={`${station.name}: hazırlanır`}>
          <PulseDot color="#9aa190" size={6} />
          <Text style={styles.chipText}>BİŞİRİLİR</Text>
        </View>
      ) : state === 'pickup' ? (
        <Pressable
          onPress={() => onToggleServed(item.id)}
          accessibilityRole="button"
          accessibilityLabel={`${item.menuItemName} ${ablative(station.name)} götürülür. Masaya verildi kimi qeyd et`}
          style={({ pressed }) => [styles.serveButton, pressed && styles.pressed]}
        >
          <Text style={styles.serveButtonText}>Masaya verdim</Text>
          <Text style={styles.serveButtonIcon}>✓</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => onToggleServed(item.id)} accessibilityRole="button" accessibilityLabel={`${item.menuItemName} verildi qeydini geri al`} hitSlop={8} style={styles.servedChip}>
          <Text style={styles.servedChipText}>✓ VERİLDİ</Text>
          <Text style={styles.undoText}>geri al</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  pressed: { opacity: 0.85 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  header: { minHeight: 69, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.white },
  backButton: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  backArrow: { marginTop: -4, color: colors.forest, fontFamily: 'Georgia', fontSize: 30 },
  brandBlock: { flex: 1, marginLeft: 13 },
  brand: { color: colors.forest, fontFamily: 'Georgia', fontWeight: '700', fontSize: 22, letterSpacing: -1.5 },
  brandDot: { color: colors.coral },
  brandCaption: { marginTop: 1, color: '#899184', fontSize: 10, fontWeight: '700', letterSpacing: 1.25 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11, paddingVertical: 9, backgroundColor: '#edf0e5' },
  liveBadgeOff: { backgroundColor: '#efefea' },
  liveText: { color: '#5f7149', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  liveTextOff: { color: '#8f948a' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingBottom: 31 },
  hero: { overflow: 'hidden', paddingHorizontal: 25, paddingTop: 27, paddingBottom: 22, backgroundColor: colors.forest },
  heroGlow: { position: 'absolute', width: 291, height: 291, borderRadius: 157, top: -140, right: -90, borderWidth: 1, borderColor: '#405044', backgroundColor: '#25342b' },
  heroEyebrow: { color: '#d8dfc6', fontSize: 11, fontWeight: '700', letterSpacing: 1.6 },
  heroTitle: { marginTop: 13, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 34, lineHeight: 39, letterSpacing: -1 },
  heroSubtitle: { marginTop: 10, color: '#b4bdb0', fontSize: 14, lineHeight: 18, maxWidth: 360 },
  statRow: { flexDirection: 'row', gap: 9, marginTop: 22 },
  statTile: { flex: 1, minHeight: 92, justifyContent: 'space-between', padding: 12, borderWidth: 1, borderColor: '#445246', backgroundColor: '#29372f' },
  statTileHot: { borderColor: colors.coral, backgroundColor: colors.coral },
  statLabel: { color: '#9da999', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  statLabelHot: { color: '#fde9e1' },
  statValue: { marginTop: 4, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 24 },
  statValueHot: { color: '#fff' },
  statHint: { color: '#8f9b8b', fontSize: 11 },
  statHintHot: { color: '#fde9e1' },
  legend: { flexDirection: 'row', alignItems: 'flex-start', marginHorizontal: 18, marginTop: 16, paddingHorizontal: 11, paddingVertical: 13, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  legendStep: { flex: 1, alignItems: 'center' },
  legendIcon: { height: 25, alignItems: 'center', justifyContent: 'center' },
  legendHot: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.coral },
  legendHotText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  legendCheck: { color: '#71805f', fontSize: 16, fontWeight: '700' },
  legendTitle: { marginTop: 4, color: colors.forest, fontSize: 13, fontWeight: '700' },
  legendText: { marginTop: 2, color: colors.muted, fontSize: 11, textAlign: 'center' },
  legendArrow: { marginTop: 3, color: '#b9bdb2', fontSize: 16 },
  list: { paddingHorizontal: 18, paddingTop: 16, gap: 13 },
  inlineError: { padding: 11, backgroundColor: colors.coralSoft },
  inlineErrorText: { color: '#8d4636', fontSize: 13, lineHeight: 16 },
  card: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  cardHot: { borderColor: colors.coral, shadowColor: colors.coral, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 4 },
  cardHeader: { flexDirection: 'row', gap: 13, padding: 13 },
  tableBlock: { width: 72, minHeight: 83, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest },
  tableBlockHot: { backgroundColor: colors.coral },
  tableBlockLabel: { color: '#aebba6', fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  tableBlockLabelHot: { color: '#fde9e1' },
  tableBlockNumber: { marginTop: 2, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 30 },
  cardHeaderBody: { flex: 1, justifyContent: 'center' },
  cardHeaderTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 9 },
  cardStatus: { flex: 1, color: colors.forest, fontFamily: 'Georgia', fontSize: 19 },
  cardTotal: { color: '#65744f', fontSize: 15, fontWeight: '700' },
  cardMeta: { marginTop: 3, color: '#9a9f95', fontSize: 12, letterSpacing: 0.3 },
  segments: { flexDirection: 'row', gap: 3, marginTop: 11 },
  segment: { flex: 1, height: 7, backgroundColor: '#e7e9e1' },
  segmentHot: { backgroundColor: colors.coral },
  segmentDone: { backgroundColor: '#8ea36b' },
  progressText: { marginTop: 6, color: '#7d8577', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  lines: { borderTopWidth: 1, borderTopColor: '#ecece6' },
  line: { minHeight: 65, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 13, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0ea' },
  lineHot: { backgroundColor: '#fdf3ef' },
  lineDone: { backgroundColor: '#f7f8f3' },
  qty: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: '#edf0e5' },
  qtyHot: { backgroundColor: colors.coral },
  qtyDone: { backgroundColor: '#e8ebe1' },
  qtyText: { color: '#4d5c44', fontSize: 15, fontWeight: '700' },
  qtyTextHot: { color: '#fff' },
  lineBody: { flex: 1 },
  lineName: { color: colors.forest, fontSize: 16, fontWeight: '600' },
  lineNameDone: { color: '#9ba094', textDecorationLine: 'line-through' },
  lineNotes: { marginTop: 3, color: '#a0715f', fontSize: 13, fontStyle: 'italic' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11, paddingVertical: 9, backgroundColor: '#f1f2ec' },
  chipText: { color: '#7d8577', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  serveButton: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, backgroundColor: colors.coral },
  serveButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  serveButtonIcon: { color: '#fff', fontSize: 16, fontWeight: '700' },
  servedChip: { alignItems: 'flex-end' },
  servedChipText: { color: '#71805f', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  undoText: { marginTop: 3, color: '#a5aa9f', fontSize: 11, textDecorationLine: 'underline' },
  bill: { paddingHorizontal: 13, paddingTop: 11, paddingBottom: 13, borderTopWidth: 1, borderTopColor: '#ecece6', backgroundColor: '#fbfbf6' },
  billRow: { minHeight: 29, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  billLabel: { color: '#6f776b', fontSize: 14 },
  billValue: { color: colors.forest, fontSize: 14, fontWeight: '600' },
  billDiscount: { color: '#a24d38' },
  billServiceRow: { minHeight: 43 },
  billServiceLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  billTrack: { width: 34, height: 19, justifyContent: 'center', paddingHorizontal: 2, borderRadius: 10, backgroundColor: '#d9dbd2' },
  billTrackOn: { backgroundColor: '#4f6a36' },
  billKnob: { width: 15, height: 15, borderRadius: 8, backgroundColor: '#fff' },
  billKnobOn: { alignSelf: 'flex-end' },
  billTotalRow: { marginTop: 7, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#dfe2d6' },
  billTotalLabel: { color: '#697364', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  billTotalValue: { color: colors.forest, fontFamily: 'Georgia', fontSize: 19 },
  cardPickupFrom: { marginTop: 3, color: '#b8573a', fontSize: 12, fontWeight: '700', letterSpacing: 0.4 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 4 },
  stationTag: { paddingHorizontal: 6, paddingVertical: 2, backgroundColor: '#f1f2ec', color: '#7d8577', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  stationTagHot: { paddingVertical: 3, backgroundColor: colors.coral, color: '#fff', fontSize: 11 },
  stationTagDone: { color: '#a5aa9f' },
  giftTag: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, backgroundColor: '#fcf4e6', color: '#7a5a24', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  customerTag: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, backgroundColor: '#f8ebe6', color: '#9a4329', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  addedTag: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, backgroundColor: '#edf0e5', color: '#5f7149', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  cardActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#ecece6' },
  addMoreButton: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  transferButton: { borderLeftWidth: 1, borderLeftColor: '#ecece6' },
  transferIcon: { color: '#64764f', fontSize: 17, fontWeight: '700' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(16, 26, 23, 0.55)' },
  sheet: { paddingHorizontal: 22, paddingTop: 11, paddingBottom: 18, backgroundColor: colors.white },
  sheetHandle: { alignSelf: 'center', width: 45, height: 4, marginBottom: 18, borderRadius: 2, backgroundColor: '#d9dbd2' },
  sheetEyebrow: { color: '#849077', fontSize: 11, fontWeight: '700', letterSpacing: 1.4 },
  sheetTitle: { marginTop: 9, color: colors.forest, fontFamily: 'Georgia', fontSize: 24 },
  sheetText: { marginTop: 7, color: colors.muted, fontSize: 14, lineHeight: 18 },
  sheetError: { marginTop: 16, padding: 11, backgroundColor: colors.coralSoft, color: '#8d4636', fontSize: 14 },
  sheetLoading: { marginVertical: 31 },
  sheetList: { maxHeight: 300, marginTop: 16 },
  sheetListContent: { gap: 7 },
  waiterRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  waiterRowActive: { borderColor: colors.forest, backgroundColor: colors.forest },
  waiterAvatar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#edf0e5' },
  waiterAvatarActive: { backgroundColor: colors.lime },
  waiterAvatarText: { color: colors.forest, fontFamily: 'Georgia', fontSize: 16 },
  waiterName: { flex: 1, color: colors.forest, fontSize: 16, fontWeight: '600' },
  waiterNameActive: { color: '#f7f5ed' },
  waiterCheck: { color: colors.lime, fontSize: 17, fontWeight: '700' },
  sheetActions: { flexDirection: 'row', gap: 11, marginTop: 20 },
  sheetSecondary: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#d7dbcc' },
  sheetSecondaryText: { color: colors.forest, fontSize: 15, fontWeight: '700' },
  sheetPrimary: { flex: 1.5, minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest },
  sheetPrimaryDisabled: { backgroundColor: '#9aa193' },
  sheetPrimaryText: { color: '#f7f5ed', fontSize: 15, fontWeight: '700' },
  addMorePlus: { color: colors.coral, fontSize: 19, fontWeight: '700' },
  addMoreText: { color: colors.forest, fontSize: 14, fontWeight: '700' },
  cardFooter: { paddingHorizontal: 13, paddingVertical: 11, backgroundColor: '#eef1e6' },
  cardFooterText: { color: '#5f7149', fontSize: 13, fontWeight: '600' },
  stateBox: { alignItems: 'center', marginHorizontal: 18, marginTop: 16, paddingHorizontal: 29, paddingVertical: 49, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  stateEmoji: { fontSize: 36 },
  stateMark: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden', textAlign: 'center', lineHeight: 34, color: '#fff', backgroundColor: '#b95b43', fontSize: 19, fontWeight: '700' },
  stateTitle: { marginTop: 13, color: colors.forest, fontFamily: 'Georgia', fontSize: 20, textAlign: 'center' },
  stateText: { marginTop: 9, color: colors.muted, fontSize: 14, lineHeight: 18, textAlign: 'center' },
  primaryButton: { marginTop: 20, paddingHorizontal: 22, paddingVertical: 15, backgroundColor: colors.forest },
  primaryButtonText: { color: '#f7f5ed', fontSize: 14, fontWeight: '700' },
  newOrderBar: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 25, backgroundColor: colors.forestLight },
  newOrderLabel: { color: '#aebba6', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  newOrderTitle: { marginTop: 3, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 18 },
  newOrderPlus: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  newOrderPlusText: { color: colors.forest, fontSize: 22, lineHeight: 26 },
});
