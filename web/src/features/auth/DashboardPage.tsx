import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, PointerEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import { useOrdersHub } from '../kitchen/useOrdersHub'
import { getReservations, isActiveReservation, ReservationStatus, type Reservation } from '../reservations/reservationsApi'
import { TableQr } from '../tables/TableQr'
import FirstSteps from '../restaurant/FirstSteps'
import { createTable, deleteTable, getCurrentUser, getTables, regenerateTableQr, updateTable } from './authApi'
import { useAuthStore } from './authStore'
import type { RestaurantTable, TableWriteRequest } from './authTypes'
import './DashboardPage.css'
import './FloorMap.css'
import './FloorMapControls.css'

const POLL_WHEN_OFFLINE_MS = 15000
// Rezervə bu qədər qalanda boş masa planda "rezerv" rəngini alır.
const RESERVED_SOON_MS = 2 * 60 * 60 * 1000
const clockTime = (value: string) => new Date(value).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })
const money = (value: number) => `${value.toFixed(2)} ₼`
const isOccupied = (table: RestaurantTable) => Boolean(table.currentWaiterId)
// Bütün yeməkləri hazır olan dolu masa — admin hesabı bağlaya bilər.
const isReadyToClose = (table: RestaurantTable) => isOccupied(table) && (table.cookingItemCount ?? 0) === 0

