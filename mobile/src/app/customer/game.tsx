import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, Vibration, View, type LayoutChangeEvent } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomerApiError, getMyTableOrder } from '@/features/customer/customerApi';
import { finishGame, getGameStatus, startGame, type GameResult, type GameStart, type GameStatus, type Plate } from '@/features/customer/gameApi';
import { dropPlate, positionAt, startTop, type TowerTop } from '@/features/customer/plateTower';

const colors = { forest: '#1d2a24', forestLight: '#293a30', paper: '#f5f5f1', card: '#fbfbf8', lime: '#d9e2bf', coral: '#db6c49', amber: '#d9b25f', muted: '#7b8276', line: '#e3e5dc' };
const ORDER_POLL_MS = 12000;
const PLATE_HEIGHT = 24;
const TABLE_HEIGHT = 46;
// Hərəkət edən boşqab qüllədən bu qədər yuxarıda gedir, toxunanda düşür.
const HOVER = 46;
// Serverlə eyni: bundan tez toxunuş sayılmır (təsadüfi ikiqat toxunuş).
const MIN_DROP_MS = 120;
const MAX_DROP_MS = 100000;
// Boşqabların kənar rəngi növbə ilə dəyişir — qüllə rəngli görünür.
const RIMS = ['#db6c49', '#d9b25f', '#7fa05a', '#4f8a8b', '#8d6bab', '#c65f7f'];

const clockMs = () => performance.now();
const rimOf = (index: number) => RIMS[index % RIMS.length];

type Phase = 'intro' | 'starting' | 'playing' | 'ending' | 'sending' | 'sendFailed' | 'result';
type PlacedPlate = { left: number; width: number };
type FallingPiece = { key: number; left: number; width: number; level: number; toRight: boolean };
type Flash = { key: number; text: string };

