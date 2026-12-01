import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { parseTableQr } from '@/features/customer/customerApi';

const colors = { forest: '#1d2a24', forestLight: '#293a30', paper: '#f5f5f1', lime: '#d9e2bf', coral: '#db6c49', muted: '#7b8276' };

// Masadakı QR-ı oxuyur və həmin masanın menyusunu açır.
export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState('');
  // Kamera eyni QR-ı saniyədə bir neçə dəfə oxuyur — yalnız birincisini qəbul edirik.
  const handled = useRef(false);

  const onScanned = ({ data }: BarcodeScanningResult) => {
    if (handled.current) return;
    const qrToken = parseTableQr(data);
    if (!qrToken) {
      setError('Bu mesa masa QR kodu deyil. Masanın üstündəki QR-ı oxut.');
      return;
    }
    handled.current = true;
    router.replace(`/customer/menu?qr=${encodeURIComponent(qrToken)}` as Href);
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/customer' as Href));

  if (!permission) return <SafeAreaView style={styles.dark} />;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permission} edges={['top', 'bottom']}>
        <Text style={styles.permissionTitle}>Kameraya icazə lazımdır</Text>
        <Text style={styles.permissionText}>Masadakı QR kodu oxumaq üçün mesa kameranı yalnız bu ekranda istifadə edir.</Text>
        {permission.canAskAgain ? (
          <Pressable onPress={() => void requestPermission()} accessibilityRole="button" style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
            <Text style={styles.primaryText}>İcazə ver</Text>
          </Pressable>
        ) : (
          <Text style={styles.permissionText}>İcazə əvvəl rədd edilib. Telefonun Ayarlar → mesa bölməsindən kameranı aç.</Text>
        )}
        <Pressable onPress={close} accessibilityRole="button" style={styles.secondary}>
          <Text style={styles.secondaryText}>Geri</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.dark}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Bağla" hitSlop={12} style={styles.closeButton}>
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>
        <View style={styles.frameWrap} pointerEvents="none">
          <View style={styles.frame} />
        </View>
        <View style={styles.hintBox}>
          <Text style={styles.hintTitle}>Masadakı QR kodu çərçivəyə sal</Text>
          {error ? <Text style={styles.hintError}>{error}</Text> : <Text style={styles.hintText}>Kod oxunan kimi menyu açılacaq.</Text>}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  dark: { flex: 1, backgroundColor: '#000' },
  pressed: { opacity: 0.86 },
  overlay: { flex: 1, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 18, paddingTop: 8 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)' },
  closeText: { color: '#fff', fontSize: 28, lineHeight: 30 },
  frameWrap: { alignItems: 'center' },
  frame: { width: 250, height: 250, borderWidth: 3, borderColor: colors.lime, borderRadius: 18 },
  hintBox: { margin: 18, padding: 16, backgroundColor: 'rgba(29,42,36,0.92)' },
  hintTitle: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 19 },
  hintText: { marginTop: 4, color: '#b4bdb0', fontSize: 14 },
  hintError: { marginTop: 4, color: '#f0a48a', fontSize: 14, fontWeight: '600' },
  permission: { flex: 1, justifyContent: 'center', gap: 14, paddingHorizontal: 28, backgroundColor: colors.paper },
  permissionTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 26 },
  permissionText: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  primary: { minHeight: 54, alignItems: 'center', justifyContent: 'center', marginTop: 8, backgroundColor: colors.forestLight },
  primaryText: { color: '#f7f5ed', fontSize: 15, fontWeight: '700' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#5d665a', fontSize: 15, fontWeight: '700' },
});