function elapsedSince(value: string | null | undefined, now: number) {
  if (!value) return '—'
  const minutes = Math.max(0, Math.floor((now - new Date(value).getTime()) / 60000))
  if (minutes < 1) return 'indicə'
  if (minutes < 60) return `${minutes} dəq`
  return `${Math.floor(minutes / 60)} saat ${minutes % 60} dəq`
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const session = useAuthStore((state) => state.session)
  const queryClient = useQueryClient()
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null)
  const [arrangeMode, setArrangeMode] = useState(false)
  const [draggingTableId, setDraggingTableId] = useState<string | null>(null)
  const [tablePositions, setTablePositions] = useState<Record<string, { x: number; y: number }>>({})
  const [newTableNumber, setNewTableNumber] = useState('')
  const [newTableCapacity, setNewTableCapacity] = useState('4')
  const [managementMessage, setManagementMessage] = useState('')
  const tablesQueryKey = ['tables', session?.accessToken] as const
  const isAdmin = session?.roles.includes('Admin') ?? false
  const clearSession = useAuthStore((state) => state.clearSession)
  const currentUserQuery = useQuery({
    queryKey: ['auth', 'me', session?.accessToken],
    queryFn: () => getCurrentUser(session!.accessToken),
    enabled: Boolean(session?.accessToken),
    retry: false,
  })
  const [now, setNow] = useState(() => Date.now())
  // Sifariş açılanda/bağlananda zal planı canlı yenilənir; bağlantı yoxdursa, arabir sorğu edilir.
  const refetchTables = useCallback(() => { void queryClient.invalidateQueries({ queryKey: ['tables'] }); void queryClient.invalidateQueries({ queryKey: ['floor-reservations'] }) }, [queryClient])
  const live = useOrdersHub(isAdmin ? session?.accessToken : undefined, refetchTables)
  const tablesQuery = useQuery({
    queryKey: tablesQueryKey,
    queryFn: () => getTables(session!.accessToken),
    enabled: Boolean(session?.accessToken && currentUserQuery.data),
    refetchInterval: live ? false : POLL_WHEN_OFFLINE_MS,
    retry: false,
  })
  // Növbəti 24 saatın aktiv rezervləri (və hələ davam edənlər).
  const reservationsQuery = useQuery({
    queryKey: ['floor-reservations', session?.accessToken],
    queryFn: () => getReservations(session!.accessToken, new Date(Date.now() - 12 * 60 * 60 * 1000), new Date(Date.now() + 24 * 60 * 60 * 1000)),
    enabled: Boolean(session?.accessToken && isAdmin),
    refetchInterval: live ? 60000 : POLL_WHEN_OFFLINE_MS,
    retry: false,
  })
  const activeReservations = (reservationsQuery.data ?? []).filter(isActiveReservation)
  const reservationsOf = (tableId: string) => activeReservations.filter((reservation) => reservation.tableId === tableId)
  const reservedSoon = (tableId: string) => reservationsOf(tableId).find((reservation) => new Date(reservation.startsAt).getTime() - now < RESERVED_SOON_MS)
  const createTableMutation = useMutation({
    mutationFn: (request: TableWriteRequest) => createTable(session!.accessToken, request),
    onSuccess: (createdTable) => {
      queryClient.setQueryData<RestaurantTable[]>(tablesQueryKey, (current) => [...(current ?? []), createdTable])
      setSelectedTableId(createdTable.id)
      setNewTableNumber(String(createdTable.number + 1))
      setManagementMessage(`Masa ${createdTable.number} əlavə edildi.`)
    },
    onError: (error) => setManagementMessage(
      error.message.toLowerCase().includes('already in use')
        ? 'Bu masa nömrəsi artıq istifadə olunur.'
        : 'Masanı əlavə etmək mümkün olmadı. Yenidən cəhd et.',
    ),
  })
  const updateTableMutation = useMutation({
    mutationFn: ({ tableId, request }: { tableId: string; request: TableWriteRequest }) =>
      updateTable(session!.accessToken, tableId, request),
    onSuccess: (updatedTable) => {
      queryClient.setQueryData<RestaurantTable[]>(tablesQueryKey, (current) =>
        current?.map((table) => table.id === updatedTable.id ? updatedTable : table),
      )
      setTablePositions((positions) => {
        const next = { ...positions }
        delete next[updatedTable.id]
        return next
      })
      setManagementMessage(`Masa ${updatedTable.number} yeniləndi.`)
    },
    onError: (error, variables) => {
      setTablePositions((positions) => {
        const next = { ...positions }
        delete next[variables.tableId]
        return next
      })
      setManagementMessage(
        error.message.toLowerCase().includes('already in use')
          ? 'Bu masa nömrəsi artıq istifadə olunur.'
          : 'Masa məlumatlarını yadda saxlamaq mümkün olmadı. Yenidən cəhd et.',
      )
    },
  })

  const regenerateQrMutation = useMutation({
    mutationFn: (table: RestaurantTable) => regenerateTableQr(session!.accessToken, table.id),
    onSuccess: ({ qrToken }, table) => {
      queryClient.setQueryData<RestaurantTable[]>(tablesQueryKey, (current) =>
        current?.map((item) => item.id === table.id ? { ...item, qrToken } : item),
      )
      setManagementMessage(`Masa ${table.number} üçün yeni QR yaradıldı. Köhnə QR artıq işləmir — yenisini çap et.`)
    },
    onError: () => setManagementMessage('QR kodu yeniləmək mümkün olmadı. Yenidən cəhd et.'),
  })

  const deleteTableMutation = useMutation({
    mutationFn: (table: RestaurantTable) => deleteTable(session!.accessToken, table.id),
    onSuccess: (_, table) => {
      queryClient.setQueryData<RestaurantTable[]>(tablesQueryKey, (current) => current?.filter((item) => item.id !== table.id))
      setSelectedTableId(null)
      setManagementMessage(`Masa ${table.number} silindi. QR kodu artıq işləmir.`)
    },
    onError: (error) => setManagementMessage(error.message),
  })

  useEffect(() => {
    if (currentUserQuery.isError) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, currentUserQuery.isError, navigate])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])

  const tables = (tablesQuery.data ?? []).map((table) => {
    const position = tablePositions[table.id]
    return position ? { ...table, positionX: position.x, positionY: position.y } : table
  })

  const selectedTable = tables.find((table) => table.id === selectedTableId)
  const availableSeats = tables.reduce((total, table) => total + table.capacity, 0)
  const occupiedTables = tables.filter(isOccupied)
  const readyTables = tables.filter(isReadyToClose)
  const openBillsTotal = occupiedTables.reduce((total, table) => total + (table.openOrderTotal ?? 0), 0)

  const saveDraggedTable = () => {
    if (!draggingTableId || !session?.accessToken) return
    const table = tables.find((item) => item.id === draggingTableId)
    const position = tablePositions[draggingTableId]
    if (!table || !position) {
      setDraggingTableId(null)
      return
    }
    setManagementMessage(`Masa ${table.number} üçün yeni yer yadda saxlanır…`)
    updateTableMutation.mutate({
      tableId: table.id,
      request: { number: table.number, capacity: table.capacity, positionX: position.x, positionY: position.y },
    })
    setDraggingTableId(null)
  }

  const handleCreateTable = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const number = Number(newTableNumber || (Math.max(0, ...tables.map((table) => table.number)) + 1))
    const capacity = Number(newTableCapacity)
    if (!Number.isInteger(number) || number <= 0 || !Number.isInteger(capacity) || capacity <= 0) {
      setManagementMessage('Masa nömrəsi və oturacaq sayı müsbət tam ədəd olmalıdır.')
      return
    }
    const candidates = Array.from({ length: 20 }, (_, index) => ({
      x: 16 + (index % 5) * 17,
      y: 25 + Math.floor(index / 5) * 19,
    }))
    const position = candidates.find((candidate) =>
      tables.every((table) => Math.hypot(table.positionX - candidate.x, table.positionY - candidate.y) > 13),
    ) ?? { x: 50, y: 50 }
    setManagementMessage('')
    createTableMutation.mutate({ number, capacity, positionX: position.x, positionY: position.y })
  }

  const handleUpdateTable = (table: RestaurantTable, request: TableWriteRequest) => {
    setManagementMessage('')
    updateTableMutation.mutate({ tableId: table.id, request })
  }

  const moveTable = (event: PointerEvent<HTMLDivElement>) => {
    if (!arrangeMode || !draggingTableId) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.max(7, Math.min(93, ((event.clientX - bounds.left) / bounds.width) * 100))
    const y = Math.max(12, Math.min(88, ((event.clientY - bounds.top) / bounds.height) * 100))
    setTablePositions((positions) => ({ ...positions, [draggingTableId]: { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) } }))
  }

  if (session?.roles.includes('Kitchen') && !isAdmin) {
    return <Navigate to="/kitchen" replace />
  }

  if (currentUserQuery.isPending) {
    return <main className="admin-loading">Məlumatlar hazırlanır…</main>
  }

  const user = currentUserQuery.data

  return (
    <AdminLayout crumb="Zal və masalar" crumbDetail="Ümumi baxış" topbarRight={<span>Zalın gündəlik görünüşü</span>}>
        <div className="admin-content">
          <p className="admin-eyebrow">RESTORANIN GÜNLÜK AXINI</p>
          <h1>Xoş gəldin, {user?.fullName?.split(' ')[0] ?? 'komanda'}.</h1>
          <p className="admin-intro">Restoranın gündəlik işlərini buradan idarə edə bilərsən.</p>
          {isAdmin && tablesQuery.data && <FirstSteps token={session!.accessToken} hasTables={tables.length > 0} />}
          <div className="admin-summary-grid">
            <article><span>DOLU MASALAR</span><b>{tablesQuery.data ? `${occupiedTables.length} / ${tables.length}` : '—'}</b><small>{tablesQuery.isError ? 'Masa siyahısı yüklənmədi' : `${tables.length - occupiedTables.length} masa boşdur · ${availableSeats} oturacaq`}</small></article>
            <article><span>AÇIQ HESABLAR</span><b>{tablesQuery.data ? money(openBillsTotal) : '—'}</b><small>{readyTables.length > 0 ? `${readyTables.length} masa hesaba hazırdır` : 'Ödəniş gözləyən məbləğ'}</small></article>
            <article><span>SEÇİLİ MASA</span><b>{selectedTable ? `Masa ${selectedTable.number}` : '—'}</b><small>{selectedTable ? `${selectedTable.capacity} nəfərlik` : 'Xəritədən masa seç'}</small></article>
          </div>
          <section className="tables-panel" aria-labelledby="tables-heading">
            <div className="tables-panel-heading">
              <div><p className="admin-eyebrow">MƏKANIN CANLI PLANI</p><h2 id="tables-heading">Zal planı</h2></div>
              <div className="floor-map-heading-side">
                <span className={`floor-map-live ${live ? '' : 'floor-map-live-off'}`}><i /> {live ? 'CANLI YENİLƏNİR' : 'QOŞULUR…'}</span>
                <span className="tables-total">{tables.length} masa</span>
              </div>
            </div>
            {tablesQuery.isPending ? (
              <p className="tables-message">Masalar yüklənir…</p>
            ) : tablesQuery.isError ? (
              <p className="tables-message tables-error">Masa siyahısı hazırda göstərilə bilmir. Bir az sonra yenidən yoxla.</p>
            ) : (
              <div className="floor-map-layout">
                <div className="floor-map-main">
                <div className="floor-map-legend"><span className="floor-legend-states"><span><i className="legend-table-dot" /> Boş</span><span><i className="legend-table-dot legend-occupied" /> Dolu</span><span><i className="legend-table-dot legend-ready" /> Hesaba hazır</span><span><i className="legend-table-dot legend-reserved" /> Rezerv</span><span>📱 QR sifarişi</span></span><span>{arrangeMode ? 'Masanı basıb saxla və istədiyin yerə sürüşdür' : 'Masaya toxunaraq məlumatlarına bax'}</span></div>
                <div className={`restaurant-floor-map ${arrangeMode ? 'restaurant-floor-map-arrange' : ''}`} aria-label="Restoranın masa planı" onPointerMove={moveTable} onPointerUp={() => { if (draggingTableId) saveDraggedTable() }} onPointerCancel={() => setDraggingTableId(null)}>
                <div className="floor-window-rail"><i /><i /><i /><span>PƏNCƏRƏLƏR</span></div>
                <div className="floor-service-counter"><span>BAR</span><i /><i /><i /><i /></div>
                <div className="floor-walkway" aria-hidden="true"><span>KEÇİD</span></div>
                <div className="floor-map-entrance"><span>GİRİŞ</span><i /></div>
                {tables.map((table) => (
                  <button
                    className={`floor-table-node ${isReadyToClose(table) ? 'floor-table-node-ready' : isOccupied(table) ? 'floor-table-node-occupied' : reservedSoon(table.id) ? 'floor-table-node-reserved' : ''} ${selectedTableId === table.id ? 'floor-table-node-selected' : ''} ${draggingTableId === table.id ? 'floor-table-node-dragging' : ''}`}
                    key={table.id}
                    type="button"
                    style={{ left: `${table.positionX}%`, top: `${table.positionY}%` }}
                    onClick={() => setSelectedTableId(table.id)}
                    onPointerDown={(event) => {
                      setSelectedTableId(table.id)
                      if (arrangeMode) {
                        event.preventDefault()
                        event.currentTarget.setPointerCapture(event.pointerId)
                        setDraggingTableId(table.id)
                      }
                    }}
                    aria-pressed={selectedTableId === table.id}
                    aria-label={`Masa ${table.number}, ${table.capacity} nəfərlik, ${isOccupied(table) ? `dolu — ${table.currentWaiterName ?? 'ofisiant'}, ${money(table.openOrderTotal ?? 0)}` : reservedSoon(table.id) ? `rezerv ${clockTime(reservedSoon(table.id)!.startsAt)}` : 'boş'}`}
                    aria-grabbed={draggingTableId === table.id}
                  >
                    <span className={`floor-table-shape ${table.capacity > 4 ? 'floor-table-shape-large' : ''}`}>
                      {Array.from({ length: Math.min(table.capacity, 8) }, (_, index) => {
                        const angle = (index * 2 * Math.PI) / Math.min(table.capacity, 8)
                        const radius = table.capacity > 4 ? 36 : 31
                        const left = 50 + Math.cos(angle) * radius
                        const top = 50 + Math.sin(angle) * radius
                        return <i className="floor-table-seat" key={index} style={{ left: `${left}%`, top: `${top}%`, transform: 'translate(-50%, -50%)' }} />
                      })}
                      <b>{String(table.number).padStart(2, '0')}</b>
                    </span>
                    <span className="floor-table-label">
                      {isOccupied(table) ? <>{(table.customerItemCount ?? 0) > 0 ? '📱 ' : ''}{table.currentWaiterName?.split(' ')[0] ?? 'Dolu'} · <b>{money(table.openOrderTotal ?? 0)}</b></> : reservedSoon(table.id) ? <>◷ <b>{clockTime(reservedSoon(table.id)!.startsAt)}</b></> : `${table.capacity} yer`}
                    </span>
                  </button>
                ))}
                {tables.length === 0 && <div className="floor-empty-map-message">İlk masanı sağ paneldən əlavə et.</div>}
                </div>
                <div className="floor-map-footer">
                  <span><i /> {tables.length} aktiv masa</span>
                  <span>{updateTableMutation.isPending ? 'Masa məlumatı saxlanılır…' : `${occupiedTables.length} dolu · ${tables.length - occupiedTables.length} boş`}</span>
                </div>
                </div>
                <aside className="floor-control-panel" aria-label="Masa idarəetmə paneli">
                  <div className="floor-control-top"><span className="floor-control-icon">⌘</span><div><small>ZALIN TƏNZİMLƏNMƏSİ</small><h3>Masa düzülüşü</h3></div></div>
                  <p className="floor-control-description">Masaları zal planında istədiyin yerə yerləşdir və məkanın görünüşünü özünə uyğun qur.</p>
                  {isAdmin && <button className={`arrange-mode-toggle ${arrangeMode ? 'arrange-mode-active' : ''}`} type="button" onClick={() => { setArrangeMode((value) => !value); setDraggingTableId(null) }} aria-pressed={arrangeMode}>
                    <span className="arrange-toggle-mark">{arrangeMode ? '✓' : '↔'}</span><span><b>{arrangeMode ? 'Zal düzülüşü aktivdir' : 'Düzülüşü dəyiş'}</b><small>{arrangeMode ? 'Sürüşdürərək masa yerini dəyiş' : 'Masaları sürüşdürməyi aç'}</small></span><i className="arrange-toggle-track"><i /></i>
                  </button>}
                  <div className="floor-panel-divider" />
                  {selectedTable ? <TableDetailsEditor key={selectedTable.id} table={selectedTable} reservations={reservationsOf(selectedTable.id)} onOpenReservations={() => navigate('/reservations')} now={now} canEdit={isAdmin} saving={updateTableMutation.isPending} onSave={(request) => handleUpdateTable(selectedTable, request)} onOpenBill={() => navigate('/orders')} deleting={deleteTableMutation.isPending} onDelete={() => deleteTableMutation.mutate(selectedTable)} regeneratingQr={regenerateQrMutation.isPending} onRegenerateQr={() => regenerateQrMutation.mutate(selectedTable)} /> :<div className="floor-panel-empty"><span>◎</span><b>Masa seçilməyib</b><small>Məlumatına baxmaq üçün xəritədən masa seç.</small></div>}
                  {isAdmin && tables.length > 0 && <a className="floor-qr-print-all" href="/qr-codes" target="_blank" rel="noopener">⌗ Bütün masaların QR kodunu çap et</a>}
                  <div className="floor-panel-divider" />
                  {isAdmin && <form className="floor-create-form" onSubmit={handleCreateTable}>
                    <div className="floor-create-heading"><span>+</span><b>Yeni masa əlavə et</b></div>
                    <label>Masa nömrəsi<input type="number" min="1" value={newTableNumber} placeholder={String(Math.max(0, ...tables.map((table) => table.number)) + 1)} onChange={(event) => setNewTableNumber(event.target.value)} /></label>
                    <label>Oturacaq sayı<input type="number" min="1" max="20" value={newTableCapacity} onChange={(event) => setNewTableCapacity(event.target.value)} /></label>
                    <button type="submit" disabled={createTableMutation.isPending}>{createTableMutation.isPending ? 'Əlavə olunur…' : 'Masa əlavə et'}</button>
                  </form>}
                  {managementMessage && <p className={`floor-management-message ${updateTableMutation.isError || createTableMutation.isError || deleteTableMutation.isError ? 'floor-management-error' : ''}`} role="status">{managementMessage}</p>}
                  {arrangeMode && <p className="floor-drag-hint">✦ Masanın üzərində basıb saxla, sonra yeni yerə çək.</p>}
                  {!isAdmin && <p className="floor-drag-hint">Masa düzülüşünü və məlumatlarını yalnız admin dəyişə bilər.</p>}
                </aside>
              </div>
            )}
          </section>
        </div>
    </AdminLayout>
  )
}

