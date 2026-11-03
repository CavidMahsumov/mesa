import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '@/lib/api';
import { clearSession, readSession, type MobileSession } from '@/features/auth/authStorage';
import { useOrdersLive } from '@/features/orders/OrdersLiveProvider';

type RestaurantTable = {
  id: string;
  number: number;
  capacity: number;
  isActive: boolean;
  // Masada açıq hesab varsa, ona xidmət edən ofisiant.
  currentWaiterId: string | null;
  currentWaiterName: string | null;
};

const colors = { forest: '#1d2a24', paper: '#f5f5f1', white: '#fbfbf8', lime: '#d9e2bf', muted: '#858b80', line: '#e3e5dc', coral: '#db6c49' };

export default function TablesScreen() {
  const [session, setSession] = useState<MobileSession | null>(null);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const { orders, pickupCount } = useOrdersLive();

  const loadTables = useCallback(async () => {
    setError('');
    try {
      const currentSession = await readSession();
      if (!currentSession || new Date(currentSession.expiresAt).getTime() <= Date.now()) {
        await clearSession();
        router.replace('/');
        return;
      }
      if (!currentSession.roles.includes('Waiter')) {
        await clearSession();
        router.replace('/');
        return;
      }
      setSession(currentSession);
      const result = await apiRequest<RestaurantTable[]>('/api/tables', currentSession.accessToken);
      setTables(result.filter((table) => table.isActive));
    } catch (reason) {
      const status = reason instanceof Error && 'status' in reason ? Number((reason as Error & { status: number }).status) : 0;
      if (status === 401) {
        await clearSession();
        router.replace('/');
        return;
      }
      setError(reason instanceof Error ? reason.message : 'Masaları yükləmək mümkün olmadı.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Ekrana hər qayıdanda yeniləyirik ki, başqa ofisiantların açdığı masalar dərhal kilidli görünsün.
  useFocusEffect(useCallback(() => { void loadTables(); }, [loadTables]));

  const openTable = (table: RestaurantTable, lockedBy: string | null) => {
    if (lockedBy) {
      Alert.alert(`Masa ${table.number} məşğuldur`, `Bu masaya ${lockedBy} xidmət edir. Yemək əlavə etmək lazımdırsa, ondan və ya admindən soruş.`);
      return;
    }
    setSelectedId(table.id);
    router.push((`/menu?tableId=${encodeURIComponent(table.id)}&tableNumber=${table.number}`) as Href);
  };

  const logout = async () => {
    await clearSession();
    router.replace('/');
  };

  const greeting = session?.fullName?.trim().split(/\s+/)[0] || 'Ofisiant';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View style={styles.brandRow}><Text style={styles.brand}>mesa<Text style={styles.brandDot}>.</Text></Text><View style={styles.brandBadge}><Text style={styles.brandBadgeText}>ZAL</Text></View></View>
        <Pressable onPress={logout} accessibilityRole="button" style={styles.logoutButton}><Text style={styles.logoutText}>ÇIXIŞ</Text><Text style={styles.logoutArrow}>↗</Text></Pressable>
      </View>
      <View style={styles.heading}>
        <View style={styles.headingTop}><Text style={styles.eyebrow}>XİDMƏT NÖVBƏSİ</Text><View style={styles.live}><View style={styles.liveDot} /><Text style={styles.liveText}>AKTİV</Text></View></View>
        <Text style={styles.title}>Salam, {greeting}.</Text>
        <Text style={styles.subtitle}>Bu gün zalda hansı masalar var?</Text>
      </View>
      <Pressable onPress={() => router.push('/orders' as Href)} accessibilityRole="button" accessibilityLabel={`Sifarişlərim: ${orders.length} açıq sifariş, ${pickupCount} yemək hazırdır`} style={({ pressed }) => [styles.ordersCard, pickupCount > 0 && styles.ordersCardHot, pressed && styles.tableCardPressed]}>
        <View style={[styles.ordersIcon, pickupCount > 0 && styles.ordersIconHot]}><Text style={[styles.ordersIconText, pickupCount > 0 && styles.ordersIconTextHot]}>{pickupCount > 0 ? pickupCount : orders.length}</Text></View>
        <View style={styles.ordersBody}>
          <Text style={[styles.ordersLabel, pickupCount > 0 && styles.ordersLabelHot]}>{pickupCount > 0 ? 'MƏTBƏXDƏN GÖTÜR' : 'SİFARİŞLƏRİM'}</Text>
          <Text style={styles.ordersTitle}>{pickupCount > 0 ? `${pickupCount} yemək hazırdır` : orders.length > 0 ? `${orders.length} açıq sifariş` : 'Açıq sifariş yoxdur'}</Text>
        </View>
        <Text style={styles.ordersArrow}>→</Text>
      </Pressable>
      <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Masalar</Text><Text style={styles.count}>{tables.length.toString().padStart(2, '0')} MASA</Text></View>
      {loading ? <View style={styles.centerState}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Masalar yüklənir…</Text></View> : error ? <View style={styles.centerState}><Text style={styles.errorTitle}>Masalar görünmədi</Text><Text style={styles.stateText}>{error}</Text><Pressable style={styles.retryButton} onPress={() => { setLoading(true); void loadTables(); }}><Text style={styles.retryText}>Yenidən yoxla</Text></Pressable></View> : tables.length === 0 ? <View style={styles.centerState}><Text style={styles.emptyMark}>⌑</Text><Text style={styles.errorTitle}>Hələ aktiv masa yoxdur</Text><Text style={styles.stateText}>Masa düzülüşünü rəhbərindən soruş.</Text></View> : <FlatList
        data={tables}
        keyExtractor={(table) => table.id}
        numColumns={2}
        columnWrapperStyle={styles.tableRow}
        contentContainerStyle={styles.tableList}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void loadTables(); }} tintColor="#64764f" />}
        renderItem={({ item, index }) => {
          const lockedBy = item.currentWaiterId && item.currentWaiterId !== session?.userId ? (item.currentWaiterName || 'başqa ofisiant') : null;
          const myOrder = orders.find((order) => order.tableId === item.id);
          const selected = selectedId === item.id && !lockedBy;
          const hint = lockedBy ? `🔒 ${lockedBy.toLocaleUpperCase('az')}` : myOrder ? `SƏNİN HESABIN · ${myOrder.totalAmount.toFixed(2)} ₼` : selected ? 'SEÇİLMİŞ MASA' : 'MASANI SEÇ';
          return <Pressable accessibilityLabel={lockedBy ? `Masa ${item.number}, ${lockedBy} xidmət edir` : `Masa ${item.number}`} onPress={() => openTable(item, lockedBy)} style={({ pressed }) => [styles.tableCard, myOrder && styles.tableCardMine, lockedBy && styles.tableCardLocked, selected && styles.tableCardSelected, pressed && styles.tableCardPressed]}>
            <View style={styles.tableCardTop}><View style={[styles.tableNumberMark, selected && styles.tableNumberMarkSelected]}><Text style={[styles.tableNumberMarkText, selected && styles.tableNumberMarkTextSelected]}>{String(item.number).padStart(2, '0')}</Text></View><Text style={[styles.tableIndex, selected && styles.tableIndexSelected]}>{String(index + 1).padStart(2, '0')}</Text></View>
            <View style={styles.tableCardBottom}><View><Text style={[styles.tableLabel, selected && styles.tableLabelSelected]}>MASA</Text><Text style={[styles.tableNumber, selected && styles.tableNumberSelected]}>{item.number}</Text></View><View style={[styles.capacityBadge, selected && styles.capacityBadgeSelected]}><Text style={[styles.capacityIcon, selected && styles.capacityIconSelected]}>♧</Text><Text style={[styles.capacityText, selected && styles.capacityTextSelected]}>{item.capacity} yer</Text></View></View>
            <View style={[styles.tableCardRule, selected && styles.tableCardRuleSelected]} />
            <Text numberOfLines={1} style={[styles.tableHint, myOrder && styles.tableHintMine, lockedBy && styles.tableHintLocked, selected && styles.tableHintSelected]}>{hint}</Text>
          </Pressable>;
        }}
      />}
      <View style={styles.bottomBar}><View style={styles.userAvatar}><Text style={styles.userAvatarText}>{session?.fullName?.slice(0, 1) ?? 'O'}</Text></View><View style={styles.userDetails}><Text style={styles.userName}>{session?.fullName ?? 'Ofisiant'}</Text><Text style={styles.userRole}>ZAL KOMANDASI</Text></View><Text style={styles.bottomBrand}>MESA <Text style={styles.footerDot}>·</Text> 01</Text></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  header: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, borderBottomWidth: 1, borderBottomColor: '#e5e5de', backgroundColor: colors.white },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  brand: { color: colors.forest, fontFamily: 'Georgia', fontWeight: '700', fontSize: 27, letterSpacing: -1.8 },
  brandDot: { color: colors.coral },
  brandBadge: { marginLeft: 10, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: '#edf0e5' },
  brandBadgeText: { color: '#64734f', fontSize: 7, fontWeight: '700', letterSpacing: 1 },
  logoutButton: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 8, paddingLeft: 12 },
  logoutText: { color: '#758071', fontSize: 8, fontWeight: '700', letterSpacing: 1 },
  logoutArrow: { color: colors.forest, fontSize: 16 },
  heading: { paddingHorizontal: 23, paddingTop: 28, paddingBottom: 23 },
  headingTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: '#849077', fontSize: 8, fontWeight: '700', letterSpacing: 1.5 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#829a5a' },
  liveText: { color: '#6c7e57', fontSize: 7, fontWeight: '700', letterSpacing: 0.8 },
  title: { marginTop: 13, color: '#26362d', fontFamily: 'Georgia', fontSize: 32, letterSpacing: -0.8 },
  subtitle: { marginTop: 6, color: colors.muted, fontSize: 11 },
  ordersCard: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 18, marginBottom: 16, paddingHorizontal: 12, backgroundColor: colors.forest },
  ordersCardHot: { backgroundColor: colors.coral },
  ordersIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  ordersIconHot: { backgroundColor: '#fff' },
  ordersIconText: { color: colors.forest, fontFamily: 'Georgia', fontSize: 18 },
  ordersIconTextHot: { color: colors.coral },
  ordersBody: { flex: 1 },
  ordersLabel: { color: '#aebba6', fontSize: 8, fontWeight: '700', letterSpacing: 1.1 },
  ordersLabelHot: { color: '#fde9e1' },
  ordersTitle: { marginTop: 3, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 17 },
  ordersArrow: { color: '#f7f5ed', fontSize: 20 },
  sectionHeading: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 22, borderBottomWidth: 1, borderBottomColor: '#dedfd8' },
  sectionTitle: { color: '#344236', fontFamily: 'Georgia', fontSize: 18 },
  count: { color: '#8a9085', fontSize: 8, fontWeight: '700', letterSpacing: 1 },
  tableList: { paddingHorizontal: 18, paddingTop: 13, paddingBottom: 22 },
  tableRow: { gap: 10, marginBottom: 10 },
  tableCard: { flex: 1, minHeight: 156, padding: 13, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  tableCardSelected: { borderColor: colors.forest, backgroundColor: colors.forest },
  tableCardPressed: { opacity: 0.82 },
  tableCardMine: { borderColor: '#b7c79a', backgroundColor: '#f1f5e6' },
  tableCardLocked: { borderColor: '#e0e0da', backgroundColor: '#ecece7', opacity: 0.7 },
  tableCardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  tableNumberMark: { width: 33, height: 33, alignItems: 'center', justifyContent: 'center', backgroundColor: '#edf0e5' },
  tableNumberMarkSelected: { backgroundColor: '#3c4c3f' },
  tableNumberMarkText: { color: '#63734f', fontFamily: 'Georgia', fontSize: 13 },
  tableNumberMarkTextSelected: { color: colors.lime },
  tableIndex: { color: '#a4a99e', fontSize: 8, fontWeight: '700', letterSpacing: 0.7 },
  tableIndexSelected: { color: '#8f9d88' },
  tableCardBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 10 },
  tableLabel: { color: '#8b9187', fontSize: 7, fontWeight: '700', letterSpacing: 1 },
  tableLabelSelected: { color: '#a9b5a4' },
  tableNumber: { marginTop: 2, color: '#293a30', fontFamily: 'Georgia', fontSize: 25 },
  tableNumberSelected: { color: '#f7f5ed' },
  capacityBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 5, backgroundColor: '#f3f4ef' },
  capacityBadgeSelected: { backgroundColor: '#36473a' },
  capacityIcon: { color: '#77836c', fontSize: 11 },
  capacityIconSelected: { color: '#c5d1ad' },
  capacityText: { color: '#747d70', fontSize: 8 },
  capacityTextSelected: { color: '#d3ddc5' },
  tableCardRule: { height: 1, marginTop: 10, backgroundColor: '#ecece6' },
  tableCardRuleSelected: { backgroundColor: '#415144' },
  tableHint: { marginTop: 7, color: '#91978c', fontSize: 7, fontWeight: '700', letterSpacing: 0.8 },
  tableHintSelected: { color: '#d2ddc3' },
  tableHintMine: { color: '#4f6a36' },
  tableHintLocked: { color: '#7d8279' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  stateText: { marginTop: 9, color: colors.muted, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  errorTitle: { marginTop: 8, color: '#334237', fontFamily: 'Georgia', fontSize: 18, textAlign: 'center' },
  emptyMark: { color: '#738260', fontSize: 38 },
  retryButton: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.forest },
  retryText: { color: '#f5f3eb', fontSize: 10, fontWeight: '700' },
  bottomBar: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 21, borderTopWidth: 1, borderTopColor: '#e3e4dc', backgroundColor: colors.white },
  userAvatar: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.lime },
  userAvatarText: { color: colors.forest, fontFamily: 'Georgia', fontSize: 15 },
  userDetails: { marginLeft: 9 },
  userName: { color: '#334136', fontSize: 9, fontWeight: '600' },
  userRole: { marginTop: 3, color: '#93998e', fontSize: 7, letterSpacing: 0.8 },
  bottomBrand: { marginLeft: 'auto', color: '#92978d', fontSize: 7, fontWeight: '700', letterSpacing: 1 },
  footerDot: { color: colors.coral },
});
