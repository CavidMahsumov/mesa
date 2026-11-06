import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { login } from '@/features/auth/authApi';
import { isSessionUsable, readSession, saveSession } from '@/features/auth/authStorage';
import { isCustomerSessionUsable, readCustomerSession } from '@/features/customer/customerSession';

const colors = {
  forest: '#1d2a24',
  forestLight: '#293a30',
  paper: '#f5f5f1',
  card: '#fbfbf8',
  lime: '#d9e2bf',
  coral: '#db6c49',
  muted: '#858b80',
  line: '#e3e5dc',
};

export default function LoginScreen() {
  const [restaurantCode, setRestaurantCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([readSession(), readCustomerSession()]).then(([session, customerSession]) => {
      if (!active) return;
      if (isSessionUsable(session)) router.replace('/tables');
      else if (isCustomerSessionUsable(customerSession)) router.replace('/customer' as Href);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const submit = async () => {
    if (!restaurantCode.trim() || !email.trim() || !password) {
      setError('Zəhmət olmasa bütün xanaları doldur.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const session = await login({
        restaurantCode: restaurantCode.trim().toUpperCase(),
        email: email.trim(),
        password,
      });
      if (!session.roles.includes('Waiter')) {
        setError('Bu mobil tətbiqə yalnız waiter hesabı ilə daxil olmaq mümkündür. Admin hesabı ilə giriş üçün waiter yaradılmalıdır.');
        return;
      }
      await saveSession(session);
      router.replace('/tables');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Giriş zamanı xəta baş verdi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.page}>
            <View style={styles.hero}>
              <View style={styles.heroGlow} />
              <View style={styles.brandRow}>
                <Text style={styles.brand}>mesa<Text style={styles.brandDot}>.</Text></Text>
                <View style={styles.brandDivider} />
                <Text style={styles.brandCaption}>ZAL XİDMƏTİ</Text>
              </View>
              <View style={styles.heroCopy}>
                <View style={styles.eyebrowRow}>
                  <View style={styles.eyebrowDot} />
                  <Text style={styles.eyebrow}>OFİSİANT GİRİŞİ</Text>
                </View>
                <Text style={styles.heroTitle}>Yaxşı xidmət,{ '\n' }bir salamla başlayır.</Text>
                <Text style={styles.heroDescription}>Restoranına daxil ol və zalda xidmətə başla.</Text>
              </View>
              <View style={styles.ticketCard}>
                <View style={styles.ticketIcon}><Text style={styles.ticketIconText}>M</Text></View>
                <View style={styles.ticketText}><Text style={styles.ticketLabel}>BU GÜNÜN RİTMİ</Text><Text style={styles.ticketTitle}>Sən zalı idarə edirsən.</Text></View>
                <View style={styles.ticketMark}><Text style={styles.ticketMarkText}>↗</Text></View>
              </View>
            </View>

            <View style={styles.formSection}>
              {/* Bir tətbiq iki istifadəçi üçündür: ofisiant burada, müştəri öz ekranında daxil olur. */}
              <View style={styles.roleSwitch} accessibilityRole="tablist">
                <View style={[styles.roleOption, styles.roleOptionActive]} accessibilityRole="tab" accessibilityState={{ selected: true }}>
                  <Text style={[styles.roleText, styles.roleTextActive]}>Ofisiantam</Text>
                </View>
                <Pressable
                  onPress={() => router.push('/customer/login' as Href)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: false }}
                  style={({ pressed }) => [styles.roleOption, pressed && styles.submitPressed]}
                >
                  <Text style={styles.roleText}>Müştəriyəm</Text>
                </Pressable>
              </View>

              <View style={styles.formHeadingRow}>
                <View>
                  <Text style={styles.formTitle}>Xoş gəldin.</Text>
                  <Text style={styles.formSubtitle}>Davam etmək üçün hesabına daxil ol.</Text>
                </View>
                <View style={styles.formSeal}><Text style={styles.formSealText}>01</Text></View>
              </View>

              <View style={styles.fields}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>RESTORAN KODU</Text>
                  <TextInput
                    value={restaurantCode}
                    onChangeText={setRestaurantCode}
                    placeholder="Məsələn, MESA01"
                    placeholderTextColor="#a4a89e"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    returnKeyType="next"
                    style={styles.input}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>EMAIL</Text>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="ad@restoran.az"
                    placeholderTextColor="#a4a89e"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="emailAddress"
                    returnKeyType="next"
                    style={styles.input}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <View style={styles.labelRow}><Text style={styles.label}>ŞİFRƏ</Text></View>
                  <View style={styles.passwordBox}>
                    <TextInput
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Şifrənizi yazın"
                      placeholderTextColor="#a4a89e"
                      secureTextEntry={!passwordVisible}
                      textContentType="password"
                      returnKeyType="go"
                      onSubmitEditing={submit}
                      style={styles.passwordInput}
                    />
                    <Pressable onPress={() => setPasswordVisible((visible) => !visible)} hitSlop={10}>
                      <Text style={styles.showPassword}>{passwordVisible ? 'GİZLƏ' : 'GÖSTƏR'}</Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {error ? <View accessibilityRole="alert" style={styles.errorBox}><Text style={styles.errorMark}>!</Text><Text style={styles.errorText}>{error}</Text></View> : null}

              <Pressable
                accessibilityRole="button"
                onPress={submit}
                disabled={loading}
                style={({ pressed }) => [styles.submitButton, pressed && !loading && styles.submitPressed, loading && styles.submitDisabled]}
              >
                {loading ? <ActivityIndicator color="#f7f5ed" /> : <><Text style={styles.submitText}>Daxil ol</Text><Text style={styles.submitArrow}>↗</Text></>}
              </Pressable>

              <View style={styles.footerRow}>
                <View style={styles.footerRule} />
                <Text style={styles.footerText}>MESA <Text style={styles.footerDot}>·</Text> RESTORAN XİDMƏTİ</Text>
                <View style={styles.footerRule} />
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  keyboard: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' },
  page: { width: '100%', maxWidth: 520, alignSelf: 'center', flex: 1, backgroundColor: colors.card },
  hero: { minHeight: 374, justifyContent: 'space-between', overflow: 'hidden', paddingHorizontal: 30, paddingTop: 25, paddingBottom: 25, backgroundColor: colors.forest },
  heroGlow: { position: 'absolute', width: 280, height: 280, borderRadius: 157, top: -130, right: -80, borderWidth: 1, borderColor: '#405044', backgroundColor: '#25342b' },
  brandRow: { zIndex: 1, flexDirection: 'row', alignItems: 'center' },
  brand: { color: '#f5f3eb', fontFamily: 'Georgia', fontWeight: '700', fontSize: 30, letterSpacing: -2 },
  brandDot: { color: colors.coral },
  brandDivider: { width: 1, height: 20, marginHorizontal: 15, backgroundColor: '#536053' },
  brandCaption: { color: '#b7c0ae', fontSize: 10, fontWeight: '700', letterSpacing: 1.5 },
  heroCopy: { zIndex: 1, marginTop: 34, marginBottom: 27 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.coral },
  eyebrow: { color: '#d8dfc6', fontSize: 11, fontWeight: '700', letterSpacing: 1.7 },
  heroTitle: { marginTop: 18, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 38, lineHeight: 43, letterSpacing: -1.2 },
  heroDescription: { marginTop: 12, color: '#b4bdb0', fontSize: 14, lineHeight: 19 },
  ticketCard: { zIndex: 1, minHeight: 73, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, borderWidth: 1, borderColor: '#445246', backgroundColor: '#29372f' },
  ticketIcon: { width: 41, height: 41, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  ticketIconText: { color: colors.forest, fontFamily: 'Georgia', fontSize: 19 },
  ticketText: { flex: 1, marginLeft: 12 },
  ticketLabel: { color: '#9da999', fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  ticketTitle: { marginTop: 4, color: '#f0efe7', fontSize: 12, fontWeight: '600' },
  ticketMark: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#3c4d40' },
  ticketMarkText: { color: '#d9e2bf', fontSize: 16 },
  formSection: { flex: 1, paddingHorizontal: 30, paddingTop: 30, paddingBottom: 22 },
  roleSwitch: { flexDirection: 'row', gap: 4, marginBottom: 24, padding: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: '#f1f2ec' },
  roleOption: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  roleOptionActive: { backgroundColor: colors.forestLight },
  roleText: { color: '#5d665a', fontSize: 14, fontWeight: '700' },
  roleTextActive: { color: '#f7f5ed' },
  formHeadingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  formTitle: { color: '#293a30', fontFamily: 'Georgia', fontSize: 27, letterSpacing: -0.6 },
  formSubtitle: { marginTop: 6, color: colors.muted, fontSize: 13 },
  formSeal: { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', borderRadius: 22, backgroundColor: '#edf0e5' },
  formSealText: { color: '#62734f', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  fields: { gap: 17, marginTop: 26 },
  fieldGroup: { gap: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#697364', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  input: { height: 54, paddingHorizontal: 15, borderWidth: 1, borderColor: colors.line, borderRadius: 2, backgroundColor: '#fffefa', color: '#2b382e', fontSize: 14 },
  passwordBox: { height: 54, flexDirection: 'row', alignItems: 'center', paddingLeft: 15, paddingRight: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 2, backgroundColor: '#fffefa' },
  passwordInput: { flex: 1, height: '100%', color: '#2b382e', fontSize: 14 },
  showPassword: { color: '#74816a', fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: '#f8ebe6' },
  errorMark: { width: 19, height: 19, borderRadius: 11, textAlign: 'center', overflow: 'hidden', color: '#fff', backgroundColor: '#b95b43', fontSize: 13, fontWeight: '700' },
  errorText: { flex: 1, color: '#8d4636', fontSize: 12, lineHeight: 15 },
  submitButton: { minHeight: 56, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 22, paddingHorizontal: 18, backgroundColor: colors.forestLight },
  submitPressed: { opacity: 0.86 },
  submitDisabled: { opacity: 0.72 },
  submitText: { color: '#f7f5ed', fontSize: 13, fontWeight: '700', letterSpacing: 0.4 },
  submitArrow: { position: 'absolute', right: 16, color: colors.lime, fontSize: 17 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 24 },
  footerRule: { height: 1, flex: 1, backgroundColor: '#e7e8e1' },
  footerText: { color: '#94998f', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  footerDot: { color: colors.coral },
});
