import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Dialog, Snackbar } from '@mui/material'
import AdminLayout from '../admin/AdminLayout'
import { useAuthStore } from '../auth/authStore'
import { useOrdersHub } from '../kitchen/useOrdersHub'
import {
  cancelReservation, changeReservationEnd, getReservations, getReservationSetting, isActiveReservation, kitchenIssueText, markReservationNoShow,
  ReservationPaymentStatus, ReservationStatus, seatReservation, setReservationSetting, type Reservation, type ReservationSetting,
} from './reservationsApi'
import '../auth/DashboardPage.css'
import '../orders/OrdersPage.css'
import './ReservationsPage.css'

const POLL_WHEN_OFFLINE_MS = 15000
const MINUTE = 60000

type Notice = { text: string; tone: 'success' | 'error' }
type Confirm = { kind: 'cancel' | 'noShow'; reservation: Reservation }

const money = (value: number) => `${value.toFixed(2)} ₼`
const clockTime = (value: string) => new Date(value).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
const pad = (value: number) => String(value).padStart(2, '0')
const dateInputValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const dateTimeInputValue = (date: Date) => `${dateInputValue(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`

const WEEKDAYS = ['bazar', 'bazar ertəsi', 'çərşənbə axşamı', 'çərşənbə', 'cümə axşamı', 'cümə', 'şənbə']
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']

function dayTitle(day: Date, today: Date) {
  const difference = Math.round((day.getTime() - today.getTime()) / 86400000)
  const label = difference === 0 ? 'Bu gün' : difference === 1 ? 'Sabah' : difference === -1 ? 'Dünən' : null
  const full = `${day.getDate()} ${MONTHS[day.getMonth()]}, ${WEEKDAYS[day.getDay()]}`
  return label ? `${label} · ${full}` : full
}

const STATUS_LABELS: Record<number, { text: string; tone: string }> = {
  [ReservationStatus.Confirmed]: { text: 'GÖZLƏNİLİR', tone: 'wait' },
  [ReservationStatus.Seated]: { text: 'MASADADIR', tone: 'seated' },
  [ReservationStatus.Completed]: { text: 'BİTİB', tone: 'done' },
  [ReservationStatus.Cancelled]: { text: 'LƏĞV OLUNUB', tone: 'off' },
  [ReservationStatus.NoShow]: { text: 'GƏLMƏDİ', tone: 'off' },
}

function paymentText(reservation: Reservation) {
  if (reservation.paidAmount === 0) return 'ödənişsiz'
  switch (reservation.paymentStatus) {
    case ReservationPaymentStatus.Refunded: return `${money(reservation.refundedAmount)} qaytarılıb`
    case ReservationPaymentStatus.Kept: return `${money(reservation.paidAmount)} restoranda qalıb`
    case ReservationPaymentStatus.Applied:
      return reservation.refundedAmount > 0
        ? `${money(reservation.paidAmount - reservation.refundedAmount)} hesaba, ${money(reservation.refundedAmount)} qaytarılıb`
        : `${money(reservation.paidAmount)} hesabdan çıxılıb`
    default: return `${money(reservation.paidAmount)} ödənilib`
  }
}

function startsInText(minutes: number) {
  if (minutes < 0) return `${-minutes} dəq gecikir`
  if (minutes < 60) return `${minutes} dəq sonra`
  return minutes < 24 * 60 ? `${Math.floor(minutes / 60)} saat sonra` : ''
}