type TableDetailsEditorProps = {
  table: RestaurantTable
  reservations: Reservation[]
  onOpenReservations: () => void
  now: number
  canEdit: boolean
  saving: boolean
  onSave: (request: TableWriteRequest) => void
  onOpenBill: () => void
  deleting: boolean
  onDelete: () => void
  regeneratingQr: boolean
  onRegenerateQr: () => void
}

function TableDetailsEditor({ table, reservations, onOpenReservations, now, canEdit, saving, onSave, onOpenBill, deleting, onDelete, regeneratingQr, onRegenerateQr }: TableDetailsEditorProps) {
  const [number, setNumber] = useState(String(table.number))
  const [capacity, setCapacity] = useState(String(table.capacity))
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsedNumber = Number(number)
    const parsedCapacity = Number(capacity)
    if (!Number.isInteger(parsedNumber) || parsedNumber <= 0 || !Number.isInteger(parsedCapacity) || parsedCapacity <= 0) return
    onSave({
      number: parsedNumber,
      capacity: parsedCapacity,
      positionX: table.positionX,
      positionY: table.positionY,
    })
  }

  return (
    <div className="floor-selected-details">
      <div className="floor-selected-heading"><span className="selected-table-icon">{String(table.number).padStart(2, '0')}</span><div><small>SEÇİLMİŞ MASA</small><b>Masa {table.number}</b></div></div>
      {isOccupied(table) ? (
        <div className={`floor-occupancy-card ${isReadyToClose(table) ? 'floor-occupancy-ready' : ''}`}>
          <span className="floor-occupancy-status"><i /> {isReadyToClose(table) ? 'HESABA HAZIR' : `MƏTBƏXDƏ · ${table.cookingItemCount} yemək`}</span>
          <dl>
            <div><dt>Ofisiant</dt><dd>{table.currentWaiterName ?? '—'}</dd></div>
            <div><dt>Açılıb</dt><dd>{elapsedSince(table.openedAt, now)} əvvəl</dd></div>
            {(table.customerItemCount ?? 0) > 0 && <div><dt>QR sifarişi</dt><dd>📱 {table.customerItemCount} yemək</dd></div>}
            <div><dt>Hesab</dt><dd>{money(table.openOrderTotal ?? 0)}</dd></div>
          </dl>
          {canEdit && <button type="button" onClick={onOpenBill}>Hesaba bax →</button>}
        </div>
      ) : (
        <div className="floor-occupancy-card floor-occupancy-free"><span className="floor-occupancy-status"><i /> BOŞ MASA</span><small>{table.capacity} nəfərlik · müştəri gözləyir</small></div>
      )}
      {reservations.length > 0 && (
        <div className="floor-reservations">
          <b>◷ Rezervlər</b>
          <ul>
            {reservations.map((reservation) => (
              <li key={reservation.id}>
                <span>{clockTime(reservation.startsAt)}{reservation.endsAt ? `–${clockTime(reservation.endsAt)}` : ' · vaxtsız'}</span>
                <small>{reservation.customerName} · {reservation.partySize} nəfər{reservation.status === ReservationStatus.Seated ? ' · masadadır' : ''}</small>
              </li>
            ))}
          </ul>
          {canEdit && <button type="button" onClick={onOpenReservations}>Rezervləri idarə et →</button>}
        </div>
      )}
      <div className="floor-coordinate-row"><span>X mövqeyi</span><b>{table.positionX.toFixed(1)}%</b><span>Y mövqeyi</span><b>{table.positionY.toFixed(1)}%</b></div>
      {canEdit && <form className="floor-edit-form" onSubmit={submit}>
        <label>Masa nömrəsi<input type="number" min="1" value={number} onChange={(event) => setNumber(event.target.value)} /></label>
        <label>Oturacaq sayı<input type="number" min="1" max="20" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label>
        <button type="submit" disabled={saving}>{saving ? 'Saxlanılır…' : 'Məlumatları saxla'}</button>
        {confirmDelete ? (
          <span className="floor-delete-confirm">
            <small>Masa {table.number} silinsin? QR kodu işləməyəcək.</small>
            <button type="button" className="floor-delete" disabled={deleting} onClick={onDelete}>{deleting ? 'Silinir…' : 'Bəli, sil'}</button>
            <button type="button" className="floor-delete-cancel" disabled={deleting} onClick={() => setConfirmDelete(false)}>Saxla</button>
          </span>
        ) : <button type="button" className="floor-delete" onClick={() => setConfirmDelete(true)}>Masanı sil</button>}
      </form>}
      {canEdit && table.qrToken && (
        <div className="floor-qr-card">
          <TableQr qrToken={table.qrToken} size={112} label={`Masa ${table.number} QR kodu`} />
          <div className="floor-qr-body">
            <b>Masanın QR kodu</b>
            <small>Müştəri mesa tətbiqində oxudanda bu masadan sifariş verir.</small>
            <div className="floor-qr-actions">
              <a href={`/qr-codes?table=${table.id}`} target="_blank" rel="noopener">Çap et</a>
              {confirmRegenerate ? (
                <button type="button" className="floor-qr-danger" disabled={regeneratingQr} onClick={() => { onRegenerateQr(); setConfirmRegenerate(false) }}>
                  {regeneratingQr ? 'Yenilənir…' : 'Bəli, köhnəni etibarsız et'}
                </button>
              ) : (
                <button type="button" onClick={() => setConfirmRegenerate(true)}>QR-ı yenilə</button>
              )}
            </div>
            {confirmRegenerate && <small className="floor-qr-warning">Masadakı köhnə QR dərhal işləməz olacaq. Yenisini çap edib dəyişməlisən.</small>}
          </div>
        </div>
      )}
    </div>
  )
}
