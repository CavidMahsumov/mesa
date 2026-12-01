import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Alert } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { clearSession, isSessionUsable, readSession } from '@/features/auth/authStorage';
import { getMenu, type MenuCategory, type MenuItem } from '@/features/menu/menuApi';
import { useOrdersLive } from '@/features/orders/OrdersLiveProvider';
import type { CreateOrderResult } from '@/features/orders/ordersApi';
import { apiSend } from '@/lib/api';

const colors = { forest: '#1d2a24', paper: '#f5f5f1', white: '#fbfbf8', coral: '#db6c49', muted: '#858b80', line: '#e3e5dc' };

export default function MenuScreen() {
  const params = useLocalSearchParams<{ tableId: string; tableNumber?: string }>();
  const tableNumber = Array.isArray(params.tableNumber) ? params.tableNumber[0] : params.tableNumber;
  const tableId = Array.isArray(params.tableId) ? params.tableId[0] : params.tableId;
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [brokenImages, setBrokenImages] = useState<string[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  // Yeməyə ofisiantın qeydi ("soğansız") — o yeməyin bütün porsiyalarına aiddir.
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [noteOpenFor, setNoteOpenFor] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { orders, refresh: refreshOrders, serviceChargePercent, setServiceCharge } = useOrdersLive();
  // Bu masada ofisiantın açıq hesabı varsa, yeni yeməklər ona əlavə olunacaq.
  const openOrder = orders.find((order) => order.tableId === tableId) ?? null;
  // Açıq hesab yoxdursa, servis seçimi ilk sifarişlə birlikdə göndərilir; varsa, düymə hesabın özünü dəyişir.
  const [serviceForNewBill, setServiceForNewBill] = useState(false);
  const [serviceBusy, setServiceBusy] = useState(false);
  const serviceOn = openOrder ? openOrder.serviceChargeApplied : serviceForNewBill;
  const servicePercent = openOrder?.serviceChargeApplied ? openOrder.serviceChargePercent : serviceChargePercent;
  const showServiceToggle = serviceChargePercent > 0 || Boolean(openOrder?.serviceChargeApplied);

  const toggleService = async () => {
    if (!openOrder) {
      setServiceForNewBill((value) => !value);
      return;
    }
    setServiceBusy(true);
    try {
      await setServiceCharge(openOrder.id, !openOrder.serviceChargeApplied);
    } catch (reason) {
      Alert.alert('Servis haqqı dəyişmədi', reason instanceof Error ? reason.message : 'Yenidən cəhd et.');
    } finally {
      setServiceBusy(false);
    }
  };

  const loadMenu = useCallback(async () => {
    setError('');
    try {
      const session = await readSession();
      if (!isSessionUsable(session)) {
        await clearSession();
        router.replace('/');
        return;
      }
      const menu = await getMenu(session.accessToken);
      setCategories(menu.categories);
      setItems(menu.items);
    } catch (reason) {
      const status = reason instanceof Error && 'status' in reason ? Number((reason as Error & { status: number }).status) : 0;
      if (status === 401) {
        await clearSession();
        router.replace('/');
        return;
      }
      setError(reason instanceof Error ? reason.message : 'Menyunu yükləmək mümkün olmadı.');
    } finally {
      setLoading(false);
    }
  }, []);

  // İlk yükləmə effektdən sonrakı mikrotapşırıqda başlayır (effektin içində birbaşa setState olmasın).
  useEffect(() => { void Promise.resolve().then(loadMenu); }, [loadMenu]);

  const selectedCategory = categories.find((category) => category.id === selectedCategoryId) ?? null;
  const query = search.trim().toLocaleLowerCase();
  const visibleItems = useMemo(() => {
    if (query) return items.filter((item) => item.name.toLocaleLowerCase().includes(query) || item.description?.toLocaleLowerCase().includes(query));
    if (selectedCategoryId) return items.filter((item) => item.menuCategoryId === selectedCategoryId);
    return [];
  }, [items, query, selectedCategoryId]);
  const cartLines = Object.entries(cart).filter(([, quantity]) => quantity > 0);
  const cartCount = cartLines.reduce((sum, [, quantity]) => sum + quantity, 0);
  const cartTotal = cartLines.reduce((sum, [id, quantity]) => {
    const item = items.find((candidate) => candidate.id === id);
    return sum + (item?.price ?? 0) * quantity;
  }, 0);

  const changeQuantity = (itemId: string, delta: number) => {
    const nextQuantity = (cart[itemId] ?? 0) + delta;
    setCart((current) => {
      const next = { ...current };
      if (nextQuantity <= 0) delete next[itemId];
      else next[itemId] = nextQuantity;
      return next;
    });
    // Yemək səbətdən çıxanda onun qeydi də getməlidir.
    if (nextQuantity <= 0) {
      setItemNotes((current) => {
        const next = { ...current };
        delete next[itemId];
        return next;
      });
      if (noteOpenFor === itemId) setNoteOpenFor(null);
    }
  };

  const submitOrder = async () => {
    if (!tableId || cartLines.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const session = await readSession();
      if (!isSessionUsable(session)) {
        await clearSession();
        router.replace('/');
        return;
      }
      const result = await apiSend<CreateOrderResult>('/api/orders', session.accessToken, 'POST', {
        tableId,
        notes: null,
        items: cartLines.map(([menuItemId, quantity]) => ({ menuItemId, quantity, notes: itemNotes[menuItemId]?.trim() || null })),
        serviceCharge: serviceForNewBill,
      });
      setCart({});
      setItemNotes({});
      setNoteOpenFor(null);
      setServiceForNewBill(false);
      void refreshOrders();
      Alert.alert(
        result.addedToExisting ? `Masa ${tableNumber ?? ''} hesabına əlavə olundu` : 'Sifariş mətbəxə göndərildi',
        result.addedToExisting
          ? `${cartCount} məhsul mətbəxə göndərildi və həmin hesaba yazıldı. Hazır olanda telefon titrəyəcək.`
          : `Sifariş #${result.id.slice(0, 6).toUpperCase()}. Yemək hazır olanda telefon titrəyəcək.`,
        [
          { text: 'Burada qal', style: 'cancel' },
          { text: 'Sifarişlərimə bax', onPress: () => router.push('/orders' as Href) },
        ],
      );
    } catch (reason) {
      const status = reason instanceof Error && 'status' in reason ? Number((reason as Error & { status: number }).status) : 0;
      const message = reason instanceof Error ? reason.message : '';
      if (status === 401) {
        await clearSession();
        router.replace('/');
      } else if (status === 409 && message.includes('xidmət edir')) {
        // Masanı bu arada başqa ofisiant açıb — səbəbi göstərib masalara qaytarırıq.
        Alert.alert(`Masa ${tableNumber ?? ''} məşğuldur`, message, [{ text: 'Masalara qayıt', onPress: () => router.back() }]);
      } else {
        Alert.alert('Sifariş göndərilmədi', message || 'Yenidən cəhd et.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const goBack = () => {
    if (search) { setSearch(''); return; }
    if (selectedCategoryId) { setSelectedCategoryId(null); return; }
    router.back();
  };

  const renderMenuItem = (item: MenuItem) => {
    const categoryName = categories.find((category) => category.id === item.menuCategoryId)?.name;
    const hasImage = Boolean(item.imageUrl) && !brokenImages.includes(item.id);
    return (
      <View key={item.id} style={styles.itemCard}>
        <View style={styles.itemImage}>
          {hasImage ? <Image source={{ uri: item.imageUrl! }} style={styles.image} resizeMode="cover" onError={() => setBrokenImages((current) => [...current, item.id])} /> : <Text style={styles.foodEmoji}>🍽️</Text>}
          <View style={styles.imageStamp}><Text style={styles.imageStampText}>M</Text></View>
        </View>
        <View style={styles.itemContent}>
          <View style={styles.itemTitleRow}><Text style={styles.itemName} numberOfLines={2}>{item.name}</Text><Text style={styles.price}>{item.price.toFixed(2)} ₼</Text></View>
          {query && categoryName ? <Text style={styles.categoryName}>{categoryName}</Text> : null}
          {item.description ? <Text style={styles.description} numberOfLines={2}>{item.description}</Text> : null}
          <View style={styles.availabilityRow}><View style={[styles.availabilityDot, !item.isAvailable && styles.unavailableDot]} /><Text style={[styles.availabilityText, !item.isAvailable && styles.unavailableText]}>{item.isAvailable ? 'Mövcuddur' : 'Hazırda mövcud deyil'}</Text></View>
          <View style={styles.quantityRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.name} sayını azalt`} onPress={() => changeQuantity(item.id, -1)} style={[styles.quantityButton, !cart[item.id] && styles.quantityButtonDisabled]} disabled={!cart[item.id]}><Text style={styles.quantityButtonText}>−</Text></Pressable>
            <Text style={styles.quantityValue}>{cart[item.id] ?? 0}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.name} sifarişə əlavə et`} onPress={() => changeQuantity(item.id, 1)} style={[styles.quantityButton, !item.isAvailable && styles.quantityButtonDisabled]} disabled={!item.isAvailable}><Text style={styles.quantityButtonText}>+</Text></Pressable>
          </View>
          {cart[item.id] ? (noteOpenFor === item.id ? (
            <TextInput
              value={itemNotes[item.id] ?? ''}
              onChangeText={(text) => setItemNotes((current) => ({ ...current, [item.id]: text }))}
              onBlur={() => setNoteOpenFor(null)}
              onSubmitEditing={() => setNoteOpenFor(null)}
              placeholder="Məs: soğansız, az duzlu"
              placeholderTextColor="#969b91"
              maxLength={200}
              autoFocus
              returnKeyType="done"
              style={styles.noteInput}
              accessibilityLabel={`${item.name} üçün qeyd`}
            />
          ) : (
            <Pressable onPress={() => setNoteOpenFor(item.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${item.name} üçün qeyd yaz`}>
              <Text style={itemNotes[item.id]?.trim() ? styles.noteText : styles.noteAdd} numberOfLines={2}>
                {itemNotes[item.id]?.trim() ? `“${itemNotes[item.id].trim()}” · dəyiş` : '+ Qeyd əlavə et'}
              </Text>
            </Pressable>
          )) : null}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={goBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Geri"><Text style={styles.backArrow}>‹</Text></Pressable>
        <View style={styles.brandBlock}><Text style={styles.brand}>mesa<Text style={styles.brandDot}>.</Text></Text><Text style={styles.brandCaption}>ZAL MENYUSU</Text></View>
        {showServiceToggle ? (
          <Pressable
            onPress={() => void toggleService()}
            disabled={serviceBusy}
            accessibilityRole="switch"
            accessibilityState={{ checked: serviceOn, busy: serviceBusy }}
            accessibilityLabel={`Servis haqqı ${servicePercent}%`}
            hitSlop={6}
            style={({ pressed }) => [styles.serviceToggle, serviceOn && styles.serviceToggleOn, (pressed || serviceBusy) && styles.serviceTogglePressed]}
          >
            <View style={[styles.serviceTrack, serviceOn && styles.serviceTrackOn]}><View style={[styles.serviceKnob, serviceOn && styles.serviceKnobOn]} /></View>
            <View>
              <Text style={[styles.serviceLabel, serviceOn && styles.serviceLabelOn]}>SERVİS</Text>
              <Text style={[styles.serviceValue, serviceOn && styles.serviceValueOn]}>{servicePercent}%</Text>
            </View>
          </Pressable>
        ) : null}
        <View style={styles.tableBadge}><Text style={styles.tableBadgeLabel}>MASA</Text><Text style={styles.tableBadgeNumber}>{tableNumber ?? '—'}</Text></View>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.intro}>
          <Text style={styles.eyebrow}>MASA {tableNumber ?? ''} · MENYUYA BAXIŞ</Text>
          <Text style={styles.title}>{query ? 'Axtarış nəticələri' : selectedCategory?.name ?? 'Bu gün nə yeyək?'}</Text>
          <Text style={styles.subtitle}>{query ? `“${search.trim()}” üçün uyğun yeməklər` : selectedCategory?.description || 'Kateqoriyanı seç, sevdiyin yeməklərə bax.'}</Text>
        </View>
        {openOrder ? (
          <View style={styles.openBillBanner} accessibilityRole="summary">
            <View style={styles.openBillMark}><Text style={styles.openBillMarkText}>+</Text></View>
            <View style={styles.openBillBody}>
              <Text style={styles.openBillTitle}>Bu masanın açıq hesabı var · {openOrder.totalAmount.toFixed(2)} ₼</Text>
              <Text style={styles.openBillText}>Seçdiyin yeməklər həmin hesaba əlavə olunacaq — yeni hesab açılmayacaq.</Text>
            </View>
          </View>
        ) : null}
        <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={search} onChangeText={setSearch} placeholder="Yemək adı ilə axtar" placeholderTextColor="#969b91" autoCapitalize="none" returnKeyType="search" style={styles.searchInput} accessibilityLabel="Menyuda yemək axtar" />{search.length > 0 ? <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Axtarışı təmizlə"><Text style={styles.clearSearch}>×</Text></Pressable> : null}</View>

        {loading ? <View style={styles.stateBox}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Menyu yüklənir…</Text></View> : error ? (
          <View style={styles.stateBox}><Text style={styles.emptyTitle}>Menyu açılmadı</Text><Text style={styles.stateText}>{error}</Text><Pressable style={styles.retryButton} onPress={() => { setLoading(true); void loadMenu(); }}><Text style={styles.retryText}>Yenidən yoxla</Text></Pressable></View>
        ) : categories.length === 0 ? <View style={styles.stateBox}><Text style={styles.emptyTitle}>Menyu kateqoriyası yoxdur</Text><Text style={styles.stateText}>Kateqoriyalar əlavə ediləndə burada görünəcək.</Text></View> : query || selectedCategoryId ? (
          <View style={styles.resultsSection}>
            {!query ? <View style={styles.categorySwitchRow}><Text style={styles.sectionLabel}>KATEQORİYA</Text><Pressable onPress={() => setSelectedCategoryId(null)}><Text style={styles.changeCategory}>Kateqoriyalara qayıt</Text></Pressable></View> : <Text style={styles.resultCount}>{visibleItems.length} YEMƏK TAPILDI</Text>}
            {visibleItems.length > 0 ? visibleItems.map(renderMenuItem) : <View style={styles.emptyResults}><Text style={styles.emptyEmoji}>⌕</Text><Text style={styles.emptyTitle}>{query ? 'Uyğun yemək tapılmadı' : 'Bu kateqoriyada yemək yoxdur'}</Text><Text style={styles.stateText}>{query ? 'Başqa adla axtarış et.' : 'Başqa kateqoriyaya bax və ya yemək axtar.'}</Text></View>}
          </View>
        ) : (
          <View style={styles.categoriesSection}>
            <View style={styles.sectionHeading}><Text style={styles.sectionLabel}>KATEQORİYALAR</Text><Text style={styles.sectionCount}>{String(categories.length).padStart(2, '0')}</Text></View>
            <View style={styles.categoryGrid}>{categories.map((category, index) => {
              const count = items.filter((item) => item.menuCategoryId === category.id).length;
              return <Pressable key={category.id} onPress={() => setSelectedCategoryId(category.id)} style={({ pressed }) => [styles.categoryCard, pressed && styles.categoryCardPressed]}>
                <View style={styles.categoryCardTop}><Text style={styles.categoryIndex}>{String(index + 1).padStart(2, '0')}</Text><Text style={styles.categoryArrow}>↗</Text></View>
                <Text style={styles.categoryTitle} numberOfLines={2}>{category.name}</Text>
                <View style={styles.categoryCardBottom}><Text style={styles.categoryMeta}>{count} YEMƏK</Text><View style={styles.categoryMark}><Text style={styles.categoryMarkText}>M</Text></View></View>
              </Pressable>;
            })}</View>
          </View>
        )}
      </ScrollView>
      {cartCount > 0 ? <Pressable accessibilityRole="button" onPress={() => void submitOrder()} disabled={submitting} style={[styles.orderBar, submitting && styles.orderBarDisabled]}><View><Text style={styles.orderBarTitle}>{submitting ? 'GÖNDƏRİLİR…' : `${openOrder ? 'HESABA ƏLAVƏ ET' : 'SİFARİŞİ MƏTBƏXƏ GÖNDƏR'} · ${cartCount} MƏHSUL`}</Text><Text style={styles.orderBarTotal}>{cartTotal.toFixed(2)} ₼{serviceOn ? <Text style={styles.orderBarService}>  + {servicePercent}% servis</Text> : null}</Text></View><Text style={styles.orderBarArrow}>→</Text></Pressable> : null}
      <View style={styles.footer}><View style={styles.footerDot} /><Text style={styles.footerText}>MASA {tableNumber ?? '—'}</Text><View style={styles.footerDivider} /><Text style={styles.footerNote}>{cartCount > 0 ? `${cartCount} MƏHSUL SİFARİŞDƏ` : 'MENYUYA BAXIŞ'}</Text></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  header: { minHeight: 69, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.white },
  backButton: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  backArrow: { marginTop: -4, color: colors.forest, fontFamily: 'Georgia', fontSize: 30 },
  brandBlock: { flex: 1, marginLeft: 13 },
  brand: { color: colors.forest, fontFamily: 'Georgia', fontWeight: '700', fontSize: 22, letterSpacing: -1.5 },
  brandDot: { color: colors.coral },
  brandCaption: { marginTop: 1, color: '#899184', fontSize: 10, fontWeight: '700', letterSpacing: 1.25 },
  serviceToggle: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 9, marginRight: 9, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  serviceToggleOn: { borderColor: '#4f6a36', backgroundColor: '#f1f5e6' },
  serviceTogglePressed: { opacity: 0.7 },
  serviceTrack: { width: 31, height: 18, justifyContent: 'center', paddingHorizontal: 2, borderRadius: 9, backgroundColor: '#d9dbd2' },
  serviceTrackOn: { backgroundColor: '#4f6a36' },
  serviceKnob: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#fff' },
  serviceKnobOn: { alignSelf: 'flex-end' },
  serviceLabel: { color: '#8a9184', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  serviceLabelOn: { color: '#4f6a36' },
  serviceValue: { marginTop: 1, color: colors.forest, fontSize: 14, fontWeight: '700' },
  serviceValueOn: { color: '#3c522a' },
  orderBarService: { color: '#c8d995', fontFamily: undefined, fontSize: 13, fontWeight: '700' },
  tableBadge: { minWidth: 58, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, backgroundColor: colors.forest },
  tableBadgeLabel: { color: '#aebba6', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  tableBadgeNumber: { marginTop: 2, color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 17 },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 31 },
  intro: { paddingTop: 29, paddingBottom: 20 },
  eyebrow: { color: '#78866c', fontSize: 10, fontWeight: '700', letterSpacing: 1.2 },
  title: { marginTop: 11, color: colors.forest, fontFamily: 'Georgia', fontSize: 29, letterSpacing: -0.8 },
  subtitle: { marginTop: 8, color: colors.muted, fontSize: 13, lineHeight: 17 },
  openBillBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 13, padding: 13, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: '#f1f5e6' },
  openBillMark: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: '#4f6a36' },
  openBillMarkText: { color: '#fff', fontSize: 19, fontWeight: '700' },
  openBillBody: { flex: 1 },
  openBillTitle: { color: '#3c522a', fontSize: 14, fontWeight: '700' },
  openBillText: { marginTop: 3, color: '#62704f', fontSize: 12, lineHeight: 15 },
  searchBox: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  searchIcon: { marginRight: 11, color: '#75816d', fontSize: 24 },
  searchInput: { flex: 1, minHeight: 52, color: colors.forest, fontSize: 14 },
  clearSearch: { paddingLeft: 11, color: colors.muted, fontSize: 22 },
  categoriesSection: { marginTop: 28 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingBottom: 11, borderBottomWidth: 1, borderBottomColor: '#dedfd8' },
  sectionLabel: { color: '#78816f', fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  sectionCount: { color: '#979d92', fontSize: 11, fontWeight: '700' },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 11 },
  categoryCard: { width: '48.5%', minHeight: 159, justifyContent: 'space-between', padding: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  categoryCardPressed: { borderColor: colors.forest, backgroundColor: '#eff1e9' },
  categoryCardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  categoryIndex: { color: '#9da395', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  categoryArrow: { color: colors.coral, fontSize: 17 },
  categoryTitle: { marginTop: 18, color: colors.forest, fontFamily: 'Georgia', fontSize: 19, lineHeight: 23 },
  categoryCardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 17 },
  categoryMeta: { color: '#8a9184', fontSize: 10, fontWeight: '700', letterSpacing: 0.9 },
  categoryMark: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#edf0e5' },
  categoryMarkText: { color: '#71805f', fontFamily: 'Georgia', fontSize: 14 },
  resultsSection: { marginTop: 25 },
  categorySwitchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  changeCategory: { color: colors.coral, fontSize: 12, fontWeight: '700' },
  resultCount: { marginBottom: 12, color: '#78816f', fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  itemCard: { minHeight: 125, flexDirection: 'row', marginBottom: 11, padding: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  itemImage: { width: 103, minHeight: 103, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#edf0e8' },
  image: { width: '100%', height: '100%', position: 'absolute' },
  foodEmoji: { fontSize: 31 },
  imageStamp: { position: 'absolute', left: 6, bottom: 6, width: 20, height: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(29,42,36,0.82)' },
  imageStampText: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 11 },
  itemContent: { flex: 1, justifyContent: 'center', paddingLeft: 13, paddingVertical: 4 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 9 },
  itemName: { flex: 1, color: colors.forest, fontFamily: 'Georgia', fontSize: 17, lineHeight: 20 },
  price: { color: '#65744f', fontSize: 13, fontWeight: '700' },
  categoryName: { marginTop: 3, color: colors.coral, fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  description: { marginTop: 6, color: colors.muted, fontSize: 11, lineHeight: 13 },
  availabilityRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  availabilityDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#7f995e' },
  unavailableDot: { backgroundColor: '#c86d54' },
  availabilityText: { color: '#71805f', fontSize: 10 },
  unavailableText: { color: '#b46049' },
  quantityRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 11, marginTop: 9 },
  quantityButton: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest },
  quantityButtonDisabled: { opacity: 0.35 },
  quantityButtonText: { color: colors.white, fontSize: 19, lineHeight: 22 },
  quantityValue: { minWidth: 18, color: colors.forest, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  noteAdd: { alignSelf: 'flex-end', marginTop: 9, color: colors.coral, fontSize: 12, fontWeight: '700' },
  noteText: { marginTop: 9, color: '#a0715f', fontSize: 12, fontStyle: 'italic', textAlign: 'right' },
  noteInput: { minHeight: 40, marginTop: 9, paddingHorizontal: 11, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: '#f7f9f1', color: colors.forest, fontSize: 13 },
  orderBar: { minHeight: 69, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 25, backgroundColor: colors.forest },
  orderBarDisabled: { opacity: 0.65 },
  orderBarTitle: { color: '#e7ebdc', fontSize: 11, fontWeight: '700', letterSpacing: 0.9 },
  orderBarTotal: { marginTop: 4, color: '#fff', fontFamily: 'Georgia', fontSize: 17 },
  orderBarArrow: { color: '#e7ebdc', fontSize: 23 },
  stateBox: { flex: 1, minHeight: 246, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 31 },
  stateText: { marginTop: 9, color: colors.muted, fontSize: 13, lineHeight: 17, textAlign: 'center' },
  emptyResults: { alignItems: 'center', paddingHorizontal: 25, paddingVertical: 45, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  emptyEmoji: { color: '#859274', fontSize: 30 },
  emptyTitle: { marginTop: 10, color: colors.forest, fontFamily: 'Georgia', fontSize: 19, textAlign: 'center' },
  retryButton: { marginTop: 16, paddingHorizontal: 18, paddingVertical: 11, backgroundColor: colors.forest },
  retryText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  footer: { minHeight: 47, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.white },
  footerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#829a5a' },
  footerText: { marginLeft: 8, color: '#68765b', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  footerDivider: { width: 1, height: 13, marginHorizontal: 10, backgroundColor: colors.line },
  footerNote: { color: '#999f94', fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
});
