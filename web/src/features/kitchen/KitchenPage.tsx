import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getCurrentUser, logout as endSession } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import { getStations, KITCHEN_STATION, stationLabel, type Station } from '../team/teamApi'
import { errorStatus, getOpenOrders, isAddedLater, KitchenStatus, markOrderItemReady, moveOrderItem, waitStartOf, type KitchenOrder, type KitchenOrderLine } from './kitchenApi'
import { getKitchenReservations, kitchenIssueText, type KitchenReservation, type ReservationDue } from '../reservations/reservationsApi'
import { useOrdersHub } from './useOrdersHub'
import './KitchenPage.css'

// Səhv toxunuşu geri almaq üçün vaxt — bu müddət bitəndən sonra ofisianta bildiriş gedir.
const UNDO_MS = 3000
const NEW_BADGE_MS = 25000
const POLL_WHEN_OFFLINE_MS = 15000
const DUE_BANNER_MS = 45000
const SOUND_KEY = 'mesa-kitchen-sound'
const STATION_KEY = 'mesa-kitchen-station'

// seenAt = 0 — ekran açılanda artıq var idi; başqa dəyər — sonradan gəlib, "YENİ" kimi göstərilir.
// itemSeenAt eyni qaydanı açıq hesaba sonradan əlavə olunan yeməklər üçün saxlayır.
type TrackedOrder = KitchenOrder & { seenAt: number; itemSeenAt: Record<string, number> }

type Urgency = 'fresh' | 'warn' | 'late'

const urgencyOf = (minutes: number): Urgency => (minutes >= 20 ? 'late' : minutes >= 10 ? 'warn' : 'fresh')

