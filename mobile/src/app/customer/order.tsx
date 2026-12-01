import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomerApiError, getMyTableOrder, getRestaurantPoints, getTableByQr, type CustomerOrderLine, type RestaurantPoints } from '@/features/customer/customerApi';
import { getGameStatus, type GameStatus } from '@/features/customer/gameApi';
import { readCustomerSession } from '@/features/customer/customerSession';

const colors = { forest: '#1d2a24', forestLight: '#293a30', paper: '#f5f5f1', card: '#fbfbf8', lime: '#d9e2bf', coral: '#db6c49', muted: '#7b8276', line: '#e3e5dc' };
const money = (value: number) => `${value.toFixed(2)} ₼`;
// Müştəri tətbiqində canlı bağlantı yoxdur; ekran açıq olduqca vəziyyət arabir yenilənir.
const POLL_MS = 10000;

// Müştərinin bu masada verdiyi sifariş: hər yeməyin "bişirilir" və ya "hazırdır" vəziyyəti.
export default function CustomerOrderScreen() {
  const { qr } = useLocalSearchParams<{ qr?: string }>();
  const qrToken = typeof qr === 'string' ? qr : '';
  const [lines, setLines] = useState<CustomerOrderLine[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [points, setPoints] = useState<(RestaurantPoints & { isGuest: boolean }) | null>(null);

  const [game, setGame] = useState<GameStatus | null>(null);

  const load = useCallback(async () => {
    if (!qrToken) return;
    try {
      setLines(await getMyTableOrder(qrToken));
      setError('');
    } catch (reason) {
      if (reason instanceof CustomerApiError && reason.status === 401) {
        router.replace('/customer/login' as Href);
        return;
      }
      setError(reason instanceof Error ? reason.message : 'Sifariş yüklənmədi.');
    }
  }, [qrToken]);

  // Bal məlumatı köməkçidir: QR-dan restoranı tapıb balansı və qaydanı alırıq; alınmasa, ekran yenə işləyir.
  useFocusEffect(useCallback(() => {
    if (!qrToken) return;
    let active = true;
    getGameStatus(qrToken).then((info) => { if (active) setGame(info); }).catch(() => undefined);
    getTableByQr(qrToken)
      .then((table) => Promise.all([getRestaurantPoints(table.restaurantId), readCustomerSession()]))
      .then(([info, session]) => { if (active) setPoints({ ...info, isGuest: session?.isGuest ?? true }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [qrToken]));

  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]));

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const ready = (lines ?? []).filter((line) => line.kitchenStatus === 2).length;
  const total = (lines ?? []).reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace('/customer' as Href)} accessibilityRole="button" accessibilityLabel="Əsas ekran" style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <Text style={styles.headerTitle}>Sifarişim</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor="#64764f" />}>
        {!lines && !error ? (
          <View style={styles.stateBox}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Yüklənir…</Text></View>
        ) : error ? (
          <View style={styles.stateBox}><Text style={styles.stateTitle}>Sifariş görünmədi</Text><Text style={styles.stateText}>{error}</Text></View>
        ) : lines!.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateTitle}>Hələ sifariş yoxdur</Text>
            <Text style={styles.stateText}>Menyudan yemək seç və «Sifariş ver» düyməsinə toxun.</Text>
          </View>
        ) : (
          <>
            <View style={styles.hero}>
              <Text style={styles.heroLabel}>{ready === lines!.length ? 'HAMISI HAZIRDIR' : 'MƏTBƏXDƏ HAZIRLANIR'}</Text>
              <Text style={styles.heroTitle}>{ready} / {lines!.length} yemək hazırdır</Text>
              <Text style={styles.heroText}>Hazır olan yeməkləri ofisiant masana gətirəcək. Hesabı ofisiant bağlayır.</Text>
            </View>
            {game?.canPlay ? (
              <Pressable onPress={() => router.push(`/customer/game?qr=${encodeURIComponent(qrToken)}` as Href)} accessibilityRole="button" style={({ pressed }) => [styles.gameCard, pressed && styles.pressed]}>
                <Text style={styles.gameIcon}>🍽️</Text>
                <View style={styles.lineBody}>
                  <Text style={styles.gameTitle}>Yemək gələnə qədər oyna</Text>
                  <Text style={styles.gameText}>
                    {!game.isGuest && !game.alreadyAwarded
                      ? `Ud və ya rekordunu yenilə: +${game.gamePoints} bal`
                      : game.record === null ? 'Boşqab Qülləsi' : `Rekordun: ${game.record} boşqab`}
                  </Text>
                </View>
                <Text style={styles.gameArrow}>→</Text>
              </Pressable>
            ) : null}
            <View style={styles.list}>
              {lines!.map((line) => {
                const isReady = line.kitchenStatus === 2;
                return (
                  <View key={line.id} style={styles.line}>
                    <View style={[styles.qty, isReady && styles.qtyReady]}><Text style={[styles.qtyText, isReady && styles.qtyTextReady]}>{line.quantity}×</Text></View>
                    <View style={styles.lineBody}>
                      <Text style={styles.lineName}>{line.menuItemName}</Text>
                      {(line.redeemedPoints ?? 0) > 0 ? <Text style={styles.gift}>★ hədiyyə · {line.redeemedPoints} bal</Text> : null}
                      {line.notes ? <Text style={styles.lineNotes}>“{line.notes}”</Text> : null}
                    </View>
                    <Text style={[styles.status, isReady && styles.statusReady]}>{isReady ? '✓ Hazırdır' : 'Bişirilir'}</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.totalRow}><Text style={styles.totalLabel}>SƏNİN SİFARİŞİN</Text><Text style={styles.totalValue}>{money(total)}</Text></View>
            {points?.pointsEnabled ? (
              <View style={styles.pointsBox}>
                <Text style={styles.pointsTitle}>{points.isGuest ? `Qeydiyyatdan keç, +${points.pointsPerOrder} bal qazan` : `Hesab bağlananda +${points.pointsPerOrder} bal`}</Text>
                <Text style={styles.pointsText}>
                  {points.isGuest
                    ? 'Hesab bağlanmazdan əvvəl eyni nömrə ilə qeydiyyatdan keçsən, bu hesabın balı sənə yazılacaq.'
                    : `Hazırda bu restoranda ★ ${points.points} balın var.`}
                </Text>
                {points.isGuest ? (
                  <Pressable onPress={() => router.push('/customer/login' as Href)} accessibilityRole="button" style={styles.pointsLink}>
                    <Text style={styles.pointsLinkText}>Qeydiyyatdan keç →</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {qrToken ? (
        <Pressable onPress={() => router.replace(`/customer/menu?qr=${encodeURIComponent(qrToken)}` as Href)} accessibilityRole="button" style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}>
          <Text style={styles.moreText}>+ Daha çox sifariş et</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  pressed: { opacity: 0.86 },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  backArrow: { marginTop: -4, color: colors.forest, fontFamily: 'Georgia', fontSize: 30 },
  headerTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 22 },
  content: { gap: 14, padding: 16 },
  stateBox: { alignItems: 'center', gap: 10, paddingVertical: 50, paddingHorizontal: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  stateTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 21, textAlign: 'center' },
  stateText: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  hero: { gap: 6, padding: 18, backgroundColor: colors.forest },
  heroLabel: { color: colors.lime, fontSize: 11, fontWeight: '700', letterSpacing: 1.3 },
  heroTitle: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 26 },
  heroText: { color: '#b4bdb0', fontSize: 14, lineHeight: 20 },
  gameCard: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderWidth: 1, borderColor: '#e0c79a', backgroundColor: '#fcf4e6' },
  gameIcon: { fontSize: 38 },
  gameTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 19 },
  gameText: { marginTop: 3, color: '#7a5a24', fontSize: 14, fontWeight: '700' },
  gameArrow: { color: colors.forest, fontSize: 22 },
  list: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  line: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0ea' },
  qty: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: '#edf0e5' },
  qtyReady: { backgroundColor: '#4f6a36' },
  qtyText: { color: '#4d5c44', fontSize: 15, fontWeight: '700' },
  qtyTextReady: { color: '#fff' },
  lineBody: { flex: 1 },
  lineName: { color: colors.forest, fontSize: 16, fontWeight: '600' },
  gift: { marginTop: 3, color: '#b07b25', fontSize: 13, fontWeight: '700' },
  lineNotes: { marginTop: 3, color: '#a0715f', fontSize: 13, fontStyle: 'italic' },
  status: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  statusReady: { color: '#4f6a36' },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  totalLabel: { color: '#697364', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  totalValue: { color: colors.forest, fontFamily: 'Georgia', fontSize: 22 },
  pointsBox: { gap: 6, padding: 16, borderWidth: 1, borderColor: '#efe2c5', backgroundColor: '#fcf4e6' },
  pointsTitle: { color: '#7a5a24', fontFamily: 'Georgia', fontSize: 18 },
  pointsText: { color: '#8a6a34', fontSize: 14, lineHeight: 20 },
  pointsLink: { alignSelf: 'flex-start', paddingVertical: 4 },
  pointsLinkText: { color: colors.coral, fontSize: 14, fontWeight: '700' },
  moreButton: { minHeight: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forestLight },
  moreText: { color: '#f7f5ed', fontSize: 16, fontWeight: '700' },
});
