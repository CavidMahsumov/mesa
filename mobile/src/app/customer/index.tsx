import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { logoutCustomer } from '@/features/customer/customerAuthApi';
import { CustomerApiError, getMyPoints, type PointBalance } from '@/features/customer/customerApi';
import { readCurrentTable, type CurrentTable } from '@/features/customer/currentTable';
import { isCustomerSessionUsable, readCustomerSession, type CustomerSession } from '@/features/customer/customerSession';

const colors = {
  forest: '#1d2a24',
  forestLight: '#293a30',
  paper: '#f5f5f1',
  card: '#fbfbf8',
  lime: '#d9e2bf',
  coral: '#db6c49',
  muted: '#7b8276',
  line: '#e3e5dc',
};

// Müştərinin əsas ekranı: QR ilə sifariş, son masa və hər restorandakı ballar.
export default function CustomerHomeScreen() {
  const [session, setSession] = useState<CustomerSession | null>(null);
  const [currentTable, setCurrentTable] = useState<CurrentTable | null>(null);
  const [balances, setBalances] = useState<PointBalance[] | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([readCustomerSession(), readCurrentTable()]).then(([current, table]) => {
      if (!active) return;
      if (!isCustomerSessionUsable(current)) {
        router.replace('/customer/login' as Href);
        return;
      }
      setSession(current);
      setCurrentTable(table);
      // Qonaq bal qazanmır — balansı yalnız qeydiyyatlı müştəri üçün yükləyirik.
      if (!current.isGuest) {
        getMyPoints()
          .then((result) => { if (active) setBalances(result); })
          .catch((reason) => {
            if (reason instanceof CustomerApiError && reason.status === 401) router.replace('/customer/login' as Href);
            else if (active) setBalances([]);
          });
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []));

  const logout = async () => {
    await logoutCustomer();
    router.replace('/');
  };

  const scanQr = () => router.push('/customer/scan' as Href);

  if (!session) return <SafeAreaView style={styles.safeArea} />;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text style={styles.brand}>mesa<Text style={styles.brandDot}>.</Text></Text>
        <Pressable onPress={() => void logout()} hitSlop={10} accessibilityRole="button" style={styles.logout}>
          <Text style={styles.logoutText}>Çıxış</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.greeting}>
          <Text style={styles.eyebrow}>{session.isGuest ? 'QONAQ' : 'MÜŞTƏRİ HESABI'}</Text>
          <Text style={styles.title}>Salam, {session.firstName}.</Text>
          <Text style={styles.subtitle}>{session.phoneNumber}</Text>
        </View>

        <Pressable onPress={scanQr} accessibilityRole="button" style={({ pressed }) => [styles.qrCard, pressed && styles.pressed]}>
          <View style={styles.qrIcon}><Text style={styles.qrIconText}>⌗</Text></View>
          <View style={styles.qrBody}>
            <Text style={styles.qrLabel}>MASADAYAM</Text>
            <Text style={styles.qrTitle}>QR kodu oxut və sifariş ver</Text>
          </View>
          <Text style={styles.qrArrow}>→</Text>
        </Pressable>

        {currentTable ? (
          <Pressable
            onPress={() => router.push(`/customer/order?qr=${encodeURIComponent(currentTable.qrToken)}` as Href)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.tableCard, pressed && styles.pressed]}
          >
            <View style={styles.tableBadge}><Text style={styles.tableBadgeLabel}>MASA</Text><Text style={styles.tableBadgeNumber}>{currentTable.tableNumber}</Text></View>
            <View style={styles.qrBody}>
              <Text style={styles.tableCardLabel}>{currentTable.restaurantName.toLocaleUpperCase('az')}</Text>
              <Text style={styles.tableCardTitle}>Sifarişimə bax</Text>
            </View>
            <Text style={styles.tableCardArrow}>→</Text>
          </Pressable>
        ) : null}

        {!session.isGuest ? (
          <View style={styles.reserveRow}>
            <Pressable onPress={() => router.push('/customer/reserve' as Href)} accessibilityRole="button" style={({ pressed }) => [styles.reserveCard, pressed && styles.pressed]}>
              <Text style={styles.reserveIcon}>◷</Text>
              <Text style={styles.reserveTitle}>Masa rezerv et</Text>
              <Text style={styles.reserveText}>Evdən çıxmamış masanı tut</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/customer/reservations' as Href)} accessibilityRole="button" style={({ pressed }) => [styles.reserveCard, pressed && styles.pressed]}>
              <Text style={styles.reserveIcon}>≡</Text>
              <Text style={styles.reserveTitle}>Rezervlərim</Text>
              <Text style={styles.reserveText}>Vaxtına bax və ya ləğv et</Text>
            </Pressable>
          </View>
        ) : null}

        {session.isGuest ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Hesab yarat: bal qazan, masa rezerv et</Text>
            <Text style={styles.infoText}>Qonaq kimi sifariş verə bilərsən, amma bal toplanmır və masa rezerv olunmur. Eyni nömrə ilə qeydiyyatdan keçsən, qonaq sifarişlərin də hesabına keçəcək.</Text>
            <Pressable
              onPress={() => router.push('/customer/login' as Href)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.infoButton, pressed && styles.pressed]}
            >
              <Text style={styles.infoButtonText}>Qeydiyyatdan keç</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Balların</Text>
            {balances === null ? (
              <Text style={styles.infoText}>Yüklənir…</Text>
            ) : balances.length === 0 ? (
              <Text style={styles.infoText}>Hələ balın yoxdur. Masada QR ilə sifariş ver — hesab bağlananda bal qazanacaqsan. Bal hər restoranda ayrıca toplanır.</Text>
            ) : (
              <View style={styles.balanceList}>
                {balances.map((balance) => (
                  <View key={balance.restaurantId} style={styles.balanceRow}>
                    <Text style={styles.balanceName} numberOfLines={1}>{balance.restaurantName}</Text>
                    <Text style={styles.balancePoints}>★ {balance.points} bal</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  pressed: { opacity: 0.86 },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  brand: { color: colors.forest, fontFamily: 'Georgia', fontWeight: '700', fontSize: 28, letterSpacing: -1.8 },
  brandDot: { color: colors.coral },
  logout: { paddingVertical: 8, paddingLeft: 12 },
  logoutText: { color: '#5d665a', fontSize: 14, fontWeight: '700' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 22, gap: 16 },
  greeting: { paddingTop: 8, paddingBottom: 6 },
  eyebrow: { color: '#849077', fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  title: { marginTop: 10, color: '#26362d', fontFamily: 'Georgia', fontSize: 34, letterSpacing: -0.8 },
  subtitle: { marginTop: 6, color: colors.muted, fontSize: 15 },
  qrCard: { minHeight: 96, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 16, backgroundColor: colors.forest },
  qrIcon: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  qrIconText: { color: colors.forest, fontSize: 28, fontWeight: '700' },
  qrBody: { flex: 1 },
  qrLabel: { color: '#aebba6', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  qrTitle: { marginTop: 4, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 19 },
  qrArrow: { color: '#f7f5ed', fontSize: 22 },
  tableCard: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 14, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: '#f1f5e6' },
  tableBadge: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest },
  tableBadgeLabel: { color: '#aebba6', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  tableBadgeNumber: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 22 },
  tableCardLabel: { color: '#5f7149', fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  tableCardTitle: { marginTop: 3, color: colors.forest, fontFamily: 'Georgia', fontSize: 19 },
  tableCardArrow: { color: colors.forest, fontSize: 22 },
  reserveRow: { flexDirection: 'row', gap: 12 },
  reserveCard: { flex: 1, minHeight: 128, gap: 4, padding: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  reserveIcon: { color: '#b07b25', fontSize: 26 },
  reserveTitle: { marginTop: 'auto', color: colors.forest, fontFamily: 'Georgia', fontSize: 18 },
  reserveText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  infoCard: { gap: 8, padding: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  infoTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 20 },
  infoText: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  balanceList: { gap: 2, marginTop: 4 },
  balanceRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: '#efefe9' },
  balanceName: { flex: 1, color: colors.forest, fontSize: 15, fontWeight: '600' },
  balancePoints: { color: '#b07b25', fontSize: 16, fontWeight: '700' },
  infoButton: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.forestLight },
  infoButtonText: { color: '#f7f5ed', fontSize: 14, fontWeight: '700' },
});