function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = String(totalSeconds % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${String(minutes).padStart(2, '0')}:${seconds}`
}

const clockTime = (value: string | number) =>
  new Date(value).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })

const isReady = (item: KitchenOrderLine) => item.kitchenStatus === KitchenStatus.Ready

let audioContext: AudioContext | null = null
function playChime() {
  try {
    audioContext ??= new AudioContext()
    const context = audioContext
    void context.resume()
    ;[784, 1175].forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const start = context.currentTime + index * 0.17
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.28, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(start)
      oscillator.stop(start + 0.5)
    })
  } catch {
    // Brauzer səsə icazə verməyibsə, sadəcə səssiz davam edirik.
  }
}

// Admin üçün ekran filtri: "" — hamısı, "kitchen" — Mətbəx, id — həmin yer. Planşet seçimi yadda saxlayır.
function readStationPreference() {
  try {
    return localStorage.getItem(STATION_KEY) ?? ''
  } catch {
    return ''
  }
}

function readSoundPreference() {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}

export default function KitchenPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const token = session?.accessToken
  const roles = session?.roles ?? []
  const isAdmin = roles.includes('Admin')
  const canUseKitchen = isAdmin || roles.includes('Kitchen')

  const [now, setNow] = useState(() => Date.now())
  const [soundOn, setSoundOn] = useState(readSoundPreference)
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set())
  const [notice, setNotice] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  const [due, setDue] = useState<ReservationDue | null>(null)
  const [moving, setMoving] = useState<KitchenOrderLine | null>(null)
  const [stationFilter, setStationFilter] = useState(readStationPreference)
  const soundRef = useRef(soundOn)
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token!), enabled: Boolean(token && canUseKitchen), retry: false })
  const stationsQuery = useQuery({ queryKey: ['stations', token], queryFn: () => getStations(token!), enabled: Boolean(token && canUseKitchen), retry: false })
  const stations = useMemo(() => (stationsQuery.data ?? []).filter((station) => station.isActive), [stationsQuery.data])
  // Silinmiş və ya deaktiv yer yadda qalıbsa, "Hamısı"na qayıdırıq.
  const station = isAdmin && (stationFilter === 'kitchen' || stations.some((item) => item.id === stationFilter)) ? stationFilter : ''

  const queryKey = useMemo(() => ['kitchen-orders', token, station] as const, [token, station])
  const refetch = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['kitchen-orders', token] })
    void queryClient.invalidateQueries({ queryKey: ['kitchen-reservations', token] })
  }, [queryClient, token])
  const announceDue = useCallback((reservation: ReservationDue) => {
    setDue(reservation)
    if (!soundRef.current) return
    playChime()
    setTimeout(playChime, 900)
    setTimeout(playChime, 1800)
  }, [])
  const live = useOrdersHub(canUseKitchen ? token : undefined, refetch, announceDue)
  // Hələ növbəyə düşməmiş rezerv yeməkləri — yalnız məlumat üçün.
  const reservationsQuery = useQuery({
    queryKey: ['kitchen-reservations', token, station],
    queryFn: () => getKitchenReservations(token!, station || undefined),
    enabled: Boolean(token && canUseKitchen),
    refetchInterval: live ? 60000 : POLL_WHEN_OFFLINE_MS,
    retry: false,
  })
  const reservations = reservationsQuery.data ?? []

  const ordersQuery = useQuery({
    queryKey,
    queryFn: async (): Promise<TrackedOrder[]> => {
      const previous = queryClient.getQueryData<TrackedOrder[]>(queryKey)
      const orders = await getOpenOrders(token!, station || undefined)
      const previousById = new Map(previous?.map((order) => [order.id, order]))
      const fetchedAt = Date.now()
      const firstSeen = previous ? fetchedAt : 0
      const tracked = orders.map((order) => {
        const known = previousById.get(order.id)
        return {
          ...order,
          seenAt: known?.seenAt ?? firstSeen,
          itemSeenAt: Object.fromEntries(order.items.map((item) => [item.id, known?.itemSeenAt[item.id] ?? firstSeen])),
        }
      })
      const somethingNew = tracked.some((order) => Object.values(order.itemSeenAt).some((seenAt) => seenAt === fetchedAt))
      if (previous && soundRef.current && somethingNew) playChime()
      return tracked
    },
    enabled: Boolean(token && canUseKitchen),
    refetchInterval: live ? false : POLL_WHEN_OFFLINE_MS,
    retry: false,
  })

  const markReadyMutation = useMutation({
    mutationFn: (orderItemId: string) => markOrderItemReady(token!, orderItemId),
    onMutate: async (orderItemId) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<TrackedOrder[]>(queryKey, (current) => current?.map((order) => ({
        ...order,
        items: order.items.map((item) => item.id === orderItemId ? { ...item, kitchenStatus: KitchenStatus.Ready } : item),
      })))
    },
    onError: (error) => setNotice(errorStatus(error) === 409 || errorStatus(error) === 404
      ? 'Bu sifariş artıq bağlanıb və ya dəyişib. Siyahı yeniləndi.'
      : errorStatus(error) === 403
        ? 'Bu yemək başqa hazırlanma yerinə aiddir. Siyahı yeniləndi.'
        : 'Statusu göndərmək alınmadı. Bir daha toxun.'),
    onSettled: () => refetch(),
  })

  const moveMutation = useMutation({
    mutationFn: ({ item, stationId }: { item: KitchenOrderLine; stationId: string | null }) => moveOrderItem(token!, item.id, stationId),
    onSuccess: (_, { item, stationId }) => setNotice(`${item.menuItemName} → ${stationLabel(stationId, stations).name}`),
    onError: (error) => setNotice(errorStatus(error) === 409 ? error.message : 'Yeməyi ötürmək alınmadı. Siyahı yeniləndi.'),
    onSettled: () => { setMoving(null); refetch() },
  })

  useEffect(() => { soundRef.current = soundOn }, [soundOn])

  useEffect(() => {
    if (!due) return
    const timer = setTimeout(() => setDue(null), DUE_BANNER_MS)
    return () => clearTimeout(timer)
  }, [due])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => {
    if (errorStatus(ordersQuery.error) === 401) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, navigate, ordersQuery.error])

  // Ekrandan çıxanda gözləyən "Hazırdır" toxunuşlarını itirmirik — dərhal göndəririk.
  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((timer, orderItemId) => {
        clearTimeout(timer)
        if (token) void markOrderItemReady(token, orderItemId).catch(() => undefined)
      })
      timers.clear()
    }
  }, [token])

  const { mutate: sendReady } = markReadyMutation
  const requestReady = useCallback((orderItemIds: string[]) => {
    const fresh = orderItemIds.filter((id) => !timersRef.current.has(id))
    if (fresh.length === 0) return
    setPendingIds((current) => new Set([...current, ...fresh]))
    fresh.forEach((orderItemId) => {
      timersRef.current.set(orderItemId, setTimeout(() => {
        timersRef.current.delete(orderItemId)
        setPendingIds((current) => {
          const next = new Set(current)
          next.delete(orderItemId)
          return next
        })
        sendReady(orderItemId)
      }, UNDO_MS))
    })
  }, [sendReady])

  const undoReady = useCallback((orderItemIds: string[]) => {
    orderItemIds.forEach((orderItemId) => {
      const timer = timersRef.current.get(orderItemId)
      if (timer) clearTimeout(timer)
      timersRef.current.delete(orderItemId)
    })
    setPendingIds((current) => new Set([...current].filter((id) => !orderItemIds.includes(id))))
  }, [])

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    try { localStorage.setItem(SOUND_KEY, next ? 'on' : 'off') } catch { /* yaddaş bağlıdırsa, seçim yalnız bu sessiyada qalır */ }
    if (next) playChime()
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.()
  }

  const logout = () => {
    void endSession()
    navigate('/login', { replace: true })
  }

  const chooseStation = (value: string) => {
    setStationFilter(value)
    try { localStorage.setItem(STATION_KEY, value) } catch { /* yaddaş bağlıdırsa, seçim yalnız bu sessiyada qalır */ }
  }

  // Başlıqdakı ad: işçi üçün öz yeri, admin üçün seçdiyi ekran.
  const me = userQuery.data
  const screen = isAdmin
    ? station === '' ? { icon: '◎', name: 'Hamısı' } : stationLabel(station === 'kitchen' ? null : station, stations)
    : { icon: me?.stationIcon || (me?.stationId ? '◆' : KITCHEN_STATION.icon), name: me?.stationName || KITCHEN_STATION.name }
  const showLineStation = isAdmin && station === '' && stations.length > 0

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data])
  const byOldest = (a: TrackedOrder, b: TrackedOrder) => waitStartOf(a) - waitStartOf(b)
  const cookingOrders = orders.filter((order) => order.items.some((item) => !isReady(item))).sort(byOldest)
  const readyOrders = orders.filter((order) => order.items.length > 0 && order.items.every(isReady)).sort(byOldest)
  const dishesToCook = cookingOrders.reduce((sum, order) => sum + order.items.filter((item) => !isReady(item)).reduce((total, item) => total + item.quantity, 0), 0)
  const longestWait = cookingOrders.length > 0 ? now - waitStartOf(cookingOrders[0]) : 0

  // Eyni yeməyi bir dəfəyə bişirmək üçün bütün masalar üzrə cəm.
  const workList = useMemo(() => {
    const totals = new Map<string, number>()
    orders.forEach((order) => order.items.forEach((item) => {
      if (!isReady(item)) totals.set(item.menuItemName, (totals.get(item.menuItemName) ?? 0) + item.quantity)
    }))
    return [...totals.entries()].sort((a, b) => b[1] - a[1])
  }, [orders])

  if (!canUseKitchen) {
    return (
      <main className="kds-shell kds-center">
        <div className="kds-denied">
          <span className="kds-denied-mark">!</span>
          <h1>Bu ekran mətbəx və bar üçündür</h1>
          <p>Bu ekrana yalnız mətbəx, bar və ya admin hesabı ilə daxil olmaq olar.</p>
          <button type="button" className="kds-primary" onClick={logout}>Başqa hesabla daxil ol</button>
        </div>
      </main>
    )
  }

  return (
    <main className="kds-shell">
      <header className="kds-topbar">
        <div className="kds-brand">
          <span className="kds-brand-name">mesa<span>.</span></span>
          <span className="kds-brand-badge" title={isAdmin ? 'Hansı yerin sifarişləri göstərilir' : 'Sənin hazırlanma yerin'}>{screen.icon} {screen.name.toLocaleUpperCase('az')}</span>
        </div>
        <div className={`kds-live ${live ? '' : 'kds-live-off'}`} title={live ? 'Yeni sifarişlər dərhal görünür' : 'Bağlantı bərpa olunur, siyahı hər 15 saniyədən bir yenilənir'}>
          <i /> {live ? 'CANLI' : 'QOŞULUR…'}
        </div>
        <div className="kds-clock">{clockTime(now)}</div>
        <div className="kds-actions">
          <button type="button" className={`kds-tool ${soundOn ? 'kds-tool-on' : 'kds-tool-attention'}`} onClick={toggleSound} aria-pressed={soundOn}>
            {soundOn ? '🔔 Səs açıqdır' : '🔕 Səsi aç'}
          </button>
          <button type="button" className="kds-tool" onClick={toggleFullscreen}>{fullscreen ? '⤡ Kiçilt' : '⤢ Tam ekran'}</button>
          {isAdmin && <Link className="kds-tool" to="/dashboard">← Panel</Link>}
          <button type="button" className="kds-tool kds-tool-quiet" onClick={logout} aria-label="Sistemdən çıx">Çıxış ↗</button>
        </div>
      </header>

      {isAdmin && stations.length > 0 && (
        <nav className="kds-stations" aria-label="Hansı yerin sifarişləri görünsün">
          <span className="kds-worklist-label">EKRAN</span>
          <StationButton active={station === ''} icon="◎" label="Hamısı" onClick={() => chooseStation('')} />
          <StationButton active={station === 'kitchen'} icon={KITCHEN_STATION.icon} label={KITCHEN_STATION.name} onClick={() => chooseStation('kitchen')} />
          {stations.map((item: Station) => <StationButton key={item.id} active={station === item.id} icon={item.icon || '◆'} label={item.name} onClick={() => chooseStation(item.id)} />)}
        </nav>
      )}

      {due && (
        <button type="button" className="kds-due" role="alert" onClick={() => setDue(null)}>
          <span>◷</span>
          <span><b>REZERV · Masa {due.tableNumber} · {clockTime(due.startsAt)}</b><small>{due.customerName} · {due.itemCount} porsiya indi mətbəxə düşdü — bişirməyə başla</small></span>
          <em>Aydındır</em>
        </button>
      )}

      <section className="kds-stats" aria-label="Ekranın vəziyyəti">
        <article className={dishesToCook > 0 ? 'kds-stat-hot' : ''}><span>BİŞİRİLMƏLİ</span><b>{dishesToCook}</b><small>porsiya yemək</small></article>
        <article><span>AÇIQ SİFARİŞ</span><b>{cookingOrders.length}</b><small>masada gözləyir</small></article>
        <article className={`kds-stat-${urgencyOf(longestWait / 60000)}`}><span>ƏN UZUN GÖZLƏMƏ</span><b>{cookingOrders.length > 0 ? formatDuration(longestWait) : '—'}</b><small>{cookingOrders.length > 0 ? `Masa ${cookingOrders[0].tableNumber}` : 'gözləyən yoxdur'}</small></article>
        <article className="kds-howto">
          <span>NECƏ İŞLƏYİR</span>
          <ol>
            <li><b>1</b> Yeməyi bişir</li>
            <li><b>2</b> <em>Hazırdır</em> düyməsinə toxun</li>
            <li><b>3</b> Ofisiantın telefonu titrəyir</li>
          </ol>
          <small>Səhv toxundun? 3 saniyə ərzində <em>Geri al</em>.</small>
        </article>
      </section>

      {workList.length > 0 && (
        <section className="kds-worklist" aria-label="Bütün masalar üzrə bişiriləcək yeməklər">
          <span className="kds-worklist-label">HAMISI BİRLİKDƏ</span>
          <div className="kds-worklist-items">
            {workList.map(([name, quantity]) => <span key={name} className="kds-chip"><b>{quantity}×</b> {name}</span>)}
          </div>
        </section>
      )}

      {ordersQuery.isPending ? (
        <div className="kds-state"><span className="kds-spinner" /> Sifarişlər yüklənir…</div>
      ) : ordersQuery.isError && orders.length === 0 ? (
        <div className="kds-state">
          <b>Sifarişlər görünmədi</b>
          <p>{ordersQuery.error.message}</p>
          <button type="button" className="kds-primary" onClick={() => void ordersQuery.refetch()}>Yenidən yoxla</button>
        </div>
      ) : cookingOrders.length === 0 ? (
        <div className="kds-state kds-state-calm">
          <span className="kds-calm-icon">✓</span>
          <b>Hər şey hazırdır</b>
          <p>Yeni sifariş gələn kimi burada görünəcək{soundOn ? ' və səs siqnalı eşidiləcək' : ''}.</p>
          {!soundOn && <button type="button" className="kds-primary" onClick={toggleSound}>🔔 Yeni sifarişdə səs çıxsın</button>}
        </div>
      ) : (
        <section className="kds-board" aria-label="Bişirilməli sifarişlər">
          {cookingOrders.map((order) => (
            <OrderTicket key={order.id} order={order} now={now} pendingIds={pendingIds} showStation={showLineStation} onReady={requestReady} onUndo={undoReady} onMove={stations.length > 0 ? setMoving : undefined} />
          ))}
        </section>
      )}

      {reservations.length > 0 && (
        <section className="kds-upcoming" aria-label="Gözlənilən rezervlər">
          <div className="kds-ready-heading"><b>Rezervlər</b><span>Vaxtı çatanda özü növbəyə düşəcək · {reservations.length}</span></div>
          <div className="kds-upcoming-list">
            {reservations.map((reservation) => <ReservationTicket key={reservation.id} reservation={reservation} now={now} />)}
          </div>
        </section>
      )}

      {readyOrders.length > 0 && (
        <section className="kds-ready" aria-label="Hazır sifarişlər">
          <div className="kds-ready-heading"><b>Hazırdır</b><span>Ofisiant götürəcək · {readyOrders.length} masa</span></div>
          <div className="kds-ready-list">
            {readyOrders.map((order) => (
              <div className="kds-ready-card" key={order.id}>
                <span className="kds-ready-table">{order.tableNumber}</span>
                <span><b>{order.waiterName}</b><small>{order.items.reduce((sum, item) => sum + item.quantity, 0)} porsiya · {clockTime(order.createdAt)}</small></span>
                <span className="kds-ready-check">✓</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {moving && (
        <div className="kds-modal" role="dialog" aria-label="Yeməyi başqa yerə ötür" onClick={(event) => { if (event.target === event.currentTarget) setMoving(null) }}>
          <div className="kds-modal-box">
            <h2>{moving.quantity}× {moving.menuItemName}</h2>
            <p>Səhv yerə düşüb? Harada hazırlanmalıdır, onu seç.</p>
            <div className="kds-modal-options">
              {[{ id: null as string | null, icon: KITCHEN_STATION.icon, name: KITCHEN_STATION.name }, ...stations.map((item) => ({ id: item.id as string | null, icon: item.icon || '◆', name: item.name }))]
                .filter((target) => target.id !== (moving.stationId ?? null))
                .map((target) => (
                  <button key={target.id ?? 'kitchen'} type="button" disabled={moveMutation.isPending} onClick={() => moveMutation.mutate({ item: moving, stationId: target.id })}>{target.icon} {target.name}</button>
                ))}
            </div>
            <button type="button" className="kds-tool" onClick={() => setMoving(null)}>Geri</button>
          </div>
        </div>
      )}

      {notice && <div className="kds-toast" role="status">{notice}</div>}
    </main>
  )
}

function StationButton({ active, icon, label, onClick }: { active: boolean; icon: string; label: string; onClick: () => void }) {
  return <button type="button" className={`kds-station-btn ${active ? 'active' : ''}`} aria-pressed={active} onClick={onClick}><span aria-hidden="true">{icon}</span> {label}</button>
}

type OrderTicketProps = {
  order: TrackedOrder
  now: number
  pendingIds: ReadonlySet<string>
  showStation: boolean
  onReady: (orderItemIds: string[]) => void
  onUndo: (orderItemIds: string[]) => void
  onMove?: (item: KitchenOrderLine) => void
}

// "Hazırdır" yoxdur: yemək hələ növbəyə düşməyib, bişirmək tezdir.
function ReservationTicket({ reservation, now }: { reservation: KitchenReservation; now: number }) {
  const untilSend = new Date(reservation.sendAt).getTime() - now
  return (
    <article className={`kds-upcoming-card ${reservation.kitchenIssue ? 'kds-upcoming-issue' : ''}`}>
      <header>
        <span className="kds-ready-table">{reservation.tableNumber}</span>
        <span><b>{clockTime(reservation.startsAt)} · {reservation.partySize} nəfər</b><small>{reservation.customerName}</small></span>
        <span className="kds-upcoming-timer"><small>NÖVBƏYƏ</small><b>{untilSend > 0 ? formatDuration(untilSend) : 'indi'}</b></span>
      </header>
      <ul>
        {reservation.items.map((item, index) => <li key={index}><b>{item.quantity}×</b> {item.menuItemName}{item.notes && <em className="kds-note">⚑ {item.notes}</em>}</li>)}
      </ul>
      {reservation.kitchenIssue && <p>⚠ {kitchenIssueText(reservation.kitchenIssue)}</p>}
    </article>
  )
}

function OrderTicket({ order, now, pendingIds, showStation, onReady, onUndo, onMove }: OrderTicketProps) {
  const waited = now - waitStartOf(order)
  const urgency = urgencyOf(waited / 60000)
  const isNew = order.seenAt > 0 && now - order.seenAt < NEW_BADGE_MS
  const isFreshLine = (item: KitchenOrderLine) => (order.itemSeenAt[item.id] ?? 0) > 0 && now - order.itemSeenAt[item.id] < NEW_BADGE_MS
  const hasFreshAddition = !isNew && order.items.some(isFreshLine)
  // Bişirilən yeməklər yuxarıda, hazır olanlar aşağıda.
  const lines = [...order.items].sort((a, b) => Number(isReady(a)) - Number(isReady(b)))
  const readyCount = lines.filter((item) => isReady(item) || pendingIds.has(item.id)).length
  const waitingIds = lines.filter((item) => !isReady(item) && !pendingIds.has(item.id)).map((item) => item.id)

  return (
    <article className={`kds-ticket kds-ticket-${urgency} ${isNew || hasFreshAddition ? 'kds-ticket-new' : ''}`}>
      <header className="kds-ticket-head">
        <div className="kds-ticket-table"><small>MASA</small><b>{order.tableNumber}</b></div>
        <div className="kds-ticket-meta">
          <b>{order.waiterName}</b>
          <small>#{order.id.slice(0, 6).toUpperCase()} · {clockTime(order.createdAt)}</small>
          {(order.prepaidAmount ?? 0) > 0 && <small className="kds-reserved-tag">◷ REZERV</small>}
        </div>
        <div className="kds-ticket-timer" title={urgency === 'late' ? '20 dəqiqədən çoxdur gözləyir' : urgency === 'warn' ? '10 dəqiqədən çoxdur gözləyir' : 'Təzə sifariş'}>
          <small>{urgency === 'late' ? 'GECİKİR' : 'GÖZLƏYİR'}</small>
          <b>{formatDuration(waited)}</b>
        </div>
        {isNew && <span className="kds-new-badge">YENİ</span>}
        {hasFreshAddition && <span className="kds-new-badge">YENİ ƏLAVƏ</span>}
      </header>

      <div className="kds-progress" aria-label={`${readyCount} / ${lines.length} hazır`}>
        <div className="kds-progress-track"><i style={{ width: `${lines.length ? (readyCount / lines.length) * 100 : 0}%` }} /></div>
        <span>{readyCount} / {lines.length} hazır</span>
      </div>

      <ul className="kds-lines">
        {lines.map((item) => {
          const ready = isReady(item)
          const pending = pendingIds.has(item.id)
          return (
            <li key={item.id} className={`kds-line ${ready ? 'kds-line-done' : ''} ${pending ? 'kds-line-pending' : ''} ${!ready && hasFreshAddition && isFreshLine(item) ? 'kds-line-fresh' : ''}`}>
              <span className="kds-qty">{item.quantity}×</span>
              <div className="kds-line-body">
                <b>{item.menuItemName}</b>
                {showStation && <span className={`kds-line-station ${item.stationId ? 'kds-line-station-own' : ''}`}>{item.stationIcon || (item.stationId ? '◆' : KITCHEN_STATION.icon)} {item.stationName || KITCHEN_STATION.name}</span>}
                {isAddedLater(order, item) && <span className="kds-added">+ ƏLAVƏ · {clockTime(item.sentToKitchenAt)}</span>}
                {(item.redeemedPoints ?? 0) > 0 && <span className="kds-gift">★ HƏDİYYƏ</span>}
                {item.notes && <em className="kds-note">⚑ {item.notes}</em>}
                {!ready && !pending && onMove && <button type="button" className="kds-move" onClick={() => onMove(item)}>⇄ Başqa yerə</button>}
              </div>
              {ready ? (
                <span className="kds-done-mark">✓ Hazır</span>
              ) : pending ? (
                <button type="button" className="kds-undo" onClick={() => onUndo([item.id])} style={{ '--undo-ms': `${UNDO_MS}ms` } as CSSProperties}>
                  Geri al<i />
                </button>
              ) : (
                <button type="button" className="kds-ready-btn" onClick={() => onReady([item.id])} aria-label={`Masa ${order.tableNumber}: ${item.menuItemName} hazırdır`}>
                  Hazırdır
                </button>
              )}
            </li>
          )
        })}
      </ul>

      {waitingIds.length > 1 && (
        <footer className="kds-ticket-foot">
          <button type="button" className="kds-all-btn" onClick={() => onReady(waitingIds)}>Hamısı hazırdır · {waitingIds.length} yemək</button>
        </footer>
      )}
    </article>
  )
}
