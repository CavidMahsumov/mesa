import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { logoutCustomer } from '@/features/customer/customerAuthApi';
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

// Müştərinin əsas ekranı. QR ilə sifariş növbəti addımda qoşulacaq (1c); burada giriş və hesab vəziyyəti görünür.
export default function CustomerHomeScreen() {
  const [session, setSession] = useState<CustomerSession | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    readCustomerSession().then((current) => {
      if (!active) return;
      if (!isCustomerSessionUsable(current)) {
        router.replace('/customer/login' as Href);
        return;
      }
      setSession(current);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []));

  const logout = async () => {
    await logoutCustomer();
    router.replace('/');
  };

  const scanQr = () => {
    Alert.alert('Tezliklə', 'Masadakı QR kodu oxudub sifariş vermək növbəti yeniləmədə əlavə olunacaq.');
  };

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
            <Text style={styles.qrNote}>Tezliklə</Text>
          </View>
          <Text style={styles.qrArrow}>→</Text>
        </Pressable>

        {session.isGuest ? (
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Hesab yarat, bal qazan</Text>
            <Text style={styles.infoText}>Qonaq kimi sifariş verə bilərsən, amma bal toplanmır. Eyni nömrə ilə qeydiyyatdan keçsən, qonaq sifarişlərin də hesabına keçəcək.</Text>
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
            <Text style={styles.infoTitle}>Ballar və rezervasiya</Text>
            <Text style={styles.infoText}>Hər restoranda balın ayrıca toplanacaq və masanı əvvəlcədən rezerv edə biləcəksən. Bu bölmələr növbəti yeniləmələrdə açılacaq.</Text>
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
  qrNote: { marginTop: 4, color: colors.coral, fontSize: 12, fontWeight: '700' },
  qrArrow: { color: '#f7f5ed', fontSize: 22 },
  infoCard: { gap: 8, padding: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  infoTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 20 },
  infoText: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  infoButton: { alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.forestLight },
  infoButtonText: { color: '#f7f5ed', fontSize: 14, fontWeight: '700' },
});
