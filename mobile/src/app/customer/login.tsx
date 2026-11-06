import { useState } from 'react';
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
  type TextInputProps,
} from 'react-native';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { enterAsGuest, loginCustomer, registerCustomer } from '@/features/customer/customerAuthApi';
import { saveCustomerSession } from '@/features/customer/customerSession';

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

type Mode = 'login' | 'register' | 'guest';

const MODES: { value: Mode; label: string }[] = [
  { value: 'login', label: 'Daxil ol' },
  { value: 'register', label: 'Qeydiyyat' },
  { value: 'guest', label: 'Qonaq' },
];

const COPY: Record<Mode, { title: string; subtitle: string; submit: string }> = {
  login: { title: 'Yenidən xoş gəldin.', subtitle: 'Telefon nömrən və şifrənlə daxil ol.', submit: 'Daxil ol' },
  register: { title: 'Hesab yarat.', subtitle: 'Hesabla hər sifarişdən bal qazanırsan, masanı da əvvəlcədən rezerv edə bilərsən.', submit: 'Hesab yarat' },
  guest: { title: 'Qonaq kimi davam et.', subtitle: 'Şifrə lazım deyil. Qonaq kimi sifariş verə bilərsən, amma bal qazanmırsan.', submit: 'Davam et' },
};