// "Boşqab Qülləsi": boşqab sağa-sola gedir, toxunanda düşür. Kənara çıxan hissə sınır — qülləni düz tik.
export default function CustomerGameScreen() {
  const { qr } = useLocalSearchParams<{ qr?: string }>();
  const qrToken = typeof qr === 'string' ? qr : '';
  const [phase, setPhase] = useState<Phase>('intro');
  const [status, setStatus] = useState<GameStatus | null>(null);
  const [error, setError] = useState('');
  const [game, setGame] = useState<GameStart | null>(null);
  const [tower, setTower] = useState<PlacedPlate[]>([]);
  const [top, setTop] = useState<TowerTop | null>(null);
  const [falling, setFalling] = useState<FallingPiece[]>([]);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [result, setResult] = useState<GameResult | null>(null);
  const [readyCount, setReadyCount] = useState(0);

  // Oyunun əsl vəziyyəti: sürətli toxunuş ekran yenilənməsini gözləmir.
  const live = useRef({ index: 0, top: { left: 0, width: 0, streak: 0 } as TowerTop, shownTime: 0, drops: [] as number[], over: true, pieceKey: 0 });

  const handleError = useCallback((reason: unknown, fallback: string) => {
    if (reason instanceof CustomerApiError && reason.status === 401) {
      router.replace('/customer/login' as Href);
      return;
    }
    setError(reason instanceof Error ? reason.message : fallback);
  }, []);

  const loadStatus = useCallback(() => {
    if (!qrToken) return;
    getGameStatus(qrToken).then(setStatus).catch((reason) => handleError(reason, 'Oyun yüklənmədi.'));
  }, [qrToken, handleError]);

  // Oynayarkən yemək hazır olsa, müştəri bilsin.
  useFocusEffect(useCallback(() => {
    loadStatus();
    if (!qrToken) return;
    const check = () => getMyTableOrder(qrToken)
      .then((lines) => setReadyCount(lines.filter((line) => line.kitchenStatus === 2).length))
      .catch(() => undefined);
    void check();
    const timer = setInterval(() => void check(), ORDER_POLL_MS);
    return () => {
      clearInterval(timer);
      live.current.over = true;
    };
  }, [loadStatus, qrToken]));

  const start = async () => {
    setPhase('starting');
    setError('');
    try {
      const next = await startGame(qrToken);
      const first = startTop(next);
      live.current = { index: 0, top: first, shownTime: 0, drops: [], over: false, pieceKey: 0 };
      setGame(next);
      setTop(first);
      setTower([]);
      setFalling([]);
      setFlash(null);
      setResult(null);
      setPhase('playing');
    } catch (reason) {
      setPhase('intro');
      handleError(reason, 'Oyun başlamadı.');
      loadStatus();
    }
  };

  const send = useCallback(async (sessionId: string) => {
    setPhase('sending');
    setError('');
    try {
      setResult(await finishGame(sessionId, live.current.drops));
      setPhase('result');
      loadStatus();
    } catch (reason) {
      // Şəbəkə kəsilibsə nəticə itmir, yenidən göndərmək olar; digər səbəblərdə yeni oyun lazımdır.
      const offline = reason instanceof CustomerApiError && reason.status === 0;
      handleError(reason, 'Nəticə göndərilmədi.');
      setPhase(offline ? 'sendFailed' : 'intro');
    }
  }, [handleError, loadStatus]);

  // Son boşqab düşüb sınanı görmək üçün qısa fasilə, sonra nəticə göndərilir.
  useEffect(() => {
    if (phase !== 'ending' || !game) return;
    const timer = setTimeout(() => void send(game.sessionId), 900);
    return () => clearTimeout(timer);
  }, [phase, game, send]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 700);
    return () => clearTimeout(timer);
  }, [flash]);

  const onFrame = useCallback((time: number) => {
    live.current.shownTime = time;
    if (time < MAX_DROP_MS || live.current.over) return;
    // Oyunçu telefonu qoyub gedib — oyun olduğu yerdə bitir.
    live.current.over = true;
    setPhase('ending');
  }, []);

  const drop = () => {
    const state = live.current;
    // Ekranda görünən an sayılır: oyunçu nə görübsə, nəticə odur.
    const time = state.shownTime;
    if (!game || state.over || time < MIN_DROP_MS) return;

    const outcome = dropPlate(game, game.plates[state.index], state.top, time);
    const level = state.index;
    state.drops.push(time);
    if (outcome.cut) {
      state.pieceKey += 1;
      const piece: FallingPiece = { key: state.pieceKey, ...outcome.cut, level, toRight: outcome.cut.left > state.top.left };
      setFalling((current) => [...current.slice(-3), piece]);
    }
    if (outcome.fell) {
      state.over = true;
      Vibration.vibrate([0, 90, 60, 160]);
      setPhase('ending');
      return;
    }

    state.top = outcome.top;
    state.index += 1;
    state.shownTime = 0;
    setTop(outcome.top);
    setTower((current) => [...current, { left: outcome.top.left, width: outcome.top.width }]);
    if (outcome.perfect) {
      Vibration.vibrate(25);
      state.pieceKey += 1;
      setFlash({ key: state.pieceKey, text: outcome.grown ? 'Boşqab genişləndi!' : outcome.top.streak > 1 ? `Düz! ×${outcome.top.streak}` : 'Düz!' });
    }
    if (state.index >= game.plates.length) {
      state.over = true;
      setPhase('ending');
    }
  };

  const finishNow = () => {
    live.current.over = true;
    setPhase('ending');
  };

  const back = () => {
    // Yemək gəlib oyunçu çıxırsa, tikdiyi qüllə itmir — əvvəlcə nəticə göndərilir.
    if (phase === 'playing' && tower.length > 0) {
      finishNow();
      return;
    }
    live.current.over = true;
    if (router.canGoBack()) router.back();
    else router.replace(`/customer/order?qr=${encodeURIComponent(qrToken)}` as Href);
  };

  const inGame = phase === 'playing' || phase === 'ending';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Geri" style={styles.backButton}><Text style={styles.backArrow}>‹</Text></Pressable>
        <Text style={styles.headerTitle}>Boşqab Qülləsi</Text>
        {phase === 'playing' && tower.length > 0 ? (
          <Pressable onPress={finishNow} accessibilityRole="button" style={({ pressed }) => [styles.finishButton, pressed && styles.pressed]}><Text style={styles.finishText}>Bitir</Text></Pressable>
        ) : status?.record != null ? <Text style={styles.headerRecord}>Rekord {status.record}</Text> : null}
      </View>
      {readyCount > 0 ? <View style={styles.readyBar}><Text style={styles.readyText}>✓ {readyCount} yeməyin hazırdır, ofisiant gətirir</Text></View> : null}

      {inGame && game && top ? (
        // Pressable toxunuşu gecikdirə bilir; burada barmaq ekrana dəyən kimi sayılır.
        <View
          onStartShouldSetResponder={() => true}
          onResponderGrant={drop}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Boşqabı burax"
          onAccessibilityTap={drop}
          style={styles.flex}
        >
          <TowerView game={game} tower={tower} top={top} falling={falling} moving={phase === 'playing' ? game.plates[tower.length] : null} onFrame={onFrame} />
          <View pointerEvents="none" style={styles.hud}>
            <Text style={styles.hudScore}>{tower.length}</Text>
            <Text style={styles.hudTarget}>{tower.length >= game.target ? '★ hədəfə çatdın' : `hədəf ${game.target}`}</Text>
            {flash ? <Text style={styles.flash}>{flash.text}</Text> : null}
          </View>
          {tower.length === 0 && phase === 'playing' ? <View pointerEvents="none" style={styles.hint}><Text style={styles.hintText}>Boşqab qüllənin üstünə gələndə toxun</Text></View> : null}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {phase === 'result' && result ? (
            <View style={[styles.hero, result.pointsAwarded > 0 && styles.heroWin]}>
              <Text style={styles.heroIcon}>{result.pointsAwarded > 0 ? '🏆' : result.reachedTarget || result.isNewRecord ? '🎉' : '🍽️'}</Text>
              <Text style={styles.heroTitle}>{result.score} boşqablıq qüllə</Text>
              {result.pointsAwarded > 0 ? <Text style={styles.heroPoints}>+{result.pointsAwarded} bal qazandın!</Text> : null}
              <Text style={styles.heroText}>{resultText(result)}</Text>
            </View>
          ) : (
            <View style={styles.hero}>
              <Text style={styles.heroIcon}>🍽️</Text>
              <Text style={styles.heroTitle}>Boşqablardan qüllə tik!</Text>
              <Text style={styles.heroText}>Boşqab sağa-sola gedir. Düz üstünə gələndə toxun — kənara çıxan hissə sınır. Ardıcıl 3 düz boşqab qülləni genişləndirir.</Text>
            </View>
          )}

          {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

          {!qrToken ? (
            <Text style={styles.stateText}>Oynamaq üçün masadakı QR kodu oxut.</Text>
          ) : phase === 'sending' || (!status && !error) ? (
            <View style={styles.state}><ActivityIndicator color="#64764f" /><Text style={styles.stateText}>{phase === 'sending' ? 'Nəticən hesablanır…' : 'Yüklənir…'}</Text></View>
          ) : status && !status.enabled ? (
            <Text style={styles.stateText}>Bu restoranda oyun hazırda söndürülüb.</Text>
          ) : status && !status.canPlay ? (
            <Text style={styles.stateText}>Oyun yemək gözləyənlər üçündür: əvvəlcə bu masadan yemək sifariş et.</Text>
          ) : status ? (
            <View style={styles.facts}>
              <Fact label="Hədəf" value={`${status.target} boşqab`} />
              <Fact label="Səviyyə" value={`${status.level} / 5`} />
              <Fact label="Rekordun" value={status.record === null ? 'hələ yoxdur' : `${status.record} boşqab`} />
              <Text style={styles.rule}>
                {status.isGuest
                  ? `Qonaq kimi əylənmək üçün oynayırsan. Qeydiyyatdan keçsən, udanda +${status.gamePoints} bal qazanarsan.`
                  : status.alreadyAwarded
                    ? 'Bu sifarişin oyun balını artıq qazanmısan. İndi əylənmək və rekord üçün oynayırsan.'
                    : `Hədəfə çatsan və ya rekordunu yeniləsən, +${status.gamePoints} bal (hər sifarişdə bir dəfə). Balın çoxaldıqca oyun çətinləşir.`}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      )}

      {!inGame && phase === 'sendFailed' && game ? (
        <PrimaryButton label="Nəticəni yenidən göndər" onPress={() => void send(game.sessionId)} />
      ) : !inGame && phase !== 'sending' && status?.canPlay ? (
        <PrimaryButton label={phase === 'result' ? 'Yenidən oyna' : 'Başla'} busy={phase === 'starting'} onPress={() => void start()} />
      ) : null}
    </SafeAreaView>
  );
}

type TowerViewProps = {
  game: GameStart;
  tower: PlacedPlate[];
  top: TowerTop;
  falling: FallingPiece[];
  moving: Plate | null;
  onFrame: (time: number) => void;
};

function TowerView({ game, tower, top, falling, moving, onFrame }: TowerViewProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [camera] = useState(() => new Animated.Value(0));
  const scale = size.width / game.fieldWidth;
  const base = startTop(game);
  // Qüllənin ucu ekranın təxminən ortasında qalır: yuxarı qalxdıqca kamera da qalxır.
  const visibleLevels = Math.max(4, Math.floor((size.height * 0.5) / PLATE_HEIGHT));
  const climb = Math.max(0, tower.length - visibleLevels) * PLATE_HEIGHT;

  useEffect(() => {
    Animated.timing(camera, { toValue: climb, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [camera, climb]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  };

  // Ekrandan aşağı qalan boşqablar çəkilmir.
  const firstVisible = Math.max(0, tower.length - visibleLevels - 8);

  return (
    <View style={styles.field} onLayout={onLayout}>
      {size.width > 0 ? (
        <Animated.View style={[styles.world, { transform: [{ translateY: camera }] }]}>
          <View style={styles.table}><Text style={styles.tableText}>mesa.</Text></View>
          <View style={[styles.stand, { left: base.left * scale, width: base.width * scale }]} />
          {game.record !== null && game.record > 0 ? <HeightLine level={game.record} color="#b07b25" label={`rekord ${game.record}`} right /> : null}
          <HeightLine level={game.target} color="#7fa05a" label={`hədəf ${game.target}`} />
          {tower.slice(firstVisible).map((plate, offset) => {
            const index = firstVisible + offset;
            return <PlateShape key={index} left={plate.left * scale} width={plate.width * scale} level={index} dropIn />;
          })}
          {falling.map((piece) => <FallingShape key={piece.key} piece={piece} scale={scale} />)}
          {moving ? <MovingPlate key={tower.length} plate={moving} fieldWidth={game.fieldWidth} width={top.width} scale={scale} level={tower.length} onFrame={onFrame} /> : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const bottomOf = (level: number) => TABLE_HEIGHT + PLATE_HEIGHT * level;

function PlateShape({ left, width, level, lift = 0, dropIn = false }: { left: number; width: number; level: number; lift?: number; dropIn?: boolean }) {
  // Yeni qoyulan boşqab yuxarıdan düşür.
  const [offset] = useState(() => new Animated.Value(dropIn ? -HOVER : 0));

  useEffect(() => {
    if (dropIn) Animated.timing(offset, { toValue: 0, duration: 110, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
  }, [dropIn, offset]);

  return (
    <Animated.View style={[styles.plate, { left, width, bottom: bottomOf(level) + lift, transform: [{ translateY: offset }] }]}>
      <PlateBody level={level} />
    </Animated.View>
  );
}

// Yandan görünüş: rəngli kənar və altında dar boşqab dibi.
function PlateBody({ level }: { level: number }) {
  return (
    <>
      <View style={[styles.plateRim, { backgroundColor: rimOf(level) }]} />
      <View style={styles.plateBowl}><View style={[styles.plateStripe, { backgroundColor: rimOf(level) }]} /></View>
    </>
  );
}

// Hər kadrda boşqabın yerini və o anın vaxtını verir.
function MovingPlate({ plate, fieldWidth, width, scale, level, onFrame }: {
  plate: Plate; fieldWidth: number; width: number; scale: number; level: number; onFrame: (time: number) => void;
}) {
  const [time, setTime] = useState(0);

  useEffect(() => {
    const startedAt = clockMs();
    let frame = requestAnimationFrame(function step() {
      setTime(Math.round(clockMs() - startedAt));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Vaxt yalnız boşqab ekranda həmin yerdə çəkiləndən sonra bildirilir.
  useLayoutEffect(() => { onFrame(time); }, [time, onFrame]);

  const left = positionAt(plate, fieldWidth, width, time);
  return <PlateShape left={left * scale} width={width * scale} level={level} lift={HOVER} />;
}

function FallingShape({ piece, scale }: { piece: FallingPiece; scale: number }) {
  const [fall] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(fall, { toValue: 1, duration: 800, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
  }, [fall]);

  const direction = piece.toRight ? 1 : -1;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.plate, {
        left: piece.left * scale,
        width: Math.max(4, piece.width * scale),
        bottom: bottomOf(piece.level),
        opacity: fall.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.9, 0] }),
        transform: [
          { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, 420] }) },
          { translateX: fall.interpolate({ inputRange: [0, 1], outputRange: [0, 46 * direction] }) },
          { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${70 * direction}deg`] }) },
        ],
      }]}
    >
      <PlateBody level={piece.level} />
    </Animated.View>
  );
}

function HeightLine({ level, color, label, right = false }: { level: number; color: string; label: string; right?: boolean }) {
  return (
    <View pointerEvents="none" style={[styles.heightLine, { bottom: bottomOf(level), borderColor: color }]}>
      <Text style={[styles.heightLabel, { color, alignSelf: right ? 'flex-end' : 'flex-start' }]}>{label}</Text>
    </View>
  );
}

function resultText(result: GameResult) {
  const achievement = result.reachedTarget ? 'Hədəfə çatdın!' : result.isNewRecord ? 'Yeni rekord!' : `Hədəf ${result.target} boşqab idi. Bir də yoxla!`;
  if (result.pointsAwarded > 0) return achievement;
  if (!result.reachedTarget && !result.isNewRecord) return achievement;
  if (result.isGuest) return `${achievement} Qonaqlar bal qazanmır — qeydiyyatdan keç, növbəti dəfə bal sənin olsun.`;
  if (result.alreadyAwarded) return `${achievement} Bu sifarişin oyun balını artıq qazanmısan.`;
  return result.reachedTarget ? achievement : `${achievement} Bal üçün rekord ən azı ${Math.ceil(result.target / 2)} boşqab olmalıdır.`;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <View style={styles.fact}><Text style={styles.factLabel}>{label}</Text><Text style={styles.factValue}>{value}</Text></View>;
}

function PrimaryButton({ label, busy = false, onPress }: { label: string; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator color="#f7f5ed" /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  pressed: { opacity: 0.86 },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  backArrow: { marginTop: -4, color: colors.forest, fontFamily: 'Georgia', fontSize: 30 },
  headerTitle: { flex: 1, color: colors.forest, fontFamily: 'Georgia', fontSize: 20 },
  headerRecord: { color: '#b07b25', fontSize: 14, fontWeight: '700' },
  finishButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: colors.forestLight },
  finishText: { color: '#f7f5ed', fontSize: 14, fontWeight: '700' },
  readyBar: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#4f6a36' },
  readyText: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 14, padding: 16 },
  hero: { alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 30, backgroundColor: colors.forest },
  heroWin: { backgroundColor: '#4f6a36' },
  heroIcon: { fontSize: 56 },
  heroTitle: { color: '#f7f5ed', fontFamily: 'Georgia', fontSize: 26, textAlign: 'center' },
  heroPoints: { color: '#f3d88f', fontSize: 22, fontWeight: '700' },
  heroText: { color: '#d3dacb', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  facts: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  fact: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#efefe9' },
  factLabel: { color: colors.muted, fontSize: 15 },
  factValue: { color: colors.forest, fontSize: 16, fontWeight: '700' },
  rule: { padding: 16, color: '#7a5a24', fontSize: 14, lineHeight: 20, backgroundColor: '#fcf4e6' },
  state: { alignItems: 'center', gap: 10, paddingVertical: 30 },
  stateText: { color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  errorBox: { padding: 14, borderLeftWidth: 3, borderLeftColor: colors.coral, backgroundColor: '#f8ebe6' },
  errorText: { color: '#8f3f28', fontSize: 14, lineHeight: 20 },
  primary: { minHeight: 62, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.coral },
  primaryText: { color: '#fff', fontSize: 18, fontWeight: '700' },

  field: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center', overflow: 'hidden', backgroundColor: '#eef1e4' },
  world: { ...StyleSheet.absoluteFill },
  table: { position: 'absolute', left: 0, right: 0, bottom: -400, height: TABLE_HEIGHT + 388, alignItems: 'center', paddingTop: 6, backgroundColor: colors.forest },
  tableText: { color: '#d9e2bf', fontFamily: 'Georgia', fontSize: 18, fontWeight: '700' },
  stand: { position: 'absolute', bottom: TABLE_HEIGHT - 12, height: 12, backgroundColor: '#b9895b' },
  plate: { position: 'absolute', height: PLATE_HEIGHT, alignItems: 'center' },
  plateRim: { alignSelf: 'stretch', height: 9, borderRadius: 5 },
  plateBowl: { width: '78%', height: PLATE_HEIGHT - 9, borderWidth: 1, borderTopWidth: 0, borderColor: '#cfd3c4', borderBottomLeftRadius: 12, borderBottomRightRadius: 12, backgroundColor: '#fffdf8', overflow: 'hidden' },
  plateStripe: { height: 3, marginTop: 5, opacity: 0.45 },
  heightLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', opacity: 0.8 },
  heightLabel: { marginTop: -18, paddingHorizontal: 8, fontSize: 12, fontWeight: '700' },
  hud: { position: 'absolute', top: 14, left: 0, right: 0, alignItems: 'center' },
  hudScore: { color: colors.forest, fontFamily: 'Georgia', fontSize: 58, lineHeight: 64 },
  hudTarget: { color: '#5f7149', fontSize: 15, fontWeight: '700' },
  flash: { marginTop: 8, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.amber, color: colors.forest, fontSize: 18, fontWeight: '700' },
  hint: { position: 'absolute', left: 0, right: 0, top: '34%', alignItems: 'center' },
  hintText: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: 'rgba(29,42,36,0.85)', color: '#f7f5ed', fontSize: 15, fontWeight: '600' },
});
