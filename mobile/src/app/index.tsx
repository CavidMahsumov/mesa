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
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { login } from '@/features/auth/authApi';
import { readSession, saveSession } from '@/features/auth/authStorage';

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
    readSession().then((session) => {
      if (active && session && new Date(session.expiresAt).getTime() > Date.now()) {
        router.replace('/tables');
      }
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
  hero: { minHeight: 334, justifyContent: 'space-between', overflow: 'hidden', paddingHorizontal: 27, paddingTop: 22, paddingBottom: 22, backgroundColor: colors.forest },
  heroGlow: { position: 'absolute', width: 250, height: 250, borderRadius: 140, top: -130, right: -80, borderWidth: 1, borderColor: '#405044', backgroundColor: '#25342b' },
  brandRow: { zIndex: 1, flexDirection: 'row', alignItems: 'center' },
  brand: { color: '#f5f3eb', fontFamily: 'Georgia', fontWeight: '700', fontSize: 30, letterSpacing: -2 },
  brandDot: { color: colors.coral },
  brandDivider: { width: 1, height: 18, marginHorizontal: 13, backgroundColor: '#536053' },
  brandCaption: { color: '#b7c0ae', fontSize: 8, fontWeight: '700', letterSpacing: 1.5 },
  heroCopy: { zIndex: 1, marginTop: 30, marginBottom: 24 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrowDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: colors.coral },
  eyebrow: { color: '#d8dfc6', fontSize: 9, fontWeight: '700', letterSpacing: 1.7 },
  heroTitle: { marginTop: 16, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 38, lineHeight: 43, letterSpacing: -1.2 },
  heroDescription: { marginTop: 11, color: '#b4bdb0', fontSize: 12, lineHeight: 19 },
  ticketCard: { zIndex: 1, minHeight: 65, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: '#445246', backgroundColor: '#29372f' },
  ticketIcon: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  ticketIconText: { color: colors.forest, fontFamily: 'Georgia', fontSize: 18 },
  ticketText: { flex: 1, marginLeft: 11 },
  ticketLabel: { color: '#9da999', fontSize: 7, fontWeight: '700', letterSpacing: 1.2 },
  ticketTitle: { marginTop: 4, color: '#f0efe7', fontSize: 10, fontWeight: '600' },
  ticketMark: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#3c4d40' },
  ticketMarkText: { color: '#d9e2bf', fontSize: 15 },
  formSection: { flex: 1, paddingHorizontal: 27, paddingTop: 27, paddingBottom: 20 },
  formHeadingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  formTitle: { color: '#293a30', fontFamily: 'Georgia', fontSize: 27, letterSpacing: -0.6 },
  formSubtitle: { marginTop: 5, color: colors.muted, fontSize: 11 },
  formSeal: { width: 34, height: 34, justifyContent: 'center', alignItems: 'center', borderRadius: 20, backgroundColor: '#edf0e5' },
  formSealText: { color: '#62734f', fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  fields: { gap: 15, marginTop: 23 },
  fieldGroup: { gap: 7 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#697364', fontSize: 8, fontWeight: '700', letterSpacing: 1.1 },
  input: { height: 48, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 2, backgroundColor: '#fffefa', color: '#2b382e', fontSize: 12 },
  passwordBox: { height: 48, flexDirection: 'row', alignItems: 'center', paddingLeft: 13, paddingRight: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 2, backgroundColor: '#fffefa' },
  passwordInput: { flex: 1, height: '100%', color: '#2b382e', fontSize: 12 },
  showPassword: { color: '#74816a', fontSize: 8, fontWeight: '700', letterSpacing: 0.7 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 14, paddingHorizontal: 11, paddingVertical: 10, backgroundColor: '#f8ebe6' },
  errorMark: { width: 17, height: 17, borderRadius: 10, textAlign: 'center', overflow: 'hidden', color: '#fff', backgroundColor: '#b95b43', fontSize: 11, fontWeight: '700' },
  errorText: { flex: 1, color: '#8d4636', fontSize: 10, lineHeight: 15 },
  submitButton: { minHeight: 50, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 20, paddingHorizontal: 16, backgroundColor: colors.forestLight },
  submitPressed: { opacity: 0.86 },
  submitDisabled: { opacity: 0.72 },
  submitText: { color: '#f7f5ed', fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  submitArrow: { position: 'absolute', right: 16, color: colors.lime, fontSize: 16 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 21 },
  footerRule: { height: 1, flex: 1, backgroundColor: '#e7e8e1' },
  footerText: { color: '#94998f', fontSize: 7, fontWeight: '700', letterSpacing: 1 },
  footerDot: { color: colors.coral },
});
