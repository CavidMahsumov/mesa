import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomerApiError } from '@/features/customer/customerApi';
import {
  cancelMyReservation, fullDateLabel, getMyReservations, ReservationPaymentStatus, ReservationStatus, type CustomerReservation,
} from '@/features/customer/reservationsApi';

const colors = { forest: '#1d2a24', forestLight: '#293a30', paper: '#f5f5f1', card: '#fbfbf8', lime: '#d9e2bf', coral: '#db6c49', muted: '#7b8276', line: '#e3e5dc' };
const money = (value: number) => `${value.toFixed(2)} ₼`;

const STATUS_TEXT: Record<number, string> = {
  [ReservationStatus.Confirmed]: 'Təsdiqlənib',
  [ReservationStatus.Seated]: 'Masadasan',
  [ReservationStatus.Completed]: 'Bitib',
  [ReservationStatus.Cancelled]: 'Ləğv olunub',
  [ReservationStatus.NoShow]: 'Gəlmədin',
};

function paymentText(reservation: CustomerReservation) {
  if (reservation.paidAmount === 0) return null;
  switch (reservation.paymentStatus) {
    case ReservationPaymentStatus.Refunded: return `${money(reservation.refundedAmount)} sənə qaytarılıb`;
    case ReservationPaymentStatus.Kept: return `${money(reservation.paidAmount)} restoranda qalıb`;
    case ReservationPaymentStatus.Applied:
      return reservation.refundedAmount > 0
        ? `${money(reservation.paidAmount - reservation.refundedAmount)} hesabından çıxıldı, ${money(reservation.refundedAmount)} qaytarıldı`
        : `${money(reservation.paidAmount)} hesabından çıxıldı`;
    default: return `${money(reservation.paidAmount)} ödənilib, hesabından çıxılacaq`;
  }
}

