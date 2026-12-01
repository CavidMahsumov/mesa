import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Dialog, Snackbar } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import { getCurrentUser } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import { useOrdersHub } from '../kitchen/useOrdersHub'
import {
  amountDue, applyOrderDiscount, cancelOrder, cancelOrderItem, completeOrder, DiscountType, getOpenOrders, getPointsSetting, getServiceChargePercent, getWaiters,
  isAddedLater, KitchenStatus, markOrderItemReady, orderErrorMessage, removeOrderDiscount, setOrderServiceCharge, setPointsSetting,
  setServiceChargePercent, transferTable, type DiscountTypeValue, type OpenOrder, type OpenOrderLine, type PointsSetting, type WaiterOption,
  writeOffOrderItem,
} from './ordersApi'
import '../auth/DashboardPage.css'
import './OrdersPage.css'

const POLL_WHEN_OFFLINE_MS = 15000

type Filter = 'all' | 'ready' | 'cooking'
type Confirm =
  | { kind: 'cancelOrder'; order: OpenOrder }
  | { kind: 'cancelItem'; order: OpenOrder; item: OpenOrderLine }
type Notice = { text: string; tone: 'success' | 'error' }
type PaymentMethod = 'cash' | 'card' | 'mixed'
type Payment = { cashAmount: number; cardAmount: number }

const money = (value: number) => `${value.toFixed(2)} ₼`
const round2 = (value: number) => Math.round(value * 100) / 100
const SERVICE_PRESETS = [0, 5, 10, 12, 15]
const DISCOUNT_PERCENT_PRESETS = [5, 10, 15, 20]
const CASH_NOTES = [5, 10, 20, 50, 100, 200]
const clockTime = (value: string) => new Date(value).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })
const isReady = (item: OpenOrderLine) => item.kitchenStatus === KitchenStatus.Ready

function elapsed(createdAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60000))
  if (minutes < 1) return 'indicə'
  if (minutes < 60) return `${minutes} dəq`
  return `${Math.floor(minutes / 60)} saat ${minutes % 60} dəq`
}

function orderState(order: OpenOrder) {
  const cooking = order.items.filter((item) => !isReady(item))
  return {
    cooking,
    readyCount: order.items.length - cooking.length,
    // Bütün yeməkləri ləğv olunmuş sifariş bağlana bilməz, yalnız ləğv edilə bilər.
    empty: order.items.length === 0,
    canClose: order.items.length > 0 && cooking.length === 0,
  }
}