export default function ReservationsPage() {
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const token = session?.accessToken ?? ''
  const isAdmin = session?.roles.includes('Admin') ?? false
  const [day, setDay] = useState(() => startOfDay(new Date()))
  const [now, setNow] = useState(() => Date.now())
  const [settingOpen, setSettingOpen] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [endFor, setEndFor] = useState<Reservation | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const today = startOfDay(new Date(now))

  const queryKey = useMemo(() => ['reservations', token, dateInputValue(day)] as const, [token, day])
  const refetch = useCallback(() => { void queryClient.invalidateQueries({ queryKey: ['reservations', token] }) }, [queryClient, token])
  const live = useOrdersHub(isAdmin ? token : undefined, refetch)
  const reservationsQuery = useQuery({
    queryKey,
    queryFn: () => getReservations(token, day, addDays(day, 1)),
    enabled: isAdmin,
    refetchInterval: live ? false : POLL_WHEN_OFFLINE_MS,
    retry: false,
  })
  const settingKey = useMemo(() => ['reservation-setting', token] as const, [token])
  const settingQuery = useQuery({ queryKey: settingKey, queryFn: () => getReservationSetting(token), enabled: isAdmin, retry: false })
  const setting = settingQuery.data

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])

  const fail = (error: Error) => setNotice({ text: error.message || 'Əməliyyat alınmadı. Yenidən cəhd et.', tone: 'error' })
  const seatMutation = useMutation({
    mutationFn: (reservation: Reservation) => seatReservation(token, reservation.id),
    onSuccess: (_, reservation) => setNotice({
      text: `${reservation.customerName} — Masa ${reservation.tableNumber}.${reservation.paidAmount > 0 ? ' Ödədiyi məbləğ hesabdan çıxılacaq.' : ''}`,
      tone: 'success',
    }),
    onError: fail,
    onSettled: refetch,
  })
  const confirmMutation = useMutation({
    mutationFn: ({ kind, reservation }: Confirm) => kind === 'cancel' ? cancelReservation(token, reservation.id) : markReservationNoShow(token, reservation.id),
    onSuccess: (_, { kind, reservation }) => setNotice({
      text: kind === 'cancel' ? `${reservation.customerName} — rezerv ləğv olundu, pul qaytarıldı.` : `${reservation.customerName} gəlmədi kimi qeyd olundu.`,
      tone: 'success',
    }),
    onError: fail,
    onSettled: () => { setConfirm(null); refetch() },
  })
  const endMutation = useMutation({
    mutationFn: ({ reservation, endsAt }: { reservation: Reservation; endsAt: string | null }) => changeReservationEnd(token, reservation.id, endsAt),
    onSuccess: ({ warnings }, { endsAt }) => {
      setEndFor(null)
      if (warnings.length > 0) setNotice({ text: `Vaxt dəyişdi. Diqqət: ${warnings.join(' ')}`, tone: 'error' })
      else setNotice({ text: endsAt ? `Masa saat ${clockTime(endsAt)} olana qədər tutulub.` : 'Rezerv vaxtsızdır: hesab bağlanana qədər masa tutulur.', tone: 'success' })
    },
    onError: fail,
    onSettled: refetch,
  })
  const settingMutation = useMutation({
    mutationFn: (value: ReservationSetting) => setReservationSetting(token, value),
    onSuccess: (value) => {
      queryClient.setQueryData(settingKey, value)
      setSettingOpen(false)
      setNotice({ text: value.enabled ? 'Onlayn rezerv açıqdır — müştərilər tətbiqdən masa seçə bilər.' : 'Onlayn rezerv söndürüldü. Mövcud rezervlər qalır.', tone: 'success' })
    },
    onError: fail,
  })
  const busy = seatMutation.isPending || confirmMutation.isPending || endMutation.isPending

  const reservations = reservationsQuery.data ?? []
  const active = reservations.filter(isActiveReservation)
  const closed = reservations.filter((reservation) => !isActiveReservation(reservation))
  const guests = active.reduce((sum, reservation) => sum + reservation.partySize, 0)
  const prepaid = active.reduce((sum, reservation) => sum + reservation.paidAmount, 0)
  const issues = active.filter((reservation) => reservation.kitchenIssue).length
  const next = active.find((reservation) => reservation.status === ReservationStatus.Confirmed && new Date(reservation.startsAt).getTime() > now)

  return (
    <AdminLayout
      crumb="Rezervlər"
      crumbDetail="Masa rezervasiyaları"
      topbarRight={<span className={`ord-live ${live ? '' : 'ord-live-off'}`}><i /> {live ? 'Canlı yenilənir' : 'Qoşulur…'}</span>}
    >
      {!isAdmin ? (
        <div className="admin-content"><div className="ord-empty"><span className="ord-empty-mark">!</span><b>Bu bölmə admin üçündür</b><small>Rezervləri idarə etmək üçün admin hesabı ilə daxil ol.</small></div></div>
      ) : (
        <div className="admin-content ord-content">
          <p className="admin-eyebrow">TƏTBİQDƏN GƏLƏN REZERVLƏR</p>
          <h1>Rezervlər.</h1>
          <div className="ord-heading-row">
            <p className="admin-intro">Müştəri gələndə <b>Gəldi</b> düyməsinə toxun. Seçdiyi yeməklər mətbəxə vaxtında özü düşür.</p>
            <button type="button" className={`ord-setting-chip ${setting?.enabled ? '' : 'ord-setting-chip-off'}`} disabled={!setting} onClick={() => setSettingOpen(true)}>
              <span className="ord-setting-icon">◷</span>
              <span><small>ONLAYN REZERV</small><b>{settingQuery.isPending ? '…' : setting?.enabled ? `Depozit ${money(setting.deposit)}` : 'Söndürülüb'}</b></span>
              <em>Dəyiş</em>
            </button>
          </div>

          {setting && !setting.enabled && (
            <p className="rsv-off-note">Onlayn rezerv söndürülüb — restoran müştəri tətbiqində görünmür. Yuxarıdakı düymə ilə aça bilərsən.</p>
          )}

          <div className="rsv-day-nav">
            <button type="button" onClick={() => setDay(addDays(day, -1))} aria-label="Əvvəlki gün">←</button>
            <b>{dayTitle(day, today)}</b>
            <button type="button" onClick={() => setDay(addDays(day, 1))} aria-label="Növbəti gün">→</button>
            {day.getTime() !== today.getTime() && <button type="button" className="rsv-today" onClick={() => setDay(today)}>Bu gün</button>}
            <input type="date" value={dateInputValue(day)} onChange={(event) => { if (event.target.value) setDay(startOfDay(new Date(`${event.target.value}T00:00`))) }} aria-label="Tarix seç" />
          </div>

          <section className="ord-summary" aria-label="Günün xülasəsi">
            <article className="ord-summary-hero"><span>AKTİV REZERV</span><b>{active.length}</b><small>{guests} nəfər</small></article>
            <article className="ord-summary-card"><span>NÖVBƏTİ</span><b>{next ? clockTime(next.startsAt) : '—'}</b><small>{next ? `Masa ${next.tableNumber} · ${next.partySize} nəfər` : 'Gözlənilən rezerv yoxdur'}</small></article>
            <article className="ord-summary-card"><span>QABAQCADAN ÖDƏNİLİB</span><b>{money(prepaid)}</b><small>Aktiv rezervlər üzrə</small></article>
            <article className={`ord-summary-card ${issues > 0 ? 'rsv-summary-issue' : ''}`}><span>DİQQƏT TƏLƏB EDİR</span><b>{issues}</b><small>{issues > 0 ? 'Yeməyi mətbəxə düşməyib' : 'Problem yoxdur'}</small></article>
          </section>

          {reservationsQuery.isPending ? (
            <div className="ord-empty"><span className="ord-spinner" /><b>Rezervlər yüklənir…</b></div>
          ) : reservationsQuery.isError && reservations.length === 0 ? (
            <div className="ord-empty"><span className="ord-empty-mark">!</span><b>Rezervlər görünmədi</b><small>{reservationsQuery.error.message}</small><button type="button" className="ord-primary" onClick={() => void reservationsQuery.refetch()}>Yenidən yoxla</button></div>
          ) : reservations.length === 0 ? (
            <div className="ord-empty"><span className="ord-empty-mark ord-empty-calm">◷</span><b>Bu gün üçün rezerv yoxdur</b><small>Müştəri tətbiqdən masa seçən kimi burada görünəcək.</small></div>
          ) : (
            <>
              <div className="rsv-list">
                {active.map((reservation) => (
                  <ReservationCard
                    key={reservation.id}
                    reservation={reservation}
                    now={now}
                    busy={busy}
                    onSeat={() => seatMutation.mutate(reservation)}
                    onChangeEnd={() => setEndFor(reservation)}
                    onCancel={() => setConfirm({ kind: 'cancel', reservation })}
                    onNoShow={() => setConfirm({ kind: 'noShow', reservation })}
                  />
                ))}
              </div>
              {closed.length > 0 && (
                <section className="rsv-closed">
                  <h2>Bağlanmış rezervlər</h2>
                  <ul>
                    {closed.map((reservation) => (
                      <li key={reservation.id}>
                        <b>{clockTime(reservation.startsAt)}</b>
                        <span>Masa {reservation.tableNumber} · {reservation.customerName} · {reservation.partySize} nəfər</span>
                        <em className={`rsv-status rsv-status-${STATUS_LABELS[reservation.status]?.tone}`}>{STATUS_LABELS[reservation.status]?.text}</em>
                        <small>{paymentText(reservation)}</small>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      )}

      <Dialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {confirm && (
          <div className="ord-confirm">
            <span className="ord-confirm-mark ord-confirm-danger">{confirm.kind === 'cancel' ? '×' : '!'}</span>
            <h3>{confirm.kind === 'cancel' ? 'Rezerv ləğv olunsun?' : 'Müştəri gəlmədi?'}</h3>
            <p>
              {confirm.reservation.customerName} · Masa {confirm.reservation.tableNumber} · {clockTime(confirm.reservation.startsAt)}.{' '}
              {confirm.kind === 'cancel'
                ? `Restoran ləğv etdiyi üçün ${money(confirm.reservation.paidAmount)} müştəriyə tam qaytarılacaq.`
                : `Masa boşalacaq, ${money(confirm.reservation.paidAmount)} restoranda qalacaq.`}
            </p>
            <div className="ord-confirm-actions">
              <button type="button" className="ord-secondary" onClick={() => setConfirm(null)} disabled={busy}>Geri</button>
              <button type="button" className="ord-primary ord-primary-danger" onClick={() => confirmMutation.mutate(confirm)} disabled={busy}>{busy ? 'Göndərilir…' : confirm.kind === 'cancel' ? 'Bəli, ləğv et' : 'Bəli, gəlmədi'}</button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog open={Boolean(endFor)} onClose={() => !busy && setEndFor(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {endFor && <EndDialog key={endFor.id} reservation={endFor} busy={busy} onSave={(endsAt) => endMutation.mutate({ reservation: endFor, endsAt })} onClose={() => setEndFor(null)} />}
      </Dialog>

      <Dialog open={settingOpen} onClose={() => !settingMutation.isPending && setSettingOpen(false)} fullWidth maxWidth="sm" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {settingOpen && setting && <SettingDialog current={setting} busy={settingMutation.isPending} onSave={(value) => settingMutation.mutate(value)} onClose={() => setSettingOpen(false)} />}
      </Dialog>

      <Snackbar open={Boolean(notice)} autoHideDuration={6000} onClose={() => setNotice(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <div className={`ord-toast ord-toast-${notice?.tone ?? 'success'}`} role="status">
          <span className="ord-toast-mark">{notice?.tone === 'error' ? '!' : '✓'}</span>
          {notice?.text}
        </div>
      </Snackbar>
    </AdminLayout>
  )
}

type ReservationCardProps = {
  reservation: Reservation
  now: number
  busy: boolean
  onSeat: () => void
  onChangeEnd: () => void
  onCancel: () => void
  onNoShow: () => void
}

function ReservationCard({ reservation, now, busy, onSeat, onChangeEnd, onCancel, onNoShow }: ReservationCardProps) {
  const status = STATUS_LABELS[reservation.status]
  const waiting = reservation.status === ReservationStatus.Confirmed
  const startsIn = Math.round((new Date(reservation.startsAt).getTime() - now) / MINUTE)
  const late = waiting && startsIn < 0
  const hasBill = Boolean(reservation.restaurantOrderId)

  return (
    <article className={`rsv-card ${late ? 'rsv-card-late' : ''} ${reservation.kitchenIssue ? 'rsv-card-issue' : ''}`}>
      <div className="rsv-time">
        <b>{clockTime(reservation.startsAt)}</b>
        <small>{reservation.endsAt ? `bitir ${clockTime(reservation.endsAt)}` : 'vaxtsız'}</small>
        {waiting && <em>{startsInText(startsIn)}</em>}
      </div>
      <div className="rsv-body">
        <header>
          <span className="rsv-table"><small>MASA</small><b>{reservation.tableNumber}</b></span>
          <div>
            <h3>{reservation.customerName}</h3>
            <small>{reservation.partySize} nəfər · <a href={`tel:${reservation.customerPhone}`}>{reservation.customerPhone}</a></small>
          </div>
          <em className={`rsv-status rsv-status-${status?.tone}`}>{status?.text}</em>
        </header>
        {reservation.notes && <p className="rsv-notes">“{reservation.notes}”</p>}
        <p className="rsv-payment">{paymentText(reservation)}{hasBill ? ' · hesabı açıqdır' : ''}</p>
        {reservation.items.length > 0 && (
          <div className="rsv-items">
            <span>{reservation.items.map((item) => `${item.quantity}× ${item.menuItemName}${item.notes ? ` (${item.notes})` : ''}`).join(' · ')}</span>
            <small>{money(reservation.itemsTotal)} · {reservation.sentToKitchenAt ? `mətbəxə düşüb ${clockTime(reservation.sentToKitchenAt)}` : 'vaxtı çatanda mətbəxə düşəcək'}</small>
          </div>
        )}
        {reservation.kitchenIssue && <p className="rsv-issue">⚠ Yeməklər mətbəxə düşmədi: {kitchenIssueText(reservation.kitchenIssue)}</p>}
        <div className="rsv-actions">
          {waiting && <button type="button" className="rsv-btn rsv-btn-main" disabled={busy} onClick={onSeat}>✓ Gəldi</button>}
          <button type="button" className="rsv-btn" disabled={busy} onClick={onChangeEnd}>◷ Vaxtı dəyiş</button>
          {late && !hasBill && <button type="button" className="rsv-btn" disabled={busy} onClick={onNoShow}>Gəlmədi</button>}
          {!hasBill && <button type="button" className="rsv-btn rsv-btn-danger" disabled={busy} onClick={onCancel}>Ləğv et</button>}
        </div>
      </div>
    </article>
  )
}

function EndDialog({ reservation, busy, onSave, onClose }: { reservation: Reservation; busy: boolean; onSave: (endsAt: string | null) => void; onClose: () => void }) {
  const start = new Date(reservation.startsAt)
  const [openEnded, setOpenEnded] = useState(reservation.endsAt === null)
  const [value, setValue] = useState(() => dateTimeInputValue(reservation.endsAt ? new Date(reservation.endsAt) : new Date(start.getTime() + 120 * MINUTE)))
  const end = value ? new Date(value) : null
  const valid = openEnded || Boolean(end && end.getTime() > start.getTime())
  const shift = (minutes: number) => { if (end) setValue(dateTimeInputValue(new Date(end.getTime() + minutes * MINUTE))) }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onSave(openEnded || !end ? null : end.toISOString())
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">◷</span>
      <h3>Masa {reservation.tableNumber} nə vaxta qədər tutulsun?</h3>
      <p>{reservation.customerName} · başlanğıc {clockTime(reservation.startsAt)}. Hesab bağlananda masa onsuz da dərhal boşalır.</p>

      <div className="ord-segment" role="radiogroup" aria-label="Rezervin bitməsi">
        <button type="button" role="radio" aria-checked={!openEnded} className={openEnded ? '' : 'active'} onClick={() => setOpenEnded(false)}>Vaxt təyin et</button>
        <button type="button" role="radio" aria-checked={openEnded} className={openEnded ? 'active' : ''} onClick={() => setOpenEnded(true)}>Vaxtsız</button>
      </div>

      {openEnded ? (
        <p className="ord-field-hint">Hesab bağlanana qədər bu masa başqa müştəriyə rezerv olunmayacaq.</p>
      ) : (
        <>
          <label className="ord-amount-field rsv-end-field">
            <input type="datetime-local" value={value} onChange={(event) => setValue(event.target.value)} aria-label="Bitmə vaxtı" />
          </label>
          <div className="ord-presets">
            {[-30, 30, 60, 120].map((minutes) => <button key={minutes} type="button" onClick={() => shift(minutes)}>{minutes > 0 ? '+' : '−'}{Math.abs(minutes)} dəq</button>)}
          </div>
          {!valid && <p className="ord-field-error">Bitmə vaxtı başlanğıcdan sonra olmalıdır.</p>}
        </>
      )}

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !valid}>{busy ? 'Saxlanılır…' : 'Yadda saxla'}</button>
      </div>
    </form>
  )
}

type SettingKey = Exclude<keyof ReservationSetting, 'enabled'>
type SettingField = { key: SettingKey; label: string; unit: string; min: number; max: number; hint: string }
const SETTING_FIELDS: SettingField[] = [
  { key: 'deposit', label: 'Depozit', unit: '₼', min: 0, max: 10000, hint: 'Yemək seçilməyəndə ödənilir' },
  { key: 'prepayPercent', label: 'Qabaqcadan ödəniş', unit: '%', min: 0, max: 100, hint: 'Yemək seçiləndə məbləğin faizi' },
  { key: 'freeCancelHours', label: 'Pulsuz ləğv', unit: 'saat', min: 0, max: 168, hint: 'Bundan gec ləğvdə pul qalır' },
  { key: 'durationMinutes', label: 'Rezerv müddəti', unit: 'dəq', min: 30, max: 720, hint: 'Masa bu qədər tutulur' },
  { key: 'kitchenLeadMinutes', label: 'Mətbəxə bildiriş', unit: 'dəq', min: 0, max: 240, hint: 'Gəlişdən nə qədər əvvəl düşsün' },
]

function SettingDialog({ current, busy, onSave, onClose }: { current: ReservationSetting; busy: boolean; onSave: (value: ReservationSetting) => void; onClose: () => void }) {
  const [enabled, setEnabled] = useState(current.enabled)
  const [raw, setRaw] = useState<Record<SettingKey, string>>(() => ({
    deposit: String(current.deposit),
    prepayPercent: String(current.prepayPercent),
    freeCancelHours: String(current.freeCancelHours),
    durationMinutes: String(current.durationMinutes),
    kitchenLeadMinutes: String(current.kitchenLeadMinutes),
  }))
  const numberOf = (key: SettingKey) => Number(raw[key].replace(',', '.'))
  const fieldValid = ({ key, min, max }: SettingField) => {
    const value = numberOf(key)
    return raw[key].trim() !== '' && value >= min && value <= max && (key === 'deposit' || Number.isInteger(value))
  }
  const valid = SETTING_FIELDS.every(fieldValid)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid || busy) return
    onSave({
      enabled,
      deposit: numberOf('deposit'),
      prepayPercent: numberOf('prepayPercent'),
      freeCancelHours: numberOf('freeCancelHours'),
      durationMinutes: numberOf('durationMinutes'),
      kitchenLeadMinutes: numberOf('kitchenLeadMinutes'),
    })
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">◷</span>
      <h3>Onlayn rezerv qaydaları</h3>
      <p>Ödəniş, ləğv və müddət qaydaları yalnız yeni rezervlərə aiddir — mövcud rezervlər öz qaydası ilə qalır.</p>

      <div className="ord-segment" role="radiogroup" aria-label="Onlayn rezerv">
        <button type="button" role="radio" aria-checked={enabled} className={enabled ? 'active' : ''} onClick={() => setEnabled(true)}>Açıq</button>
        <button type="button" role="radio" aria-checked={!enabled} className={enabled ? '' : 'active'} onClick={() => setEnabled(false)}>Söndürülüb</button>
      </div>

      <div className="rsv-settings">
        {SETTING_FIELDS.map((field) => (
          <label key={field.key} className={fieldValid(field) ? '' : 'rsv-setting-bad'}>
            <span>{field.label}<small>{fieldValid(field) ? field.hint : `${field.min}–${field.max} arasında olmalıdır`}</small></span>
            <span className="rsv-setting-input"><input inputMode="decimal" value={raw[field.key]} onChange={(event) => setRaw({ ...raw, [field.key]: event.target.value })} /><i>{field.unit}</i></span>
          </label>
        ))}
      </div>

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !valid}>{busy ? 'Saxlanılır…' : 'Yadda saxla'}</button>
      </div>
    </form>
  )
}