export default function CustomerReservationsScreen() {
  const [reservations, setReservations] = useState<CustomerReservation[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const handleError = useCallback((reason: unknown) => {
    if (reason instanceof CustomerApiError && reason.status === 401) {
      router.replace('/customer/login' as Href);
      return;
    }
    setError(reason instanceof Error ? reason.message : 'Rezervlər yüklənmədi.');
  }, []);

  const load = useCallback(async () => {
    try {
      setReservations(await getMyReservations());
      setNow(Date.now());
      setError('');
    } catch (reason) {
      handleError(reason);
    }
  }, [handleError]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const cancel = async (reservation: CustomerReservation) => {
    setBusyId(reservation.id);
    setError('');
    try {
      const updated = await cancelMyReservation(reservation.id);
      setReservations((current) => current?.map((item) => item.id === updated.id ? updated : item) ?? null);
      setConfirmId(null);
    } catch (reason) {
      handleError(reason);
    } finally {
      setBusyId(null);
    }
  };

  const isActive = (item: CustomerReservation) => item.status === ReservationStatus.Confirmed || item.status === ReservationStatus.Seated;
  const upcoming = (reservations ?? []).filter(isActive).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = (reservations ?? []).filter((item) => !isActive(item));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/customer' as Href));

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Geri" style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <Text style={styles.headerTitle}>Rezervlərim</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor="#64764f" />}>
        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}
        {reservations === null ? (
          error ? null : <View style={styles.state}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Yüklənir…</Text></View>
        ) : reservations.length === 0 ? (
          <View style={styles.state}><Text style={styles.stateTitle}>Hələ rezervin yoxdur</Text><Text style={styles.stateText}>Evdən çıxmamış masanı seç — gələndə hazır olsun.</Text></View>
        ) : null}

        {upcoming.map((reservation) => {
          const free = new Date(reservation.freeCancelUntil).getTime() >= now;
          const canCancel = reservation.status === ReservationStatus.Confirmed && !reservation.sentToKitchenAt;
          const busy = busyId === reservation.id;
          return (
            <View key={reservation.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.tableBadge}><Text style={styles.tableBadgeLabel}>MASA</Text><Text style={styles.tableBadgeNumber}>{reservation.tableNumber}</Text></View>
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle}>{reservation.restaurantName}</Text>
                  <Text style={styles.cardTime}>{fullDateLabel(new Date(reservation.startsAt))}</Text>
                  <Text style={styles.cardMeta}>{reservation.partySize} nəfər · {STATUS_TEXT[reservation.status]}</Text>
                </View>
              </View>
              {reservation.notes ? <Text style={styles.cardNotes}>“{reservation.notes}”</Text> : null}
              {reservation.items.length > 0 ? (
                <View style={styles.items}>
                  {reservation.items.map((item, index) => <Text key={index} style={styles.itemText}>{item.quantity}× {item.menuItemName} · {money(item.unitPrice * item.quantity)}</Text>)}
                  <Text style={styles.itemsHint}>{reservation.sentToKitchenAt ? '✓ Yeməklərin artıq mətbəxdədir' : 'Gəlişinə hazırlanacaq'}</Text>
                </View>
              ) : null}
              {paymentText(reservation) ? <Text style={styles.payment}>{paymentText(reservation)}</Text> : null}

              {canCancel ? (
                confirmId === reservation.id ? (
                  <View style={[styles.confirm, !free && styles.confirmWarn]}>
                    <Text style={styles.confirmText}>
                      {reservation.paidAmount === 0 ? 'Rezerv ləğv olunsun?' : free
                        ? `Ləğv etsən, ${money(reservation.paidAmount)} sənə qaytarılacaq.`
                        : `Pulsuz ləğv vaxtı keçib: ləğv etsən, ${money(reservation.paidAmount)} qaytarılmayacaq.`}
                    </Text>
                    <View style={styles.confirmRow}>
                      <Pressable onPress={() => setConfirmId(null)} disabled={busy} accessibilityRole="button" style={styles.ghostButton}><Text style={styles.ghostText}>Saxla</Text></Pressable>
                      <Pressable onPress={() => void cancel(reservation)} disabled={busy} accessibilityRole="button" style={styles.dangerButton}>
                        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.dangerText}>Bəli, ləğv et</Text>}
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.cancelRow}>
                    <Text style={styles.cancelHint}>{free ? `${fullDateLabel(new Date(reservation.freeCancelUntil))} vaxtına qədər pulsuz ləğv` : 'Pulsuz ləğv vaxtı keçib'}</Text>
                    <Pressable onPress={() => setConfirmId(reservation.id)} accessibilityRole="button" style={styles.cancelButton}><Text style={styles.cancelText}>Ləğv et</Text></Pressable>
                  </View>
                )
              ) : null}
            </View>
          );
        })}

        {past.length > 0 ? <Text style={styles.label}>KEÇMİŞ REZERVLƏR</Text> : null}
        {past.map((reservation) => (
          <View key={reservation.id} style={styles.pastRow}>
            <View style={styles.cardBody}>
              <Text style={styles.pastTitle}>{reservation.restaurantName} · Masa {reservation.tableNumber}</Text>
              <Text style={styles.cardMeta}>{fullDateLabel(new Date(reservation.startsAt))}</Text>
              {paymentText(reservation) ? <Text style={styles.cardMeta}>{paymentText(reservation)}</Text> : null}
            </View>
            <Text style={styles.pastStatus}>{STATUS_TEXT[reservation.status]}</Text>
          </View>
        ))}
      </ScrollView>

      <Pressable onPress={() => router.push('/customer/reserve' as Href)} accessibilityRole="button" style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
        <Text style={styles.primaryText}>+ Yeni rezerv</Text>
      </Pressable>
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
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12, padding: 16 },
  state: { alignItems: 'center', gap: 10, paddingVertical: 50, paddingHorizontal: 20 },
  stateTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 22, textAlign: 'center' },
  stateText: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  errorBox: { padding: 14, borderLeftWidth: 3, borderLeftColor: colors.coral, backgroundColor: '#f8ebe6' },
  errorText: { color: '#8f3f28', fontSize: 14, lineHeight: 20 },
  card: { gap: 10, padding: 16, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: colors.card },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  tableBadge: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest },
  tableBadgeLabel: { color: '#aebba6', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  tableBadgeNumber: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 23 },
  cardBody: { flex: 1 },
  cardTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 20 },
  cardTime: { marginTop: 3, color: '#3f5530', fontSize: 15, fontWeight: '700' },
  cardMeta: { marginTop: 3, color: colors.muted, fontSize: 14 },
  cardNotes: { color: '#a0715f', fontSize: 14, fontStyle: 'italic' },
  items: { gap: 4, padding: 12, backgroundColor: '#f1f3ea' },
  itemText: { color: colors.forest, fontSize: 15 },
  itemsHint: { marginTop: 4, color: '#5f7149', fontSize: 13, fontWeight: '600' },
  payment: { color: '#4f6a36', fontSize: 14, fontWeight: '700' },
  cancelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#efefe9' },
  cancelHint: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
  cancelButton: { paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, borderColor: '#e2b4a6' },
  cancelText: { color: '#a24d38', fontSize: 14, fontWeight: '700' },
  confirm: { gap: 12, padding: 14, backgroundColor: '#f1f5e6' },
  confirmWarn: { backgroundColor: '#f8ebe6' },
  confirmText: { color: colors.forest, fontSize: 15, lineHeight: 21 },
  confirmRow: { flexDirection: 'row', gap: 10 },
  ghostButton: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#c9cfbd', backgroundColor: colors.card },
  ghostText: { color: colors.forest, fontSize: 15, fontWeight: '700' },
  dangerButton: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#b95b43' },
  dangerText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  label: { marginTop: 12, color: '#849077', fontSize: 11, fontWeight: '700', letterSpacing: 1.3 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  pastTitle: { color: colors.forest, fontSize: 15, fontWeight: '600' },
  pastStatus: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  primary: { minHeight: 58, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forestLight },
  primaryText: { color: '#f7f5ed', fontSize: 16, fontWeight: '700' },
});