export default function OrdersPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const token = session?.accessToken ?? ''
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [discountOrderId, setDiscountOrderId] = useState<string | null>(null)
  const [paymentOrderId, setPaymentOrderId] = useState<string | null>(null)
  const [serviceSettingOpen, setServiceSettingOpen] = useState(false)
  const [pointsSettingOpen, setPointsSettingOpen] = useState(false)
  const [transferOrderId, setTransferOrderId] = useState<string | null>(null)
  const [wasteItem, setWasteItem] = useState<{ order: OpenOrder; item: OpenOrderLine } | null>(null)

  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token), enabled: Boolean(token), retry: false })
  const isAdmin = userQuery.data?.roles.includes('Admin') ?? false
  const queryKey = useMemo(() => ['admin-orders', token] as const, [token])
  const refetch = useCallback(() => { void queryClient.invalidateQueries({ queryKey }) }, [queryClient, queryKey])
  const live = useOrdersHub(isAdmin ? token : undefined, refetch)
  const ordersQuery = useQuery({
    queryKey,
    queryFn: () => getOpenOrders(token),
    enabled: isAdmin,
    refetchInterval: live ? false : POLL_WHEN_OFFLINE_MS,
    retry: false,
  })
  const serviceSettingKey = useMemo(() => ['service-charge-setting', token] as const, [token])
  const serviceSettingQuery = useQuery({
    queryKey: serviceSettingKey,
    queryFn: () => getServiceChargePercent(token),
    enabled: isAdmin,
    retry: false,
  })
  const restaurantServicePercent = serviceSettingQuery.data ?? 0
  const pointsKey = useMemo(() => ['points-setting', token] as const, [token])
  const pointsQuery = useQuery({ queryKey: pointsKey, queryFn: () => getPointsSetting(token), enabled: isAdmin, retry: false })
  const pointsSetting = pointsQuery.data
  // Ofisiant siyahısı yalnız ötürmə pəncərəsi açılanda yüklənir.
  const waitersQuery = useQuery({
    queryKey: ['order-waiters', token],
    queryFn: () => getWaiters(token),
    enabled: isAdmin && Boolean(transferOrderId),
    retry: false,
  })

  useEffect(() => {
    if (userQuery.isError) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, navigate, userQuery.isError])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])

  const fail = (fallback: string) => (error: Error) => setNotice({ text: orderErrorMessage(error, fallback), tone: 'error' })
  const completeMutation = useMutation({
    mutationFn: ({ order, payment }: { order: OpenOrder; payment: Payment }) =>
      completeOrder(token, order.id, payment.cashAmount, payment.cardAmount),
    onSuccess: (_, { order, payment }) => {
      setPaymentOrderId(null)
      setMobileDetailOpen(false)
      setNotice({ text: `Masa ${order.tableNumber} — hesab bağlandı · ${paymentLabel(payment)}`, tone: 'success' })
    },
    onError: fail('Hesabı bağlamaq alınmadı. Yenidən cəhd et.'),
    onSettled: refetch,
  })
  const cancelOrderMutation = useMutation({
    mutationFn: (order: OpenOrder) => cancelOrder(token, order.id),
    onSuccess: (_, order) => {
      setConfirm(null)
      setMobileDetailOpen(false)
      setNotice({ text: `Masa ${order.tableNumber} sifarişi ləğv olundu.`, tone: 'success' })
    },
    onError: fail('Sifarişi ləğv etmək alınmadı.'),
    onSettled: refetch,
  })
  const itemReadyMutation = useMutation({
    mutationFn: (item: OpenOrderLine) => markOrderItemReady(token, item.id),
    onSuccess: (_, item) => setNotice({ text: `${item.menuItemName} hazır qeyd olundu — ofisianta bildiriş getdi.`, tone: 'success' }),
    onError: fail('Yeməyi hazır qeyd etmək alınmadı.'),
    onSettled: refetch,
  })
  const cancelItemMutation = useMutation({
    mutationFn: (item: OpenOrderLine) => cancelOrderItem(token, item.id),
    onSuccess: (_, item) => {
      setConfirm(null)
      setNotice({ text: `${item.menuItemName} sifarişdən çıxarıldı.`, tone: 'success' })
    },
    onError: fail('Yeməyi ləğv etmək alınmadı.'),
    onSettled: refetch,
  })
  const wasteMutation = useMutation({
    mutationFn: ({ item, reason }: { item: OpenOrderLine; reason: string }) => writeOffOrderItem(token, item.id, reason),
    onSuccess: (_, { item }) => {
      setWasteItem(null)
      setNotice({ text: `${item.menuItemName} itki kimi silindi və hesabdan çıxdı.`, tone: 'success' })
    },
    onError: fail('Yeməyi silmək alınmadı.'),
    onSettled: refetch,
  })
  const serviceMutation = useMutation({
    mutationFn: ({ order, applied }: { order: OpenOrder; applied: boolean }) => setOrderServiceCharge(token, order.id, applied),
    onSuccess: (_, { order, applied }) => setNotice({ text: `Masa ${order.tableNumber} — servis haqqı ${applied ? 'əlavə olundu' : 'çıxarıldı'}.`, tone: 'success' }),
    onError: fail('Servis haqqını dəyişmək alınmadı.'),
    onSettled: refetch,
  })
  const discountMutation = useMutation({
    mutationFn: ({ order, type, value }: { order: OpenOrder; type: DiscountTypeValue; value: number }) =>
      applyOrderDiscount(token, order.id, type, value),
    onSuccess: (_, { order, type, value }) => {
      setDiscountOrderId(null)
      setNotice({ text: `Masa ${order.tableNumber} — ${type === DiscountType.Percent ? `${value}%` : money(value)} endirim tətbiq olundu.`, tone: 'success' })
    },
    onError: fail('Endirimi tətbiq etmək alınmadı.'),
    onSettled: refetch,
  })
  const removeDiscountMutation = useMutation({
    mutationFn: (order: OpenOrder) => removeOrderDiscount(token, order.id),
    onSuccess: (_, order) => {
      setDiscountOrderId(null)
      setNotice({ text: `Masa ${order.tableNumber} — endirim silindi.`, tone: 'success' })
    },
    onError: fail('Endirimi silmək alınmadı.'),
    onSettled: refetch,
  })
  const serviceSettingMutation = useMutation({
    mutationFn: (percent: number) => setServiceChargePercent(token, percent),
    onSuccess: (percent) => {
      queryClient.setQueryData(serviceSettingKey, percent)
      setServiceSettingOpen(false)
      setNotice({ text: percent > 0 ? `Servis haqqı ${percent}% olaraq təyin edildi. Ofisiantlar artıq onu hesaba əlavə edə bilər.` : 'Servis haqqı söndürüldü.', tone: 'success' })
    },
    onError: fail('Servis faizini yadda saxlamaq alınmadı.'),
  })
  const pointsMutation = useMutation({
    mutationFn: (setting: PointsSetting) => setPointsSetting(token, setting),
    onSuccess: (setting) => {
      queryClient.setQueryData(pointsKey, setting)
      setPointsSettingOpen(false)
      setNotice({ text: setting.enabled ? `Bal sistemi açıqdır: hər bağlanan hesab üçün +${setting.pointsPerOrder} bal.` : 'Bal sistemi söndürüldü. Müştərilər bal qazanmayacaq.', tone: 'success' })
    },
    onError: fail('Bal ayarını yadda saxlamaq alınmadı.'),
  })
  const transferMutation = useMutation({
    mutationFn: ({ order, waiter }: { order: OpenOrder; waiter: WaiterOption }) => transferTable(token, order.tableId, waiter.id),
    onSuccess: (_, { order, waiter }) => {
      setTransferOrderId(null)
      setNotice({ text: `Masa ${order.tableNumber} ${waiter.fullName} adlı ofisianta ötürüldü.`, tone: 'success' })
    },
    onError: fail('Masanı ötürmək alınmadı.'),
    onSettled: refetch,
  })
  const busy = completeMutation.isPending || cancelOrderMutation.isPending || itemReadyMutation.isPending || cancelItemMutation.isPending
    || serviceMutation.isPending || discountMutation.isPending || removeDiscountMutation.isPending || transferMutation.isPending || wasteMutation.isPending

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data])
  const readyOrders = orders.filter((order) => orderState(order).canClose)
  const cookingOrders = orders.filter((order) => orderState(order).cooking.length > 0)
  const openTotal = orders.reduce((sum, order) => sum + amountDue(order), 0)
  const oldest = orders.reduce<OpenOrder | null>((found, order) => !found || order.createdAt < found.createdAt ? order : found, null)

  const query = search.trim().toLocaleLowerCase('az')
  const visibleOrders = orders
    .filter((order) => filter === 'all' || (filter === 'ready' ? orderState(order).canClose : orderState(order).cooking.length > 0))
    .filter((order) => !query || String(order.tableNumber).includes(query) || order.waiterName.toLocaleLowerCase('az').includes(query))
    // Bağlanmağa hazır hesablar yuxarıda — adminin növbəti işi odur.
    .sort((a, b) => Number(orderState(b).canClose) - Number(orderState(a).canClose) || a.createdAt.localeCompare(b.createdAt))
  const selected = visibleOrders.find((order) => order.id === selectedId) ?? visibleOrders[0] ?? null
  // Pəncərə açıq ikən siyahı yenilənsə də, ən son məlumatla işləyirik.
  const discountOrder = orders.find((order) => order.id === discountOrderId) ?? null
  const paymentOrder = orders.find((order) => order.id === paymentOrderId) ?? null
  const transferOrder = orders.find((order) => order.id === transferOrderId) ?? null

  const selectOrder = (orderId: string) => {
    setSelectedId(orderId)
    setMobileDetailOpen(true)
  }


  if (userQuery.isPending) return <main className="admin-loading">Sifarişlər hazırlanır…</main>

  const runConfirm = () => {
    if (!confirm) return
    if (confirm.kind === 'cancelOrder') cancelOrderMutation.mutate(confirm.order)
    else cancelItemMutation.mutate(confirm.item)
  }

  return (
    <AdminLayout
      crumb="Sifarişlər"
      crumbDetail="Açıq hesablar"
      badges={{ orders: readyOrders.length }}
      topbarRight={<span className={`ord-live ${live ? '' : 'ord-live-off'}`}><i /> {live ? 'Canlı yenilənir' : 'Qoşulur…'}</span>}
    >

        {!isAdmin ? (
          <div className="admin-content"><div className="ord-empty"><span className="ord-empty-mark">!</span><b>Bu bölmə admin üçündür</b><small>Sifarişləri bağlamaq üçün admin hesabı ilə daxil ol.</small></div></div>
        ) : (
          <div className="admin-content ord-content">
            <p className="admin-eyebrow">ZALIN CANLI HESABI</p>
            <h1>Sifarişlər.</h1>
            <div className="ord-heading-row">
              <p className="admin-intro">Yeməklər hazır olanda hesabı bağla. Mətbəxdə qalan yeməyi buradan hazır et və ya ləğv et.</p>
              <button type="button" className={`ord-setting-chip ${restaurantServicePercent > 0 ? '' : 'ord-setting-chip-off'}`} onClick={() => setServiceSettingOpen(true)}>
                <span className="ord-setting-icon">%</span>
                <span><small>SERVİS HAQQI</small><b>{serviceSettingQuery.isPending ? '…' : restaurantServicePercent > 0 ? `${restaurantServicePercent}%` : 'Söndürülüb'}</b></span>
                <em>Dəyiş</em>
              </button>
              <button type="button" className={`ord-setting-chip ${pointsSetting?.enabled ? '' : 'ord-setting-chip-off'}`} onClick={() => setPointsSettingOpen(true)}>
                <span className="ord-setting-icon">★</span>
                <span><small>BAL SİSTEMİ</small><b>{pointsQuery.isPending ? '…' : pointsSetting?.enabled ? `+${pointsSetting.pointsPerOrder} / hesab` : 'Söndürülüb'}</b></span>
                <em>Dəyiş</em>
              </button>
            </div>

            <section className="ord-summary" aria-label="Sifariş xülasəsi">
              <article className="ord-summary-hero">
                <span>AÇIQ HESAB</span>
                <b>{money(openTotal)}</b>
                <small>{orders.length} masada ödəniş gözlənilir</small>
              </article>
              <button type="button" className={`ord-summary-card ${readyOrders.length > 0 ? 'ord-summary-ready' : ''} ${filter === 'ready' ? 'ord-summary-active' : ''}`} onClick={() => setFilter(filter === 'ready' ? 'all' : 'ready')}>
                <span>BAĞLANMAĞA HAZIR</span>
                <b>{readyOrders.length}</b>
                <small>{readyOrders.length > 0 ? 'Göstərmək üçün toxun' : 'Hazır hesab yoxdur'}</small>
              </button>
              <button type="button" className={`ord-summary-card ${filter === 'cooking' ? 'ord-summary-active' : ''}`} onClick={() => setFilter(filter === 'cooking' ? 'all' : 'cooking')}>
                <span>MƏTBƏXDƏ</span>
                <b>{cookingOrders.length}</b>
                <small>{cookingOrders.reduce((sum, order) => sum + orderState(order).cooking.length, 0)} yemək bişirilir</small>
              </button>
              <article className="ord-summary-card">
                <span>ƏN KÖHNƏ HESAB</span>
                <b>{oldest ? elapsed(oldest.createdAt, now) : '—'}</b>
                <small>{oldest ? `Masa ${oldest.tableNumber} · ${clockTime(oldest.createdAt)}` : 'Açıq hesab yoxdur'}</small>
              </article>
            </section>

            <div className="ord-toolbar">
              <div className="ord-tabs" role="tablist" aria-label="Sifariş filtri">
                {([['all', 'Hamısı', orders.length], ['ready', 'Hesaba hazır', readyOrders.length], ['cooking', 'Mətbəxdə', cookingOrders.length]] as const).map(([value, label, count]) => (
                  <button key={value} type="button" role="tab" aria-selected={filter === value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
              <label className="ord-search">
                <span aria-hidden="true">⌕</span>
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Masa nömrəsi və ya ofisiant" aria-label="Sifariş axtar" />
                {search && <button type="button" onClick={() => setSearch('')} aria-label="Axtarışı təmizlə">×</button>}
              </label>
            </div>

            {ordersQuery.isPending ? (
              <div className="ord-empty"><span className="ord-spinner" /><b>Sifarişlər yüklənir…</b></div>
            ) : ordersQuery.isError && orders.length === 0 ? (
              <div className="ord-empty"><span className="ord-empty-mark">!</span><b>Sifarişlər görünmədi</b><small>{ordersQuery.error.message}</small><button type="button" className="ord-primary" onClick={() => void ordersQuery.refetch()}>Yenidən yoxla</button></div>
            ) : orders.length === 0 ? (
              <div className="ord-empty"><span className="ord-empty-mark ord-empty-calm">✓</span><b>Bütün hesablar bağlanıb</b><small>Ofisiant yeni sifariş verən kimi burada görünəcək.</small></div>
            ) : (
              <div className="ord-layout">
                <div className="ord-list">
                  {visibleOrders.length === 0 ? (
                    <div className="ord-empty ord-empty-small"><b>Uyğun sifariş yoxdur</b><small>Filtri və ya axtarışı dəyiş.</small></div>
                  ) : visibleOrders.map((order) => (
                    <OrderCard key={order.id} order={order} now={now} selected={selected?.id === order.id} onSelect={() => selectOrder(order.id)} />
                  ))}
                </div>
                {selected && (
                  <div className={`ord-detail ${mobileDetailOpen ? 'ord-detail-open' : ''}`} onClick={(event) => { if (event.target === event.currentTarget) setMobileDetailOpen(false) }}>
                    <OrderReceipt
                      key={selected.id}
                      order={selected}
                      now={now}
                      busy={busy}
                      onClose={() => setMobileDetailOpen(false)}
                      onMarkReady={(item) => itemReadyMutation.mutate(item)}
                      onCancelItem={(item) => setConfirm({ kind: 'cancelItem', order: selected, item })}
                      onWaste={(item) => setWasteItem({ order: selected, item })}
                      onComplete={() => setPaymentOrderId(selected.id)}
                      onCancelOrder={() => setConfirm({ kind: 'cancelOrder', order: selected })}
                      onTransfer={() => setTransferOrderId(selected.id)}
                      restaurantServicePercent={restaurantServicePercent}
                      onToggleService={() => serviceMutation.mutate({ order: selected, applied: !selected.serviceChargeApplied })}
                      onEditDiscount={() => setDiscountOrderId(selected.id)}
                      onOpenServiceSetting={() => setServiceSettingOpen(true)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      <Dialog open={Boolean(discountOrder)} onClose={() => !busy && setDiscountOrderId(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {discountOrder && (
          <DiscountDialog
            key={discountOrder.id}
            order={discountOrder}
            busy={busy}
            onApply={(type, value) => discountMutation.mutate({ order: discountOrder, type, value })}
            onRemove={() => removeDiscountMutation.mutate(discountOrder)}
            onClose={() => setDiscountOrderId(null)}
          />
        )}
      </Dialog>

      <Dialog open={Boolean(paymentOrder)} onClose={() => !busy && setPaymentOrderId(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {paymentOrder && (
          <PaymentDialog
            key={paymentOrder.id}
            order={paymentOrder}
            busy={busy}
            onPay={(payment) => completeMutation.mutate({ order: paymentOrder, payment })}
            onClose={() => setPaymentOrderId(null)}
          />
        )}
      </Dialog>

      <Dialog open={Boolean(transferOrder)} onClose={() => !busy && setTransferOrderId(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {transferOrder && (
          <TransferDialog
            key={transferOrder.id}
            order={transferOrder}
            waiters={waitersQuery.data}
            loadError={waitersQuery.isError}
            busy={busy}
            onTransfer={(waiter) => transferMutation.mutate({ order: transferOrder, waiter })}
            onClose={() => setTransferOrderId(null)}
          />
        )}
      </Dialog>

      <Dialog open={Boolean(wasteItem)} onClose={() => !busy && setWasteItem(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {wasteItem && (
          <WasteDialog
            key={wasteItem.item.id}
            order={wasteItem.order}
            item={wasteItem.item}
            busy={wasteMutation.isPending}
            onWaste={(reason) => wasteMutation.mutate({ item: wasteItem.item, reason })}
            onClose={() => setWasteItem(null)}
          />
        )}
      </Dialog>

      <Dialog open={pointsSettingOpen} onClose={() => !pointsMutation.isPending && setPointsSettingOpen(false)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {pointsSettingOpen && pointsSetting && (
          <PointsSettingDialog
            current={pointsSetting}
            busy={pointsMutation.isPending}
            onSave={(setting) => pointsMutation.mutate(setting)}
            onClose={() => setPointsSettingOpen(false)}
          />
        )}
      </Dialog>

      <Dialog open={serviceSettingOpen} onClose={() => !serviceSettingMutation.isPending && setServiceSettingOpen(false)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {serviceSettingOpen && (
          <ServiceSettingDialog
            current={restaurantServicePercent}
            busy={serviceSettingMutation.isPending}
            onSave={(percent) => serviceSettingMutation.mutate(percent)}
            onClose={() => setServiceSettingOpen(false)}
          />
        )}
      </Dialog>

      <Dialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'ord-dialog' } }}>
        {confirm && <ConfirmBody confirm={confirm} busy={busy} onConfirm={runConfirm} onCancel={() => setConfirm(null)} />}
      </Dialog>

      <Snackbar open={Boolean(notice)} autoHideDuration={4500} onClose={() => setNotice(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <div className={`ord-toast ord-toast-${notice?.tone ?? 'success'}`} role="status">
          <span className="ord-toast-mark">{notice?.tone === 'error' ? '!' : '✓'}</span>
          {notice?.text}
        </div>
      </Snackbar>
    </AdminLayout>
  )
}

function OrderCard({ order, now, selected, onSelect }: { order: OpenOrder; now: number; selected: boolean; onSelect: () => void }) {
  const { cooking, readyCount, canClose, empty } = orderState(order)
  const preview = order.items.slice(0, 3).map((item) => `${item.quantity}× ${item.menuItemName}`).join(' · ')
  return (
    <button type="button" className={`ord-card ${canClose ? 'ord-card-ready' : ''} ${selected ? 'ord-card-selected' : ''}`} onClick={onSelect} aria-pressed={selected}>
      <div className="ord-card-top">
        <span className="ord-table"><small>MASA</small><b>{order.tableNumber}</b></span>
        <span className="ord-card-meta"><b>{order.waiterName}</b><small>{clockTime(order.createdAt)} · {elapsed(order.createdAt, now)}</small></span>
        <span className="ord-card-total">{money(order.totalAmount)}</span>
      </div>
      <div className="ord-card-status">
        {empty ? <span className="ord-badge ord-badge-muted">YEMƏK QALMAYIB</span>
          : canClose ? <span className="ord-badge ord-badge-ready"><i /> HESABA HAZIR</span>
          : <span className="ord-badge ord-badge-cooking">MƏTBƏXDƏ · {cooking.length} yemək</span>}
        <span className="ord-card-progress"><i style={{ width: `${order.items.length ? (readyCount / order.items.length) * 100 : 0}%` }} /></span>
        <small>{readyCount}/{order.items.length}</small>
      </div>
      {preview && <p className="ord-card-items">{preview}{order.items.length > 3 ? ` · +${order.items.length - 3}` : ''}</p>}
    </button>
  )
}

type OrderReceiptProps = {
  order: OpenOrder
  now: number
  busy: boolean
  onClose: () => void
  onMarkReady: (item: OpenOrderLine) => void
  onCancelItem: (item: OpenOrderLine) => void
  onWaste: (item: OpenOrderLine) => void
  onComplete: () => void
  onCancelOrder: () => void
  onTransfer: () => void
  restaurantServicePercent: number
  onToggleService: () => void
  onEditDiscount: () => void
  onOpenServiceSetting: () => void
}

function OrderReceipt({
  order, now, busy, onClose, onMarkReady, onCancelItem, onWaste, onComplete, onCancelOrder, onTransfer,
  restaurantServicePercent, onToggleService, onEditDiscount, onOpenServiceSetting,
}: OrderReceiptProps) {
  const { cooking, canClose, empty } = orderState(order)
  const portions = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const lines = [...order.items].sort((a, b) => Number(isReady(a)) - Number(isReady(b)))

  return (
    <aside className="ord-receipt" aria-label={`Masa ${order.tableNumber} hesabı`}>
      <button type="button" className="ord-receipt-close" onClick={onClose} aria-label="Hesab pəncərəsini gizlət">×</button>
      <header className="ord-receipt-head">
        <span className="ord-receipt-table"><small>MASA</small><b>{order.tableNumber}</b></span>
        <div>
          <p className="admin-eyebrow">HESAB #{order.id.slice(0, 6).toUpperCase()}</p>
          <h2>{order.waiterName}</h2>
          <small>Açılıb {clockTime(order.createdAt)} · {elapsed(order.createdAt, now)}</small>
        </div>
        <button type="button" className="ord-transfer-chip" disabled={busy} onClick={onTransfer} title="Masanı başqa ofisianta ötür">⇄ Ötür</button>
      </header>

      <ol className="ord-steps" aria-label="Sifarişin mərhələləri">
        <li className="done"><i>✓</i><span>Sifariş verildi</span></li>
        <li className={canClose ? 'done' : 'current'}><i>{canClose ? '✓' : '2'}</i><span>{canClose ? 'Mətbəx hazırladı' : 'Mətbəxdə'}</span></li>
        <li className={canClose ? 'current' : ''}><i>3</i><span>Hesab bağlanır</span></li>
      </ol>

      <ul className="ord-lines">
        {lines.map((item) => {
          const ready = isReady(item)
          return (
            <li key={item.id} className={ready ? '' : 'ord-line-cooking'}>
              <span className="ord-line-qty">{item.quantity}×</span>
              <span className="ord-line-name">
                <b>{item.menuItemName}</b>
                <small>{money(item.unitPrice)} · {ready ? <em className="ord-ok">✓ hazırdır</em> : <em className="ord-wait">bişirilir</em>} <i className={`ord-line-station ${item.stationId ? 'own' : ''}`} title="Hazırlanma yeri">{item.stationIcon || (item.stationId ? '◆' : '🍳')} {item.stationName || 'Mətbəx'}</i></small>
                {item.notes && <small className="ord-line-note">“{item.notes}”</small>}
                {(item.redeemedPoints ?? 0) > 0 && <small className="ord-line-gift">★ hədiyyə · {item.redeemedPoints} bal</small>}
                {item.servedAt && <small className="ord-line-served">✓ masaya verildi · {clockTime(item.servedAt)}</small>}
                {item.orderedByCustomer && <small className="ord-line-customer">📱 müştəri QR ilə sifariş edib</small>}
                {isAddedLater(order, item) && <small className="ord-line-added">+ sonradan əlavə · {clockTime(item.sentToKitchenAt)}</small>}
              </span>
              <span className="ord-line-sum">{money(item.unitPrice * item.quantity)}</span>
              {ready && (
                <span className="ord-line-actions">
                  <button type="button" className="ord-mini ord-mini-cancel" disabled={busy} onClick={() => onWaste(item)} title="Hazır yemək itki kimi silinir">İtki kimi sil</button>
                </span>
              )}
              {!ready && (
                <span className="ord-line-actions">
                  <button type="button" className="ord-mini ord-mini-ready" disabled={busy} onClick={() => onMarkReady(item)}>Hazır et</button>
                  <button type="button" className="ord-mini ord-mini-cancel" disabled={busy} onClick={() => onCancelItem(item)}>Ləğv et</button>
                </span>
              )}
            </li>
          )
        })}
        {empty && <li className="ord-lines-empty">Bu sifarişin bütün yeməkləri ləğv olunub.</li>}
      </ul>

      {!empty && (
        <BillBreakdown
          order={order}
          portions={portions}
          busy={busy}
          restaurantServicePercent={restaurantServicePercent}
          onToggleService={onToggleService}
          onEditDiscount={onEditDiscount}
          onOpenServiceSetting={onOpenServiceSetting}
        />
      )}

      {(order.prepaidAmount ?? 0) > 0 && (
        <div className="ord-prepaid">
          <div><span>Cəmi</span><b>{money(order.totalAmount)}</b></div>
          <div><span>◷ Rezervdə ödənilib</span><b>−{money(Math.min(order.prepaidAmount!, order.totalAmount))}</b></div>
        </div>
      )}
      <div className="ord-total">
        <span>{order.discountAmount > 0 || order.serviceChargeApplied ? 'endirim və servis daxil' : `${portions} porsiya`}</span>
        <span>{(order.prepaidAmount ?? 0) > 0 ? 'ÖDƏNİLƏCƏK' : 'CƏMİ'}</span>
        <b>{money(amountDue(order))}</b>
      </div>

      {!canClose && !empty && (
        <p className="ord-hint">
          <b>{cooking.length} yemək hələ mətbəxdədir.</b> Hesabı bağlamaq üçün hamısı hazır olmalıdır — mətbəxi gözlə, ya da yuxarıdan <em>Hazır et</em> / <em>Ləğv et</em>.
        </p>
      )}

      <div className="ord-receipt-actions">
        {empty ? (
          <button type="button" className="ord-primary ord-primary-danger" disabled={busy} onClick={onCancelOrder}>Sifarişi ləğv et</button>
        ) : (
          <button type="button" className="ord-primary ord-close-btn" disabled={busy || !canClose} onClick={onComplete}>
            <span>{canClose ? 'Hesabı bağla' : 'Yeməklər hazırlanır…'}</span>
            <b>{money(amountDue(order))}</b>
          </button>
        )}
        {!empty && <button type="button" className="ord-link-danger" disabled={busy} onClick={onCancelOrder}>Sifarişi ləğv et</button>}
      </div>
    </aside>
  )
}

type BillBreakdownProps = {
  order: OpenOrder
  portions: number
  busy: boolean
  restaurantServicePercent: number
  onToggleService: () => void
  onEditDiscount: () => void
  onOpenServiceSetting: () => void
}

// Ara cəm → endirim → servis. Rəqəmlər serverdən gəlir; burada yalnız göstərilir və dəyişdirmə düymələri var.
function BillBreakdown({ order, portions, busy, restaurantServicePercent, onToggleService, onEditDiscount, onOpenServiceSetting }: BillBreakdownProps) {
  const servicePercent = order.serviceChargeApplied ? order.serviceChargePercent : restaurantServicePercent
  const serviceAvailable = order.serviceChargeApplied || restaurantServicePercent > 0

  return (
    <div className="ord-bill">
      <div className="ord-bill-row">
        <span>Ara cəm <small>· {portions} porsiya</small></span>
        <b>{money(order.subtotal)}</b>
      </div>

      <div className={`ord-bill-row ${order.discountAmount > 0 ? 'ord-bill-discount' : ''}`}>
        <span>
          Endirim
          {order.discountAmount > 0 && <small> · {order.discountType === DiscountType.Percent ? `${order.discountValue}%` : money(order.discountValue)}</small>}
        </span>
        {order.discountAmount > 0
          ? <span className="ord-bill-value-actions"><b>−{money(order.discountAmount)}</b><button type="button" className="ord-bill-link" disabled={busy} onClick={onEditDiscount}>dəyiş</button></span>
          : <button type="button" className="ord-bill-add" disabled={busy} onClick={onEditDiscount}>+ Endirim et</button>}
      </div>

      {serviceAvailable ? (
        <button
          type="button"
          role="switch"
          aria-checked={order.serviceChargeApplied}
          className={`ord-bill-row ord-bill-service ${order.serviceChargeApplied ? 'on' : ''}`}
          disabled={busy}
          onClick={onToggleService}
        >
          <span><i className="ord-switch"><i /></i> Servis haqqı <small>· {servicePercent}%</small></span>
          <b>{order.serviceChargeApplied ? `+${money(order.serviceChargeAmount)}` : 'əlavə et'}</b>
        </button>
      ) : (
        <div className="ord-bill-row ord-bill-muted">
          <span>Servis haqqı <small>· təyin edilməyib</small></span>
          <button type="button" className="ord-bill-link" onClick={onOpenServiceSetting}>faizi təyin et</button>
        </div>
      )}
    </div>
  )
}

type DiscountDialogProps = {
  order: OpenOrder
  busy: boolean
  onApply: (type: DiscountTypeValue, value: number) => void
  onRemove: () => void
  onClose: () => void
}

function DiscountDialog({ order, busy, onApply, onRemove, onClose }: DiscountDialogProps) {
  const [type, setType] = useState<DiscountTypeValue>(order.discountType ?? DiscountType.Percent)
  const [rawValue, setRawValue] = useState(order.discountAmount > 0 ? String(order.discountValue) : '')
  const value = Number(rawValue.replace(',', '.'))
  const valid = Number.isFinite(value) && value > 0 && (type === DiscountType.Amount || value <= 100)

  // Serverin qaydası ilə eyni önbaxış: ara cəm → endirim → servis (endirimdən sonrakı məbləğdən).
  const discount = !valid ? 0 : type === DiscountType.Percent ? round2(order.subtotal * value / 100) : Math.min(round2(value), order.subtotal)
  const afterDiscount = order.subtotal - discount
  const service = order.serviceChargeApplied ? round2(afterDiscount * order.serviceChargePercent / 100) : 0
  const newTotal = afterDiscount + service

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onApply(type, round2(value))
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">%</span>
      <h3>Masa {order.tableNumber} üçün endirim</h3>
      <p>Endirimi yalnız admin verir. Servis haqqı endirimdən sonrakı məbləğdən hesablanır.</p>

      <div className="ord-segment" role="radiogroup" aria-label="Endirim növü">
        <button type="button" role="radio" aria-checked={type === DiscountType.Percent} className={type === DiscountType.Percent ? 'active' : ''} onClick={() => setType(DiscountType.Percent)}>Faizlə (%)</button>
        <button type="button" role="radio" aria-checked={type === DiscountType.Amount} className={type === DiscountType.Amount ? 'active' : ''} onClick={() => setType(DiscountType.Amount)}>Məbləğlə (₼)</button>
      </div>

      <label className="ord-amount-field">
        <input
          autoFocus
          inputMode="decimal"
          value={rawValue}
          onChange={(event) => setRawValue(event.target.value)}
          placeholder={type === DiscountType.Percent ? '10' : '5.00'}
          aria-label={type === DiscountType.Percent ? 'Endirim faizi' : 'Endirim məbləği'}
        />
        <span>{type === DiscountType.Percent ? '%' : '₼'}</span>
      </label>

      {type === DiscountType.Percent && (
        <div className="ord-presets">
          {DISCOUNT_PERCENT_PRESETS.map((preset) => (
            <button key={preset} type="button" className={value === preset ? 'active' : ''} onClick={() => setRawValue(String(preset))}>{preset}%</button>
          ))}
        </div>
      )}

      {rawValue && !valid && <p className="ord-field-error">{type === DiscountType.Percent ? 'Faiz 0-dan böyük və 100-dən kiçik olmalıdır.' : 'Məbləğ 0-dan böyük olmalıdır.'}</p>}

      <div className="ord-preview">
        <div><span>Ara cəm</span><b>{money(order.subtotal)}</b></div>
        <div className="ord-preview-discount"><span>Endirim</span><b>−{money(discount)}</b></div>
        {order.serviceChargeApplied && <div><span>Servis {order.serviceChargePercent}%</span><b>+{money(service)}</b></div>}
        <div className="ord-preview-total">
          <span>Yeni cəm</span>
          <b>{order.totalAmount !== newTotal && <s>{money(order.totalAmount)}</s>}{money(newTotal)}</b>
        </div>
      </div>

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !valid}>{busy ? 'Tətbiq olunur…' : 'Endirimi tətbiq et'}</button>
      </div>
      {order.discountAmount > 0 && <button type="button" className="ord-link-danger ord-discount-remove" disabled={busy} onClick={onRemove}>Endirimi sil</button>}
    </form>
  )
}

function paymentLabel({ cashAmount, cardAmount }: Payment) {
  if (cashAmount === 0 && cardAmount === 0) return 'ödəniş yoxdur'
  if (cashAmount > 0 && cardAmount > 0) return `Nağd ${money(cashAmount)} + Kart ${money(cardAmount)}`
  return cardAmount > 0 ? `Kart ${money(cardAmount)}` : `Nağd ${money(cashAmount)}`
}

type PaymentDialogProps = {
  order: OpenOrder
  busy: boolean
  onPay: (payment: Payment) => void
  onClose: () => void
}

function PaymentDialog({ order, busy, onPay, onClose }: PaymentDialogProps) {
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [rawGiven, setRawGiven] = useState('')
  const [rawCash, setRawCash] = useState('')
  const total = amountDue(order)

  // "Müştəri verdi" yalnız qalığı hesablamaq üçündür, serverə hesabın məbləği gedir. Boş qalsa, tam məbləğ verilib sayılır.
  const given = Number(rawGiven.replace(',', '.'))
  const givenValid = rawGiven.trim() === '' || (Number.isFinite(given) && given >= total)
  const change = rawGiven.trim() !== '' && givenValid ? round2(given - total) : 0

  const mixedCash = Number(rawCash.replace(',', '.'))
  const mixedValid = rawCash.trim() !== '' && Number.isFinite(mixedCash) && mixedCash > 0 && mixedCash < total
  const mixedCard = mixedValid ? round2(total - round2(mixedCash)) : 0

  const valid = method === 'card' || (method === 'cash' ? givenValid : mixedValid)
  const payment: Payment = method === 'cash' ? { cashAmount: total, cardAmount: 0 }
    : method === 'card' ? { cashAmount: 0, cardAmount: total }
    : { cashAmount: round2(mixedCash), cardAmount: mixedCard }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onPay(payment)
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">₼</span>
      <h3>Masa {order.tableNumber} hesabını bağla</h3>
      <p>Ödənişi aldıqdan sonra bağla. Bağlanan hesab açıq sifarişlərdən çıxır və geri qaytarılmır.</p>

      <div className="ord-pay-total"><span>Ödəniləcək · {order.waiterName}</span><b>{money(total)}</b></div>
      {(order.prepaidAmount ?? 0) > 0 && <p className="ord-field-hint">Hesab {money(order.totalAmount)}, rezervdə {money(order.prepaidAmount!)} ödənilib.{total === 0 ? ' Müştəridən pul alınmır.' : ''}{order.prepaidAmount! > order.totalAmount ? ` Artıq qalan ${money(order.prepaidAmount! - order.totalAmount)} müştəriyə qaytarılacaq.` : ''}</p>}

      {total > 0 && <div className="ord-segment ord-segment-3" role="radiogroup" aria-label="Ödəniş üsulu">
        {([['cash', 'Nağd'], ['card', 'Kart'], ['mixed', 'Qarışıq']] as const).map(([value, label]) => (
          <button key={value} type="button" role="radio" aria-checked={method === value} className={method === value ? 'active' : ''} onClick={() => setMethod(value)}>{label}</button>
        ))}
      </div>}

      {total > 0 && method === 'cash' && (
        <>
          <label className="ord-pay-label" htmlFor="ord-pay-given">Müştəri verdi (qalıq üçün, məcburi deyil)</label>
          <label className="ord-amount-field">
            <input id="ord-pay-given" autoFocus inputMode="decimal" value={rawGiven} onChange={(event) => setRawGiven(event.target.value)} placeholder={total.toFixed(2)} />
            <span>₼</span>
          </label>
          <div className="ord-presets">
            {CASH_NOTES.filter((note) => note >= total).slice(0, 4).map((note) => (
              <button key={note} type="button" className={given === note ? 'active' : ''} onClick={() => setRawGiven(String(note))}>{note} ₼</button>
            ))}
          </div>
          {!givenValid && <p className="ord-field-error">Verilən məbləğ hesabdan az ola bilməz.</p>}
          {change > 0 && <div className="ord-preview"><div className="ord-preview-total"><span>Qalıq</span><b>{money(change)}</b></div></div>}
        </>
      )}

      {total > 0 && method === 'card' && <p className="ord-field-hint">{money(total)} kartla ödəniləcək. Məbləği POS terminalda ayrıca keçir.</p>}

      {total > 0 && method === 'mixed' && (
        <>
          <label className="ord-pay-label" htmlFor="ord-pay-cash">Nağd hissə</label>
          <label className="ord-amount-field">
            <input id="ord-pay-cash" autoFocus inputMode="decimal" value={rawCash} onChange={(event) => setRawCash(event.target.value)} placeholder="0.00" />
            <span>₼</span>
          </label>
          {rawCash.trim() !== '' && !mixedValid && <p className="ord-field-error">Nağd hissə 0-dan böyük və {money(total)}-dən kiçik olmalıdır.</p>}
          <div className="ord-preview">
            <div><span>Nağd</span><b>{money(mixedValid ? round2(mixedCash) : 0)}</b></div>
            <div><span>Kart (qalan hissə)</span><b>{money(mixedCard)}</b></div>
          </div>
        </>
      )}

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !valid}>{busy ? 'Bağlanır…' : 'Hesabı bağla'}</button>
      </div>
    </form>
  )
}

function ServiceSettingDialog({ current, busy, onSave, onClose }: { current: number; busy: boolean; onSave: (percent: number) => void; onClose: () => void }) {
  const [rawValue, setRawValue] = useState(String(current))
  const value = Number(rawValue.replace(',', '.'))
  const valid = rawValue.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 30

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onSave(round2(value))
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">%</span>
      <h3>Restoranın servis haqqı</h3>
      <p>Ofisiant masada servis düyməsini açanda bu faiz hesaba əlavə olunur. Artıq açıq olan hesablar köhnə faizlə qalır.</p>

      <label className="ord-amount-field">
        <input autoFocus inputMode="decimal" value={rawValue} onChange={(event) => setRawValue(event.target.value)} aria-label="Servis faizi" />
        <span>%</span>
      </label>

      <div className="ord-presets">
        {SERVICE_PRESETS.map((preset) => (
          <button key={preset} type="button" className={value === preset ? 'active' : ''} onClick={() => setRawValue(String(preset))}>{preset === 0 ? 'Söndür' : `${preset}%`}</button>
        ))}
      </div>

      {!valid && <p className="ord-field-error">Faiz 0 ilə 30 arasında olmalıdır.</p>}
      {valid && value === 0 && <p className="ord-field-hint">0% seçsən, ofisiantlarda servis düyməsi görünməyəcək.</p>}

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !valid}>{busy ? 'Saxlanılır…' : 'Yadda saxla'}</button>
      </div>
    </form>
  )
}

type TransferDialogProps = {
  order: OpenOrder
  waiters: WaiterOption[] | undefined
  loadError: boolean
  busy: boolean
  onTransfer: (waiter: WaiterOption) => void
  onClose: () => void
}

function TransferDialog({ order, waiters, loadError, busy, onTransfer, onClose }: TransferDialogProps) {
  const [waiterId, setWaiterId] = useState<string | null>(null)
  // Masanın indiki ofisiantı siyahıda göstərilmir.
  const options = (waiters ?? []).filter((waiter) => waiter.id !== order.waiterId)
  const chosen = options.find((waiter) => waiter.id === waiterId) ?? null

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (chosen && !busy) onTransfer(chosen)
  }

  return (
    <form className="ord-confirm" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">⇄</span>
      <h3>Masa {order.tableNumber} kimə keçsin?</h3>
      <p>Hesab ({money(order.totalAmount)}) və bütün yeməklər yeni ofisianta keçir. {order.waiterName} bu masanı artıq görməyəcək.</p>

      {loadError ? (
        <p className="ord-field-error">Ofisiantların siyahısı yüklənmədi. Pəncərəni bağlayıb yenidən aç.</p>
      ) : !waiters ? (
        <div className="ord-transfer-loading"><span className="ord-spinner" /></div>
      ) : options.length === 0 ? (
        <p className="ord-field-hint">Başqa aktiv ofisiant yoxdur. Komanda bölməsindən ofisiant əlavə et.</p>
      ) : (
        <div className="ord-transfer-list" role="radiogroup" aria-label="Yeni ofisiant">
          {options.map((waiter) => (
            <button key={waiter.id} type="button" role="radio" aria-checked={waiter.id === waiterId} className={waiter.id === waiterId ? 'active' : ''} onClick={() => setWaiterId(waiter.id)}>
              <i>{waiter.fullName.slice(0, 1).toLocaleUpperCase('az')}</i>
              <span>{waiter.fullName}</span>
            </button>
          ))}
        </div>
      )}

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !chosen}>{busy ? 'Ötürülür…' : chosen ? `Ötür → ${chosen.fullName.split(/\s+/)[0]}` : 'Ofisiant seç'}</button>
      </div>
    </form>
  )
}

const WASTE_REASONS = ['Yerə düşdü', 'Müştəri geri qaytardı', 'Səhv bişirilib', 'Keyfiyyətsiz']

function WasteDialog({ order, item, busy, onWaste, onClose }: { order: OpenOrder; item: OpenOrderLine; busy: boolean; onWaste: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const valid = reason.trim().length > 0 && reason.trim().length <= 200

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onWaste(reason.trim())
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-danger">×</span>
      <h3>“{item.menuItemName}” itki kimi silinsin?</h3>
      <p>Masa {order.tableNumber} hesabından {money(item.unitPrice * item.quantity)} çıxacaq. Yemək artıq bişib — ərzaq anbara qayıtmır, itki kimi yazılır.{(item.redeemedPoints ?? 0) > 0 ? ` ${item.redeemedPoints} bal müştəriyə qayıdacaq.` : ''}</p>
      <label className="ord-pay-label" htmlFor="ord-waste-reason">Səbəb</label>
      <label className="ord-amount-field ord-waste-field">
        <input id="ord-waste-reason" autoFocus maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Məsələn: yerə düşdü" />
      </label>
      <div className="ord-presets">
        {WASTE_REASONS.map((preset) => <button key={preset} type="button" className={reason === preset ? 'active' : ''} onClick={() => setReason(preset)}>{preset}</button>)}
      </div>
      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary ord-primary-danger" disabled={busy || !valid}>{busy ? 'Silinir…' : 'İtki kimi sil'}</button>
      </div>
    </form>
  )
}

const POINTS_PRESETS = [1, 3, 5, 10, 20]

function PointsSettingDialog({ current, busy, onSave, onClose }: { current: PointsSetting; busy: boolean; onSave: (setting: PointsSetting) => void; onClose: () => void }) {
  const [enabled, setEnabled] = useState(current.enabled)
  const [rawValue, setRawValue] = useState(String(current.pointsPerOrder))
  const value = Number(rawValue)
  const [gameEnabled, setGameEnabled] = useState(current.gameEnabled ?? true)
  const [rawGame, setRawGame] = useState(String(current.gamePoints ?? 5))
  const gameValue = Number(rawGame)
  const inRange = (points: number) => Number.isInteger(points) && points >= 1 && points <= 1000
  // Söndürülən hissənin xanası yoxlanmır — köhnə qiyməti saxlanılır.
  const valid = (!enabled || inRange(value)) && (!enabled || !gameEnabled || inRange(gameValue))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid || busy) return
    onSave({
      enabled,
      pointsPerOrder: inRange(value) ? value : current.pointsPerOrder,
      gameEnabled,
      gamePoints: inRange(gameValue) ? gameValue : current.gamePoints ?? 5,
    })
  }

  return (
    <form className="ord-confirm ord-discount" onSubmit={submit}>
      <span className="ord-confirm-mark ord-confirm-ok">★</span>
      <h3>Bal sistemi</h3>
      <p>Hesab bağlananda masada QR ilə sifariş vermiş hər qeydiyyatlı müştəriyə bu qədər bal yazılır. Qonaqlar bal qazanmır.</p>

      <div className="ord-segment" role="radiogroup" aria-label="Bal sistemi">
        <button type="button" role="radio" aria-checked={enabled} className={enabled ? 'active' : ''} onClick={() => setEnabled(true)}>Açıq</button>
        <button type="button" role="radio" aria-checked={!enabled} className={!enabled ? 'active' : ''} onClick={() => setEnabled(false)}>Söndürülüb</button>
      </div>

      {enabled && (
        <>
          <label className="ord-amount-field">
            <input autoFocus inputMode="numeric" value={rawValue} onChange={(event) => setRawValue(event.target.value.replace(/\D/g, ''))} aria-label="Hər hesab üçün bal" />
            <span>bal</span>
          </label>
          <div className="ord-presets">
            {POINTS_PRESETS.map((preset) => (
              <button key={preset} type="button" className={value === preset ? 'active' : ''} onClick={() => setRawValue(String(preset))}>+{preset}</button>
            ))}
          </div>
          {!inRange(value) && <p className="ord-field-error">Bal 1 ilə 1000 arasında olmalıdır.</p>}

          <button type="button" role="switch" aria-checked={gameEnabled} className={`ord-bill-row ord-bill-service ord-game-switch ${gameEnabled ? 'on' : ''}`} onClick={() => setGameEnabled(!gameEnabled)}>
            <span><i className="ord-switch"><i /></i> Yemək gözləyərkən oyun</span>
            <b>{gameEnabled ? 'açıqdır' : 'söndürülüb'}</b>
          </button>
          {gameEnabled && (
            <>
              <label className="ord-amount-field">
                <input inputMode="numeric" value={rawGame} onChange={(event) => setRawGame(event.target.value.replace(/\D/g, ''))} aria-label="Oyunda udana bal" />
                <span>bal</span>
              </label>
              {inRange(gameValue)
                ? <p className="ord-field-hint">Hədəfə çatan və ya rekordunu yeniləyən müştəriyə hər hesabda bir dəfə +{gameValue} bal. Balı çox olana oyun çətinləşir.</p>
                : <p className="ord-field-error">Bal 1 ilə 1000 arasında olmalıdır.</p>}
            </>
          )}
        </>
      )}

      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="ord-primary" disabled={busy || !valid}>{busy ? 'Saxlanılır…' : 'Yadda saxla'}</button>
      </div>
    </form>
  )
}

function ConfirmBody({ confirm, busy, onConfirm, onCancel }: { confirm: Confirm; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const { order } = confirm
  if (confirm.kind === 'cancelOrder') {
    const notReady = order.items.filter((item) => !isReady(item)).length
    const ready = order.items.length - notReady
    return (
      <div className="ord-confirm">
        <span className="ord-confirm-mark ord-confirm-danger">!</span>
        <h3>Masa {order.tableNumber} sifarişi ləğv olunsun?</h3>
        <p>
          {notReady > 0 ? `Bişirilməmiş ${notReady} yeməyin inqrediyentləri anbara qaytarılacaq. ` : ''}
          {ready > 0 ? `Artıq hazır olan ${ready} yemək geri qaytarılmır. ` : ''}
          Bu əməliyyat geri alınmır.
        </p>
        <div className="ord-confirm-actions">
          <button type="button" className="ord-secondary" onClick={onCancel} disabled={busy}>Geri</button>
          <button type="button" className="ord-primary ord-primary-danger" onClick={onConfirm} disabled={busy}>{busy ? 'Ləğv olunur…' : 'Bəli, ləğv et'}</button>
        </div>
      </div>
    )
  }
  return (
    <div className="ord-confirm">
      <span className="ord-confirm-mark ord-confirm-danger">×</span>
      <h3>“{confirm.item.menuItemName}” ləğv olunsun?</h3>
      <p>{confirm.item.quantity} porsiya sifarişdən çıxacaq, məbləğ {money(confirm.item.unitPrice * confirm.item.quantity)} azalacaq və inqrediyentlər anbara qaytarılacaq.</p>
      <div className="ord-confirm-actions">
        <button type="button" className="ord-secondary" onClick={onCancel} disabled={busy}>Geri</button>
        <button type="button" className="ord-primary ord-primary-danger" onClick={onConfirm} disabled={busy}>{busy ? 'Ləğv olunur…' : 'Bəli, ləğv et'}</button>
      </div>
    </div>
  )
}
