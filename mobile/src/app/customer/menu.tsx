import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomerApiError, getMenuByQr, getRestaurantPoints, placeCustomerOrder, type CustomerMenu, type RestaurantPoints } from '@/features/customer/customerApi';
import { saveCurrentTable } from '@/features/customer/currentTable';
import { readCustomerSession } from '@/features/customer/customerSession';

const colors = { forest: '#1d2a24', forestLight: '#293a30', paper: '#f5f5f1', card: '#fbfbf8', lime: '#d9e2bf', coral: '#db6c49', muted: '#7b8276', line: '#e3e5dc' };
const money = (value: number) => `${value.toFixed(2)} ₼`;
const MAX_QUANTITY = 20;

type CartLine = { quantity: number; notes: string };

// QR ilə açılan menyu: müştəri yemək seçir və sifarişi birbaşa mətbəxə göndərir.
export default function CustomerMenuScreen() {
  const { qr } = useLocalSearchParams<{ qr?: string }>();
  const qrToken = typeof qr === 'string' ? qr : '';
  const [menu, setMenu] = useState<CustomerMenu | null>(null);
  const [error, setError] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  // Balla alınan hədiyyələr ayrıca sayılır: yeməyin id-si → say.
  const [gifts, setGifts] = useState<Record<string, number>>({});
  const [noteOpenFor, setNoteOpenFor] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [points, setPoints] = useState<(RestaurantPoints & { isGuest: boolean }) | null>(null);

  const handleError = useCallback((reason: unknown) => {
    if (reason instanceof CustomerApiError && reason.status === 401) {
      router.replace('/customer/login' as Href);
      return;
    }
    setError(reason instanceof Error ? reason.message : 'Menyu yüklənmədi.');
  }, []);

  useEffect(() => {
    if (!qrToken) return;
    let active = true;
    getMenuByQr(qrToken)
      .then((result) => {
        if (!active) return;
        setMenu(result);
        void saveCurrentTable({ qrToken, tableNumber: result.table.tableNumber, restaurantName: result.table.restaurantName });
        // Bal məlumatı köməkçidir: alınmasa, menyu yenə işləyir.
        Promise.all([getRestaurantPoints(result.table.restaurantId), readCustomerSession()])
          .then(([info, session]) => { if (active) setPoints({ ...info, isGuest: session?.isGuest ?? true }); })
          .catch(() => undefined);
      })
      .catch((reason) => { if (active) handleError(reason); });
    return () => { active = false; };
  }, [qrToken, handleError]);

  // Yalnız içində yemək olan kateqoriyalar göstərilir.
  const categories = useMemo(
    () => (menu?.categories ?? []).filter((category) => menu?.items.some((item) => item.menuCategoryId === category.id)),
    [menu],
  );
  const activeCategoryId = categoryId ?? categories[0]?.id ?? null;
  const visibleItems = (menu?.items ?? []).filter((item) => item.menuCategoryId === activeCategoryId);

  const cartLines = Object.entries(cart).filter(([, line]) => line.quantity > 0);
  const portions = cartLines.reduce((sum, [, line]) => sum + line.quantity, 0);
  const total = cartLines.reduce((sum, [id, line]) => sum + (menu?.items.find((item) => item.id === id)?.price ?? 0) * line.quantity, 0);

  const giftLines = Object.entries(gifts).filter(([, quantity]) => quantity > 0);
  const giftPortions = giftLines.reduce((sum, [, quantity]) => sum + quantity, 0);
  const giftCost = giftLines.reduce((sum, [id, quantity]) => sum + (menu?.items.find((item) => item.id === id)?.rewardPoints ?? 0) * quantity, 0);
  const canRedeem = Boolean(points?.pointsEnabled && !points.isGuest);
  const pointsLeft = (points?.points ?? 0) - giftCost;

  const changeGift = (itemId: string, delta: number) =>
    setGifts((current) => ({ ...current, [itemId]: Math.max(0, Math.min(MAX_QUANTITY, (current[itemId] ?? 0) + delta)) }));

  const changeQuantity = (itemId: string, delta: number) => {
    setCart((current) => {
      const line = current[itemId] ?? { quantity: 0, notes: '' };
      const quantity = Math.max(0, Math.min(MAX_QUANTITY, line.quantity + delta));
      if (quantity === 0) {
        const next = { ...current };
        delete next[itemId];
        return next;
      }
      return { ...current, [itemId]: { ...line, quantity } };
    });
    if (delta < 0 && (cart[itemId]?.quantity ?? 0) <= 1 && noteOpenFor === itemId) setNoteOpenFor(null);
  };

  const changeNote = (itemId: string, notes: string) =>
    setCart((current) => current[itemId] ? { ...current, [itemId]: { ...current[itemId], notes } } : current);

  const submit = async () => {
    if (sending || portions + giftPortions === 0) return;
    setSending(true);
    try {
      await placeCustomerOrder(qrToken, [
        ...cartLines.map(([menuItemId, line]) => ({ menuItemId, quantity: line.quantity, notes: line.notes.trim() || null })),
        ...giftLines.map(([menuItemId, quantity]) => ({ menuItemId, quantity, notes: null, redeem: true })),
      ]);
      setCart({});
      setGifts({});
      router.replace(`/customer/order?qr=${encodeURIComponent(qrToken)}` as Href);
    } catch (reason) {
      if (reason instanceof CustomerApiError && reason.status === 401) {
        router.replace('/customer/login' as Href);
        return;
      }
      Alert.alert('Sifariş göndərilmədi', reason instanceof Error ? reason.message : 'Yenidən cəhd et.');
    } finally {
      setSending(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/customer' as Href));

  if (!qrToken || error) {
    return (
      <SafeAreaView style={styles.center} edges={['top', 'bottom']}>
        <Text style={styles.stateTitle}>Menyu açılmadı</Text>
        <Text style={styles.stateText}>{error || 'QR kod tapılmadı. Masadakı QR-ı yenidən oxut.'}</Text>
        <Pressable onPress={() => router.replace('/customer/scan' as Href)} accessibilityRole="button" style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
          <Text style={styles.primaryText}>QR-ı yenidən oxut</Text>
        </Pressable>
        <Pressable onPress={back} accessibilityRole="button" style={styles.linkButton}><Text style={styles.linkText}>Geri</Text></Pressable>
      </SafeAreaView>
    );
  }

  if (!menu) {
    return (
      <SafeAreaView style={styles.center} edges={['top', 'bottom']}>
        <ActivityIndicator color="#64764f" />
        <Text style={styles.stateText}>Menyu yüklənir…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Geri" style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.headerBody}>
          <Text style={styles.restaurant} numberOfLines={1}>{menu.table.restaurantName}</Text>
          <Text style={styles.tableLabel}>MASA {menu.table.tableNumber}</Text>
        </View>
        <Pressable onPress={() => router.push(`/customer/order?qr=${encodeURIComponent(qrToken)}` as Href)} accessibilityRole="button" style={styles.myOrder}>
          <Text style={styles.myOrderText}>Sifarişim</Text>
        </Pressable>
      </View>

      {points?.pointsEnabled ? (
        <View style={styles.pointsBar}>
          <Text style={styles.pointsText}>
            {points.isGuest
              ? `Qonaq kimi bal qazanmırsan. Qeydiyyatdan keçsən, bu hesabdan +${points.pointsPerOrder} bal yazılacaq.`
              : `★ ${pointsLeft} bal${giftCost > 0 ? ` (${giftCost} bal hədiyyəyə)` : ''} · hesab bağlananda +${points.pointsPerOrder} bal qazanacaqsan`}
          </Text>
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips}>
        {categories.map((category) => {
          const active = category.id === activeCategoryId;
          return (
            <Pressable key={category.id} onPress={() => setCategoryId(category.id)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={[styles.chip, active && styles.chipActive]}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{category.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
        {categories.length === 0 ? (
          <Text style={styles.stateText}>Bu restoranın menyusu hələ boşdur.</Text>
        ) : visibleItems.map((item) => {
          const line = cart[item.id];
          const quantity = line?.quantity ?? 0;
          const giftQuantity = gifts[item.id] ?? 0;
          const rewardPoints = item.rewardPoints ?? 0;
          return (
            <View key={item.id} style={[styles.item, quantity + giftQuantity > 0 && styles.itemSelected]}>
              <View style={styles.itemTop}>
                <View style={styles.itemBody}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  {item.description ? <Text style={styles.itemDescription} numberOfLines={2}>{item.description}</Text> : null}
                  <Text style={styles.itemPrice}>{money(item.price)}</Text>
                </View>
                {quantity === 0 ? (
                  <Pressable onPress={() => changeQuantity(item.id, 1)} accessibilityRole="button" accessibilityLabel={`${item.name} əlavə et`} style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
                    <Text style={styles.addButtonText}>+</Text>
                  </Pressable>
                ) : (
                  <View style={styles.stepper}>
                    <Pressable onPress={() => changeQuantity(item.id, -1)} accessibilityRole="button" accessibilityLabel={`${item.name} azalt`} hitSlop={6} style={styles.stepButton}><Text style={styles.stepText}>−</Text></Pressable>
                    <Text style={styles.stepValue}>{quantity}</Text>
                    <Pressable onPress={() => changeQuantity(item.id, 1)} accessibilityRole="button" accessibilityLabel={`${item.name} artır`} hitSlop={6} style={styles.stepButton}><Text style={styles.stepText}>+</Text></Pressable>
                  </View>
                )}
              </View>
              {canRedeem && rewardPoints > 0 ? (
                <View style={styles.giftRow}>
                  <Text style={[styles.giftText, giftQuantity === 0 && pointsLeft < rewardPoints && styles.giftTextOff]}>
                    {giftQuantity > 0 ? `★ ${giftQuantity} hədiyyə · ${rewardPoints * giftQuantity} bal` : pointsLeft >= rewardPoints ? `★ ${rewardPoints} balla pulsuz al` : `★ ${rewardPoints} bal · ${rewardPoints - pointsLeft} bal çatmır`}
                  </Text>
                  {giftQuantity > 0 ? (
                    <Pressable onPress={() => changeGift(item.id, -1)} accessibilityRole="button" accessibilityLabel={`${item.name} hədiyyəsini azalt`} hitSlop={6} style={styles.giftButton}><Text style={styles.giftButtonText}>−</Text></Pressable>
                  ) : null}
                  {pointsLeft >= rewardPoints ? (
                    <Pressable onPress={() => changeGift(item.id, 1)} accessibilityRole="button" accessibilityLabel={`${item.name} ${rewardPoints} balla al`} hitSlop={6} style={styles.giftButton}><Text style={styles.giftButtonText}>+</Text></Pressable>
                  ) : null}
                </View>
              ) : null}
              {quantity > 0 ? (
                noteOpenFor === item.id ? (
                  <TextInput
                    value={line?.notes ?? ''}
                    onChangeText={(text) => changeNote(item.id, text)}
                    placeholder="Məsələn: az duzlu, soğansız"
                    placeholderTextColor="#a4a89e"
                    maxLength={200}
                    autoFocus
                    style={styles.noteInput}
                  />
                ) : (
                  <Pressable onPress={() => setNoteOpenFor(item.id)} accessibilityRole="button" style={styles.noteAdd}>
                    <Text style={styles.noteAddText}>{line?.notes ? `“${line.notes}”` : '+ Qeyd əlavə et'}</Text>
                  </Pressable>
                )
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerBody}>
          <Text style={styles.footerLabel}>{portions + giftPortions > 0 ? `${portions + giftPortions} PORSİYA${giftCost > 0 ? ` · ★ ${giftCost} BAL` : ''}` : 'SƏBƏT BOŞDUR'}</Text>
          <Text style={styles.footerTotal}>{money(total)}</Text>
        </View>
        <Pressable onPress={() => void submit()} disabled={portions + giftPortions === 0 || sending} accessibilityRole="button" style={({ pressed }) => [styles.orderButton, (portions + giftPortions === 0 || sending) && styles.orderDisabled, pressed && styles.pressed]}>
          {sending ? <ActivityIndicator color="#f7f5ed" /> : <Text style={styles.orderText}>Sifariş ver</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  pressed: { opacity: 0.86 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 28, backgroundColor: colors.paper },
  stateTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 24, textAlign: 'center' },
  stateText: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  primary: { minHeight: 52, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: 8, backgroundColor: colors.forestLight },
  primaryText: { color: '#f7f5ed', fontSize: 15, fontWeight: '700' },
  linkButton: { paddingVertical: 10 },
  linkText: { color: '#5d665a', fontSize: 15, fontWeight: '700' },
  header: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  backArrow: { marginTop: -4, color: colors.forest, fontFamily: 'Georgia', fontSize: 30 },
  headerBody: { flex: 1 },
  restaurant: { color: colors.forest, fontFamily: 'Georgia', fontSize: 20 },
  tableLabel: { marginTop: 2, color: '#849077', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  myOrder: { paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#edf0e5' },
  myOrderText: { color: '#3f5530', fontSize: 13, fontWeight: '700' },
  pointsBar: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#fcf4e6', borderBottomWidth: 1, borderBottomColor: '#efe2c5' },
  pointsText: { color: '#7a5a24', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  chipsScroll: { flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  chipActive: { borderColor: colors.forest, backgroundColor: colors.forest },
  chipText: { color: '#4d5c44', fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: '#f7f5ed' },
  list: { flex: 1 },
  listContent: { gap: 10, paddingHorizontal: 16, paddingBottom: 20 },
  item: { gap: 10, padding: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  itemSelected: { borderColor: '#b7c79a', backgroundColor: '#f6f8ef' },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemBody: { flex: 1 },
  itemName: { color: colors.forest, fontSize: 16, fontWeight: '700' },
  itemDescription: { marginTop: 3, color: colors.muted, fontSize: 13, lineHeight: 18 },
  itemPrice: { marginTop: 6, color: '#4f6a36', fontSize: 15, fontWeight: '700' },
  addButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forestLight },
  addButtonText: { color: '#f7f5ed', fontSize: 24, lineHeight: 26 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: '#fff' },
  stepButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.forest, fontSize: 22, fontWeight: '700' },
  stepValue: { minWidth: 24, color: colors.forest, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  giftRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, backgroundColor: '#fcf4e6' },
  giftText: { flex: 1, color: '#7a5a24', fontSize: 14, fontWeight: '700' },
  giftTextOff: { color: '#a89a7e', fontWeight: '600' },
  giftButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#d9b25f' },
  giftButtonText: { color: colors.forest, fontSize: 22, fontWeight: '700' },
  noteAdd: { alignSelf: 'flex-start', paddingVertical: 2 },
  noteAddText: { color: '#a0715f', fontSize: 13, fontWeight: '600' },
  noteInput: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fffefa', color: '#2b382e', fontSize: 15 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card },
  footerBody: { flex: 1 },
  footerLabel: { color: '#849077', fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  footerTotal: { marginTop: 2, color: colors.forest, fontFamily: 'Georgia', fontSize: 22 },
  orderButton: { minHeight: 54, minWidth: 150, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, backgroundColor: colors.coral },
  orderDisabled: { backgroundColor: '#c9b9b0' },
  orderText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
