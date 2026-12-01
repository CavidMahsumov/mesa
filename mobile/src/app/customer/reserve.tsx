import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomerApiError } from '@/features/customer/customerApi';
import {
  createReservation, dayLabel, fullDateLabel, getAvailableTables, getReservableRestaurants, getRestaurantMenu, timeLabel, weekdayLabel,
  type CustomerReservation, type ReservableRestaurant, type ReservableTable, type RestaurantMenu, type TableAvailability,
} from '@/features/customer/reservationsApi';

const colors = { forest: '#1d2a24', forestLight: '#293a30', paper: '#f5f5f1', card: '#fbfbf8', lime: '#d9e2bf', coral: '#db6c49', muted: '#7b8276', line: '#e3e5dc' };
const money = (value: number) => `${value.toFixed(2)} ₼`;
const round2 = (value: number) => Math.round(value * 100) / 100;

const DAYS_AHEAD = 30;
const FIRST_HOUR = 10;
const LAST_HOUR = 23;
const MIN_NOTICE_MS = 20 * 60000;
const MAX_PARTY = 20;
const MAX_QUANTITY = 20;

type Step = 'restaurant' | 'time' | 'table' | 'dishes' | 'pay' | 'done';
const STEP_TITLES: Record<Step, string> = {
  restaurant: 'Restoran seç',
  time: 'Nə vaxt, neçə nəfər?',
  table: 'Masa seç',
  dishes: 'Yemək seç (istəyə görə)',
  pay: 'Ödəniş və təsdiq',
  done: 'Rezerv təsdiqləndi',
};
const PREVIOUS: Partial<Record<Step, Step>> = { time: 'restaurant', table: 'time', dishes: 'table', pay: 'dishes' };

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime();

function slotsOf(day: Date, now: number) {
  const slots: Date[] = [];
  for (let minutes = FIRST_HOUR * 60; minutes <= LAST_HOUR * 60 + 30; minutes += 30) {
    const slot = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
    if (slot.getTime() >= now + MIN_NOTICE_MS) slots.push(slot);
  }
  return slots;
}