export default function CustomerLoginScreen() {
  const [mode, setMode] = useState<Mode>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const needsName = mode !== 'login';
  const needsPassword = mode !== 'guest';
  const copy = COPY[mode];

  const changeMode = (next: Mode) => {
    setMode(next);
    setError('');
  };

  const submit = async () => {
    if (loading) return;
    if ((needsName && (!firstName.trim() || !lastName.trim())) || !phone.trim() || (needsPassword && !password)) {
      setError('Bütün xanaları doldur.');
      return;
    }
    if (mode === 'register' && password.length < 6) {
      setError('Şifrə ən azı 6 simvol olmalıdır.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const name = { firstName: firstName.trim(), lastName: lastName.trim(), phoneNumber: phone.trim() };
      const session = mode === 'login'
        ? await loginCustomer({ phoneNumber: phone.trim(), password })
        : mode === 'register'
          ? await registerCustomer({ ...name, password })
          : await enterAsGuest(name);
      await saveCustomerSession(session);
      router.replace('/customer' as Href);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Giriş alınmadı.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.page}>
            <View style={styles.hero}>
              <View style={styles.heroGlow} />
              <View style={styles.heroTop}>
                <Text style={styles.brand}>mesa<Text style={styles.brandDot}>.</Text></Text>
                <Pressable onPress={() => router.replace('/')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Ofisiant girişinə qayıt">
                  <Text style={styles.staffLink}>Ofisiantam ↗</Text>
                </Pressable>
              </View>
              <Text style={styles.eyebrow}>MÜŞTƏRİ GİRİŞİ</Text>
              <Text style={styles.heroTitle}>Masadan sifariş,{'\n'}bir toxunuşla.</Text>
            </View>

            <View style={styles.form}>
              <View style={styles.segment} accessibilityRole="tablist">
                {MODES.map((item) => {
                  const active = item.value === mode;
                  return (
                    <Pressable
                      key={item.value}
                      onPress={() => changeMode(item.value)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      style={[styles.segmentOption, active && styles.segmentOptionActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.title}>{copy.title}</Text>
              <Text style={styles.subtitle}>{copy.subtitle}</Text>

              <View style={styles.fields}>
                {needsName ? (
                  <View style={styles.nameRow}>
                    <Field label="AD" value={firstName} onChangeText={setFirstName} placeholder="Cavid" autoCapitalize="words" textContentType="givenName" style={styles.nameField} />
                    <Field label="SOYAD" value={lastName} onChangeText={setLastName} placeholder="Məmmədov" autoCapitalize="words" textContentType="familyName" style={styles.nameField} />
                  </View>
                ) : null}
                <Field
                  label="TELEFON NÖMRƏSİ"
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+994 50 123 45 67"
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  returnKeyType={needsPassword ? 'next' : 'go'}
                  onSubmitEditing={needsPassword ? undefined : () => void submit()}
                />
                {needsPassword ? (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.label}>ŞİFRƏ</Text>
                    <View style={styles.passwordBox}>
                      <TextInput
                        value={password}
                        onChangeText={setPassword}
                        placeholder={mode === 'register' ? 'Ən azı 6 simvol' : 'Şifrəni yaz'}
                        placeholderTextColor="#a4a89e"
                        secureTextEntry={!passwordVisible}
                        textContentType={mode === 'register' ? 'newPassword' : 'password'}
                        returnKeyType="go"
                        onSubmitEditing={() => void submit()}
                        style={styles.passwordInput}
                      />
                      <Pressable onPress={() => setPasswordVisible((visible) => !visible)} hitSlop={10} accessibilityRole="button">
                        <Text style={styles.showPassword}>{passwordVisible ? 'GİZLƏ' : 'GÖSTƏR'}</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>

              {error ? (
                <View accessibilityRole="alert" style={styles.errorBox}>
                  <Text style={styles.errorMark}>!</Text>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void submit()}
                disabled={loading}
                accessibilityRole="button"
                style={({ pressed }) => [styles.submit, pressed && !loading && styles.pressed, loading && styles.submitBusy]}
              >
                {loading ? <ActivityIndicator color="#f7f5ed" /> : <Text style={styles.submitText}>{copy.submit}</Text>}
              </Pressable>

              {mode === 'guest' ? (
                <Pressable onPress={() => changeMode('register')} style={styles.hint} accessibilityRole="button">
                  <Text style={styles.hintText}>Bal qazanmaq istəyirsən? <Text style={styles.hintLink}>Hesab yarat</Text></Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, style, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={[styles.fieldGroup, style]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor="#a4a89e" autoCorrect={false} style={styles.input} {...input} />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  pressed: { opacity: 0.86 },
  page: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: colors.card },
  hero: { overflow: 'hidden', paddingHorizontal: 28, paddingTop: 24, paddingBottom: 30, backgroundColor: colors.forest },
  heroGlow: { position: 'absolute', width: 260, height: 260, borderRadius: 140, top: -140, right: -90, borderWidth: 1, borderColor: '#405044', backgroundColor: '#25342b' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: '#f5f3eb', fontFamily: 'Georgia', fontWeight: '700', fontSize: 30, letterSpacing: -2 },
  brandDot: { color: colors.coral },
  staffLink: { color: '#b7c0ae', fontSize: 13, fontWeight: '600' },
  eyebrow: { marginTop: 34, color: '#d8dfc6', fontSize: 11, fontWeight: '700', letterSpacing: 1.6 },
  heroTitle: { marginTop: 12, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 34, lineHeight: 40, letterSpacing: -1 },
  form: { paddingHorizontal: 28, paddingTop: 26, paddingBottom: 28 },
  segment: { flexDirection: 'row', gap: 4, padding: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: '#f1f2ec' },
  segmentOption: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  segmentOptionActive: { backgroundColor: colors.forestLight },
  segmentText: { color: '#5d665a', fontSize: 14, fontWeight: '700' },
  segmentTextActive: { color: '#f7f5ed' },
  title: { marginTop: 26, color: '#293a30', fontFamily: 'Georgia', fontSize: 27, letterSpacing: -0.6 },
  subtitle: { marginTop: 6, color: colors.muted, fontSize: 14, lineHeight: 20 },
  fields: { gap: 16, marginTop: 22 },
  nameRow: { flexDirection: 'row', gap: 12 },
  nameField: { flex: 1 },
  fieldGroup: { gap: 8 },
  label: { color: '#697364', fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  input: { height: 54, paddingHorizontal: 15, borderWidth: 1, borderColor: colors.line, borderRadius: 2, backgroundColor: '#fffefa', color: '#2b382e', fontSize: 16 },
  passwordBox: { height: 54, flexDirection: 'row', alignItems: 'center', paddingLeft: 15, paddingRight: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 2, backgroundColor: '#fffefa' },
  passwordInput: { flex: 1, height: '100%', color: '#2b382e', fontSize: 16 },
  showPassword: { color: '#74816a', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, paddingHorizontal: 12, paddingVertical: 11, backgroundColor: '#f8ebe6' },
  errorMark: { width: 20, height: 20, borderRadius: 10, lineHeight: 20, textAlign: 'center', overflow: 'hidden', color: '#fff', backgroundColor: '#b95b43', fontSize: 12, fontWeight: '700' },
  errorText: { flex: 1, color: '#8d4636', fontSize: 13, lineHeight: 18 },
  submit: { minHeight: 56, alignItems: 'center', justifyContent: 'center', marginTop: 22, backgroundColor: colors.forestLight },
  submitBusy: { opacity: 0.72 },
  submitText: { color: '#f7f5ed', fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
  hint: { alignItems: 'center', marginTop: 18, paddingVertical: 6 },
  hintText: { color: colors.muted, fontSize: 14 },
  hintLink: { color: colors.coral, fontWeight: '700' },
});