// Evdən masa rezervi: restoran → vaxt və nəfər → masa → (istəyə görə) yemək → ödəniş.
export default function ReserveScreen() {
  const [step, setStep] = useState<Step>('restaurant');
  const [restaurants, setRestaurants] = useState<ReservableRestaurant[] | null>(null);
  const [restaurant, setRestaurant] = useState<ReservableRestaurant | null>(null);
  const [now] = useState(() => Date.now());
  const days = useMemo(() => {
    const today = startOfDay(new Date(now));
    return Array.from({ length: DAYS_AHEAD }, (_, index) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + index))
      .filter((day) => slotsOf(day, now).length > 0);
  }, [now]);
  const [day, setDay] = useState(() => days[0]);
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [partySize, setPartySize] = useState(2);
  const [availability, setAvailability] = useState<TableAvailability | null>(null);
  const [table, setTable] = useState<ReservableTable | null>(null);
  const [menu, setMenu] = useState<RestaurantMenu | null>(null);
  const [menuFailed, setMenuFailed] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CustomerReservation | null>(null);

  const handleError = useCallback((reason: unknown, fallback: string) => {
    if (reason instanceof CustomerApiError && reason.status === 401) {
      router.replace('/customer/login' as Href);
      return;
    }
    setError(reason instanceof Error ? reason.message : fallback);
  }, []);

  useEffect(() => {
    let active = true;
    getReservableRestaurants()
      .then((result) => { if (active) setRestaurants(result); })
      .catch((reason) => { if (active) { setRestaurants([]); handleError(reason, 'Restoranlar yüklənmədi.'); } });
    return () => { active = false; };
  }, [handleError]);

  const cartLines = Object.entries(cart).filter(([, quantity]) => quantity > 0);
  const portions = cartLines.reduce((sum, [, quantity]) => sum + quantity, 0);
  const itemsTotal = cartLines.reduce((sum, [id, quantity]) => sum + (menu?.items.find((item) => item.id === id)?.price ?? 0) * quantity, 0);
  const amount = !restaurant ? 0 : portions > 0 ? round2(itemsTotal * restaurant.prepayPercent / 100) : restaurant.deposit;
  const freeCancelUntil = restaurant && startsAt ? new Date(startsAt.getTime() - restaurant.freeCancelHours * 3600000) : null;
  const canCancelFree = Boolean(freeCancelUntil && freeCancelUntil.getTime() > now);

  const go = (next: Step) => {
    setError('');
    setStep(next);
  };
  const back = () => {
    const previous = PREVIOUS[step];
    if (previous && !(previous === 'restaurant' && restaurants?.length === 1)) go(previous);
    else if (router.canGoBack()) router.back();
    else router.replace('/customer' as Href);
  };

  const chooseRestaurant = (next: ReservableRestaurant) => {
    if (next.id !== restaurant?.id) {
      setCart({});
      setMenu(null);
      setCategoryId(null);
    }
    setRestaurant(next);
    go('time');
  };

  const findTables = async () => {
    if (!restaurant || !startsAt || busy) return;
    setBusy(true);
    setError('');
    try {
      setAvailability(await getAvailableTables(restaurant.id, startsAt, partySize));
      setTable(null);
      go('table');
    } catch (reason) {
      handleError(reason, 'Masalar yüklənmədi.');
    } finally {
      setBusy(false);
    }
  };

  const chooseTable = (next: ReservableTable) => {
    setTable(next);
    go('dishes');
    if (menu || !restaurant) return;
    setMenuFailed(false);
    getRestaurantMenu(restaurant.id).then(setMenu).catch(() => setMenuFailed(true));
  };

  const changeQuantity = (itemId: string, delta: number) =>
    setCart((current) => ({ ...current, [itemId]: Math.max(0, Math.min(MAX_QUANTITY, (current[itemId] ?? 0) + delta)) }));

  const pay = async () => {
    if (!restaurant || !table || !startsAt || busy) return;
    setBusy(true);
    setError('');
    try {
      setCreated(await createReservation({
        restaurantId: restaurant.id,
        tableId: table.id,
        startsAt: startsAt.toISOString(),
        partySize,
        notes: notes.trim() || null,
        items: cartLines.map(([menuItemId, quantity]) => ({ menuItemId, quantity, notes: null })),
        expectedAmount: amount,
      }));
      setStep('done');
    } catch (reason) {
      handleError(reason, 'Rezerv alınmadı. Yenidən cəhd et.');
    } finally {
      setBusy(false);
    }
  };

  const categories = (menu?.categories ?? []).filter((category) => menu?.items.some((item) => item.menuCategoryId === category.id));
  const activeCategoryId = categoryId ?? categories[0]?.id ?? null;
  const stepIndex = ['restaurant', 'time', 'table', 'dishes', 'pay'].indexOf(step);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        {step !== 'done' ? <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Geri" style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable> : null}
        <View style={styles.headerBody}>
          <Text style={styles.headerTitle} numberOfLines={1}>{STEP_TITLES[step]}</Text>
          {restaurant && step !== 'restaurant' ? <Text style={styles.headerMeta} numberOfLines={1}>{restaurant.name}{startsAt && step !== 'time' ? ` · ${fullDateLabel(startsAt)}` : ''}</Text> : null}
        </View>
      </View>
      {stepIndex >= 0 ? (
        <View style={styles.progress} accessibilityLabel={`Addım ${stepIndex + 1} / 5`}>
          {[0, 1, 2, 3, 4].map((index) => <View key={index} style={[styles.progressBar, index <= stepIndex && styles.progressBarOn]} />)}
        </View>
      ) : null}

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView key={step} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step === 'restaurant' ? (
            restaurants === null ? (
              <View style={styles.state}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Restoranlar yüklənir…</Text></View>
            ) : restaurants.length === 0 ? (
              <View style={styles.state}><Text style={styles.stateTitle}>Hələ restoran yoxdur</Text><Text style={styles.stateText}>Onlayn rezerv qəbul edən restoran tapılmadı. Bir az sonra yenidən yoxla.</Text></View>
            ) : restaurants.map((item) => (
              <Pressable key={item.id} onPress={() => chooseRestaurant(item)} accessibilityRole="button" style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                <View style={styles.optionBody}>
                  <Text style={styles.optionTitle}>{item.name}</Text>
                  <Text style={styles.optionText}>
                    {item.deposit > 0 ? `Depozit ${money(item.deposit)}` : 'Depozit yoxdur'} · {item.freeCancelHours > 0 ? `${item.freeCancelHours} saat əvvələ qədər pulsuz ləğv` : 'istənilən vaxt pulsuz ləğv'}
                  </Text>
                </View>
                <Text style={styles.optionArrow}>→</Text>
              </Pressable>
            ))
          ) : null}

          {step === 'time' ? (
            <>
              <Text style={styles.label}>GÜN</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {days.map((item, index) => {
                  const active = sameDay(item, day);
                  return (
                    <Pressable key={item.getTime()} onPress={() => { setDay(item); setStartsAt(null); }} accessibilityRole="button" accessibilityState={{ selected: active }} style={[styles.dayChip, active && styles.chipActive]}>
                      <Text style={[styles.dayChipTop, active && styles.chipTextActive]}>{sameDay(item, new Date(now)) ? 'bu gün' : index === 1 && sameDay(days[0], new Date(now)) ? 'sabah' : weekdayLabel(item)}</Text>
                      <Text style={[styles.dayChipDate, active && styles.chipTextActive]}>{dayLabel(item)}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Text style={styles.label}>SAAT</Text>
              <View style={styles.slots}>
                {slotsOf(day, now).map((slot) => {
                  const active = startsAt?.getTime() === slot.getTime();
                  return (
                    <Pressable key={slot.getTime()} onPress={() => setStartsAt(slot)} accessibilityRole="button" accessibilityState={{ selected: active }} style={[styles.slot, active && styles.chipActive]}>
                      <Text style={[styles.slotText, active && styles.chipTextActive]}>{timeLabel(slot)}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>NEÇƏ NƏFƏR</Text>
              <View style={styles.partyRow}>
                <Pressable onPress={() => setPartySize((value) => Math.max(1, value - 1))} accessibilityRole="button" accessibilityLabel="Nəfər azalt" style={styles.partyButton}><Text style={styles.partyButtonText}>−</Text></Pressable>
                <Text style={styles.partyValue}>{partySize} nəfər</Text>
                <Pressable onPress={() => setPartySize((value) => Math.min(MAX_PARTY, value + 1))} accessibilityRole="button" accessibilityLabel="Nəfər artır" style={styles.partyButton}><Text style={styles.partyButtonText}>+</Text></Pressable>
              </View>
            </>
          ) : null}

          {step === 'table' && availability ? (
            availability.tables.length === 0 ? (
              <View style={styles.state}>
                <Text style={styles.stateTitle}>Boş masa yoxdur</Text>
                <Text style={styles.stateText}>Bu vaxt {partySize} nəfərlik uyğun masa qalmayıb. Başqa saat və ya gün seç.</Text>
                <Pressable onPress={() => go('time')} accessibilityRole="button" style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}><Text style={styles.secondaryText}>Vaxtı dəyiş</Text></Pressable>
              </View>
            ) : (
              <>
                {!availability.exact ? <View style={styles.notice}><Text style={styles.noticeText}>Tam {partySize} nəfərlik boş masa yoxdur. Sənə uyğun daha böyük masaları göstəririk.</Text></View> : null}
                {availability.tables.map((item) => (
                  <Pressable key={item.id} onPress={() => chooseTable(item)} accessibilityRole="button" accessibilityLabel={`Masa ${item.number}, ${item.capacity} nəfərlik`} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                    <View style={styles.tableBadge}><Text style={styles.tableBadgeLabel}>MASA</Text><Text style={styles.tableBadgeNumber}>{item.number}</Text></View>
                    <View style={styles.optionBody}><Text style={styles.optionTitle}>{item.capacity} nəfərlik masa</Text><Text style={styles.optionText}>{restaurant ? `${restaurant.durationMinutes / 60 >= 1 ? `${round2(restaurant.durationMinutes / 60)} saat` : `${restaurant.durationMinutes} dəq`} sənin üçün tutulur` : ''}</Text></View>
                    <Text style={styles.optionArrow}>→</Text>
                  </Pressable>
                ))}
              </>
            )
          ) : null}

          {step === 'dishes' && restaurant ? (
            <>
              <View style={styles.notice}>
                <Text style={styles.noticeText}>Yeməyi indi seçsən, gəlişinə hazırlanar və məbləğin {restaurant.prepayPercent}%-ni qabaqcadan ödəyərsən. Seçməsən, {restaurant.deposit > 0 ? `${money(restaurant.deposit)} depozit kifayətdir` : 'ödəniş yoxdur'}.</Text>
              </View>
              {menuFailed ? (
                <Text style={styles.stateText}>Menyu yüklənmədi. Yemək seçmədən davam edə bilərsən.</Text>
              ) : !menu ? (
                <View style={styles.state}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>Menyu yüklənir…</Text></View>
              ) : categories.length === 0 ? (
                <Text style={styles.stateText}>Bu restoranın menyusu hələ boşdur.</Text>
              ) : (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {categories.map((category) => {
                      const active = category.id === activeCategoryId;
                      return <Pressable key={category.id} onPress={() => setCategoryId(category.id)} accessibilityRole="tab" accessibilityState={{ selected: active }} style={[styles.chip, active && styles.chipActive]}><Text style={[styles.chipText, active && styles.chipTextActive]}>{category.name}</Text></Pressable>;
                    })}
                  </ScrollView>
                  {menu.items.filter((item) => item.menuCategoryId === activeCategoryId).map((item) => {
                    const quantity = cart[item.id] ?? 0;
                    return (
                      <View key={item.id} style={[styles.dish, quantity > 0 && styles.dishSelected]}>
                        <View style={styles.optionBody}>
                          <Text style={styles.dishName}>{item.name}</Text>
                          {item.description ? <Text style={styles.optionText} numberOfLines={2}>{item.description}</Text> : null}
                          <Text style={styles.dishPrice}>{money(item.price)}</Text>
                        </View>
                        <View style={styles.stepper}>
                          {quantity > 0 ? <Pressable onPress={() => changeQuantity(item.id, -1)} accessibilityRole="button" accessibilityLabel={`${item.name} azalt`} style={styles.stepButton}><Text style={styles.stepText}>−</Text></Pressable> : null}
                          {quantity > 0 ? <Text style={styles.stepValue}>{quantity}</Text> : null}
                          <Pressable onPress={() => changeQuantity(item.id, 1)} accessibilityRole="button" accessibilityLabel={`${item.name} əlavə et`} style={styles.stepButton}><Text style={styles.stepText}>+</Text></Pressable>
                        </View>
                      </View>
                    );
                  })}
                </>
              )}
            </>
          ) : null}

          {step === 'pay' && restaurant && table && startsAt ? (
            <>
              <View style={styles.summary}>
                <SummaryRow label="Restoran" value={restaurant.name} />
                <SummaryRow label="Vaxt" value={fullDateLabel(startsAt)} />
                <SummaryRow label="Masa" value={`Masa ${table.number} · ${partySize} nəfər`} />
                {cartLines.map(([id, quantity]) => {
                  const item = menu?.items.find((entry) => entry.id === id);
                  return item ? <SummaryRow key={id} label={`${quantity}× ${item.name}`} value={money(item.price * quantity)} /> : null;
                })}
                {portions > 0 ? <SummaryRow label="Yeməklərin cəmi" value={money(itemsTotal)} /> : null}
              </View>

              <Text style={styles.label}>RESTORANA QEYD (İSTƏYƏ GÖRƏ)</Text>
              <TextInput value={notes} onChangeText={setNotes} maxLength={300} multiline placeholder="Məsələn: pəncərə yanı, uşaq stulu" placeholderTextColor="#a4a89e" style={styles.notes} />

              <View style={styles.payBox}>
                <Text style={styles.payLabel}>{portions > 0 ? `İNDİ ÖDƏNİLƏCƏK · ${restaurant.prepayPercent}%` : 'DEPOZİT'}</Text>
                <Text style={styles.payAmount}>{money(amount)}</Text>
                <Text style={styles.payText}>Bu məbləğ restoranda hesabından çıxılacaq.</Text>
              </View>

              <View style={[styles.notice, !canCancelFree && styles.noticeWarn]}>
                <Text style={styles.noticeText}>
                  {canCancelFree && freeCancelUntil
                    ? `${fullDateLabel(freeCancelUntil)} vaxtına qədər ləğv etsən, pul tam qaytarılır. Sonra ləğv etsən və ya gəlməsən, pul restoranda qalır.`
                    : 'Diqqət: gəlişə az vaxt qalıb. Bu rezervi ləğv etsən və ya gəlməsən, ödədiyin pul qaytarılmayacaq.'}
                </Text>
              </View>

              {amount > 0 ? <View style={styles.testBox}><Text style={styles.testText}>SINAQ ÖDƏNİŞİ — kart soruşulmur, real pul tutulmur.</Text></View> : null}
            </>
          ) : null}

          {step === 'done' && created ? (
            <View style={styles.state}>
              <View style={styles.doneMark}><Text style={styles.doneMarkText}>✓</Text></View>
              <Text style={styles.stateTitle}>Masa {created.tableNumber} sənindir</Text>
              <Text style={styles.stateText}>{created.restaurantName}{'\n'}{fullDateLabel(new Date(created.startsAt))} · {created.partySize} nəfər</Text>
              {created.paidAmount > 0 ? <Text style={styles.stateText}>{money(created.paidAmount)} hesabından çıxılacaq.</Text> : null}
              {created.items.length > 0 ? <Text style={styles.stateText}>Seçdiyin yeməklər gəlişinə hazırlanacaq.</Text> : null}
            </View>
          ) : null}

          {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}
        </ScrollView>

        {step === 'time' ? <PrimaryButton label={startsAt ? 'Boş masaları göstər' : 'Saat seç'} disabled={!startsAt} busy={busy} onPress={() => void findTables()} /> : null}
        {step === 'dishes' ? <PrimaryButton label={portions > 0 ? `Davam et · ${portions} porsiya · ${money(itemsTotal)}` : 'Yemək seçmədən davam et'} onPress={() => go('pay')} /> : null}
        {step === 'pay' ? <PrimaryButton label={amount > 0 ? `Ödə və rezerv et · ${money(amount)}` : 'Rezerv et'} busy={busy} onPress={() => void pay()} /> : null}
        {step === 'done' ? <PrimaryButton label="Rezervlərimə bax" onPress={() => router.replace('/customer/reservations' as Href)} /> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{label}</Text><Text style={styles.summaryValue}>{value}</Text></View>;
}

function PrimaryButton({ label, disabled = false, busy = false, onPress }: { label: string; disabled?: boolean; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} style={({ pressed }) => [styles.primary, disabled && styles.primaryDisabled, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator color="#f7f5ed" /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  pressed: { opacity: 0.86 },
  header: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  backArrow: { marginTop: -4, color: colors.forest, fontFamily: 'Georgia', fontSize: 30 },
  headerBody: { flex: 1 },
  headerTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 21 },
  headerMeta: { marginTop: 2, color: '#849077', fontSize: 13 },
  progress: { flexDirection: 'row', gap: 4, paddingHorizontal: 16, paddingTop: 10 },
  progressBar: { flex: 1, height: 4, backgroundColor: '#e3e5dc' },
  progressBarOn: { backgroundColor: '#8aa067' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12, padding: 16, paddingBottom: 28 },
  state: { alignItems: 'center', gap: 10, paddingVertical: 40, paddingHorizontal: 20 },
  stateTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 22, textAlign: 'center' },
  stateText: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  label: { marginTop: 8, color: '#849077', fontSize: 11, fontWeight: '700', letterSpacing: 1.3 },
  option: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  optionBody: { flex: 1 },
  optionTitle: { color: colors.forest, fontFamily: 'Georgia', fontSize: 19 },
  optionText: { marginTop: 4, color: colors.muted, fontSize: 14, lineHeight: 19 },
  optionArrow: { color: colors.forest, fontSize: 22 },
  tableBadge: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.forest },
  tableBadgeLabel: { color: '#aebba6', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  tableBadgeNumber: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 22 },
  chipRow: { gap: 8, paddingVertical: 2 },
  dayChip: { minWidth: 96, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  dayChipTop: { color: colors.muted, fontSize: 12 },
  dayChipDate: { marginTop: 3, color: colors.forest, fontSize: 15, fontWeight: '700' },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  chipActive: { borderColor: colors.forest, backgroundColor: colors.forest },
  chipText: { color: '#4d5c44', fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: '#f7f5ed' },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { minWidth: 74, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  slotText: { color: colors.forest, fontSize: 16, fontWeight: '600' },
  partyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  partyButton: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  partyButtonText: { color: colors.forest, fontSize: 28 },
  partyValue: { color: colors.forest, fontFamily: 'Georgia', fontSize: 22 },
  notice: { padding: 14, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: '#f1f5e6' },
  noticeWarn: { borderColor: '#e2b4a6', backgroundColor: '#f8ebe6' },
  noticeText: { color: '#3f5530', fontSize: 14, lineHeight: 20 },
  dish: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  dishSelected: { borderColor: '#b7c79a', backgroundColor: '#f6f8ef' },
  dishName: { color: colors.forest, fontSize: 16, fontWeight: '700' },
  dishPrice: { marginTop: 6, color: '#4f6a36', fontSize: 15, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#b7c79a', backgroundColor: '#fff' },
  stepButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.forest, fontSize: 22, fontWeight: '700' },
  stepValue: { minWidth: 24, color: colors.forest, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  summary: { paddingHorizontal: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  summaryRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, borderBottomWidth: 1, borderBottomColor: '#efefe9' },
  summaryLabel: { flexShrink: 1, color: colors.muted, fontSize: 14 },
  summaryValue: { flexShrink: 1, color: colors.forest, fontSize: 15, fontWeight: '600', textAlign: 'right' },
  notes: { minHeight: 64, padding: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fffefa', color: '#2b382e', fontSize: 15, textAlignVertical: 'top' },
  payBox: { gap: 4, padding: 18, backgroundColor: colors.forest },
  payLabel: { color: colors.lime, fontSize: 11, fontWeight: '700', letterSpacing: 1.2 },
  payAmount: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 34 },
  payText: { color: '#b4bdb0', fontSize: 14 },
  testBox: { padding: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#d9b25f', backgroundColor: '#fcf4e6' },
  testText: { color: '#7a5a24', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  doneMark: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center', borderRadius: 36, backgroundColor: colors.lime },
  doneMarkText: { color: '#3c522a', fontSize: 34, fontWeight: '700' },
  errorBox: { padding: 14, borderLeftWidth: 3, borderLeftColor: colors.coral, backgroundColor: '#f8ebe6' },
  errorText: { color: '#8f3f28', fontSize: 14, lineHeight: 20 },
  secondary: { marginTop: 6, paddingHorizontal: 20, paddingVertical: 13, backgroundColor: colors.forestLight },
  secondaryText: { color: '#f7f5ed', fontSize: 15, fontWeight: '700' },
  primary: { minHeight: 60, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: colors.coral },
  primaryDisabled: { backgroundColor: '#c9b9b0' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
