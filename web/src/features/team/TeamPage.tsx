import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Dialog, Snackbar } from '@mui/material'
import { Link, useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import { getCurrentUser, getMenuCategories, getMenuItems } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import { errorStatus } from '../kitchen/kitchenApi'
import {
  createStaff, createStation, DEFAULT_STATION_ICON, generatePassword, getStaff, getStations, KITCHEN_STATION,
  PASSWORD_RULES, positionFromKey, positionKey, positionOptions, resetStaffPassword, setStaffActive, setStaffShift, setStationActive,
  STATION_ICONS, stationLabel, teamErrorMessage, updateStaffRole, updateStation,
  type PositionOption, type StaffCreate, type StaffMember, type Station, type StationWrite,
} from './teamApi'
import '../stock/StockPage.css'
import './TeamPage.css'

type Tab = 'staff' | 'stations'
type Filter = 'all' | 'Waiter' | 'Kitchen' | 'Admin' | 'inactive'
type Notice = { text: string; tone: 'success' | 'error' }
// Şifrə yalnız bir dəfə — yaradılanda və ya yenilənəndə — göstərilir ki, admin işçiyə versin.
type Handoff = { fullName: string; email: string; password: string; position: PositionOption | undefined; fresh: boolean }
type Confirm =
  | { kind: 'staff-active'; member: StaffMember }
  | { kind: 'staff-role'; member: StaffMember; key: string }
  | { kind: 'station-active'; station: Station }

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('az') || '?'

export default function TeamPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const token = session?.accessToken ?? ''

  const [tab, setTab] = useState<Tab>('staff')
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [passwordFor, setPasswordFor] = useState<StaffMember | null>(null)
  const [stationEditing, setStationEditing] = useState<Station | 'new' | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [handoff, setHandoff] = useState<Handoff | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token), enabled: Boolean(token), retry: false })
  const isAdmin = userQuery.data?.roles.includes('Admin') ?? false
  const enabled = isAdmin
  const staffQuery = useQuery({ queryKey: ['team', 'staff', token], queryFn: () => getStaff(token), enabled, retry: false })
  const stationsQuery = useQuery({ queryKey: ['stations', token], queryFn: () => getStations(token), enabled, retry: false })
  const categoriesQuery = useQuery({ queryKey: ['menu', token, 'categories'], queryFn: () => getMenuCategories(token), enabled, retry: false })
  const itemsQuery = useQuery({ queryKey: ['menu', token, 'items'], queryFn: () => getMenuItems(token), enabled, retry: false })

  useEffect(() => {
    if (userQuery.isError || errorStatus(staffQuery.error) === 401) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, navigate, userQuery.isError, staffQuery.error])

  const staff = useMemo(() => staffQuery.data ?? [], [staffQuery.data])
  const stations = useMemo(() => stationsQuery.data ?? [], [stationsQuery.data])
  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data])
  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data])
  const options = useMemo(() => positionOptions(stations), [stations])
  const myId = userQuery.data?.userId ?? session?.userId ?? ''

  const activeStaff = staff.filter((member) => member.isActive)
  const activeAdmins = activeStaff.filter((member) => member.role === 'Admin').length
  const countOf = (role: StaffMember['role']) => activeStaff.filter((member) => member.role === role).length

  // Hər yer üçün: neçə kateqoriya, neçə yemək (yeməyin öz seçimi və ya kateqoriyadan) və neçə işçi.
  const usage = useMemo(() => {
    const categoryStation = new Map(categories.map((category) => [category.id, category.stationId ?? null]))
    const map = new Map<string | null, { categories: string[]; items: number; staff: number }>()
    const entry = (id: string | null) => {
      if (!map.has(id)) map.set(id, { categories: [], items: 0, staff: 0 })
      return map.get(id)!
    }
    categories.filter((category) => category.isActive).forEach((category) => entry(category.stationId ?? null).categories.push(category.name))
    items.forEach((item) => { entry(item.stationId ?? categoryStation.get(item.menuCategoryId) ?? null).items += 1 })
    staff.filter((member) => member.isActive && member.role === 'Kitchen').forEach((member) => { entry(member.stationId).staff += 1 })
    return map
  }, [categories, items, staff])

  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['team'] }) }
  const refreshStations = () => { void queryClient.invalidateQueries({ queryKey: ['stations'] }); refresh() }
  const fail = (fallback: string, conflict?: string) => (error: Error) => setNotice({ text: teamErrorMessage(error, fallback, conflict), tone: 'error' })
  const optionOf = (member: Pick<StaffMember, 'role' | 'stationId'>) => options.find((option) => option.key === positionKey(member))

  const createMutation = useMutation({
    mutationFn: (request: StaffCreate) => createStaff(token, request),
    onSuccess: (member, request) => {
      setCreating(false)
      setHandoff({ fullName: member.fullName, email: member.email, password: request.password, position: optionOf(request), fresh: true })
    },
    onError: fail('İşçini əlavə etmək alınmadı.', 'Bu email ilə artıq hesab var — başqa email yaz.'),
    onSettled: refresh,
  })
  const roleMutation = useMutation({
    mutationFn: ({ member, key }: { member: StaffMember; key: string }) => {
      const position = positionFromKey(key)
      return updateStaffRole(token, member.id, position.role, position.stationId)
    },
    onSuccess: (_, { member, key }) => {
      setConfirm(null)
      const option = options.find((item) => item.key === key)
      setNotice({ text: `${member.fullName} indi ${option ? `${option.icon} ${option.label}` : 'yeni vəzifədədir'}. Növbəti girişdə dəyişiklik görünəcək.`, tone: 'success' })
    },
    onError: fail('Vəzifəni dəyişmək alınmadı.'),
    onSettled: refresh,
  })
  const staffActiveMutation = useMutation({
    mutationFn: (member: StaffMember) => setStaffActive(token, member.id, !member.isActive),
    onSuccess: (_, member) => {
      setConfirm(null)
      setNotice({ text: member.isActive ? `${member.fullName} deaktiv edildi — artıq daxil ola bilməz.` : `${member.fullName} yenidən aktivdir — daxil ola bilər.`, tone: 'success' })
    },
    onError: fail('Vəziyyəti dəyişmək alınmadı.'),
    onSettled: refresh,
  })
  const shiftMutation = useMutation({
    mutationFn: (member: StaffMember) => setStaffShift(token, member.id, member.isOnShift === false),
    onSuccess: (_, member) => setNotice({ text: member.isOnShift === false ? `${member.fullName} növbədədir — QR sifarişləri ona da düşəcək.` : `${member.fullName} növbədən çıxdı — yeni masa ona verilməyəcək.`, tone: 'success' }),
    onError: fail('Növbəni dəyişmək alınmadı.', 'Ofisiantın açıq masası var. Əvvəlcə Sifarişlərdə masanı başqasına ötür.'),
    onSettled: refresh,
  })
  const passwordMutation = useMutation({
    mutationFn: ({ member, password }: { member: StaffMember; password: string }) => resetStaffPassword(token, member.id, password),
    onSuccess: (_, { member, password }) => {
      setPasswordFor(null)
      setHandoff({ fullName: member.fullName, email: member.email, password, position: optionOf(member), fresh: false })
    },
    onError: fail('Şifrəni dəyişmək alınmadı.'),
  })
  const stationMutation = useMutation({
    mutationFn: ({ id, request }: { id: string | null; request: StationWrite }) => id ? updateStation(token, id, request) : createStation(token, request),
    onSuccess: (station, { id }) => {
      setStationEditing(null)
      setNotice({ text: id ? `${station.name} yeniləndi.` : `${station.name} yaradıldı. İndi Menyuda kateqoriyaları bura bağla və işçiyə bu vəzifəni ver.`, tone: 'success' })
    },
    onError: fail('Hazırlanma yerini yadda saxlamaq alınmadı.', 'Bu adda hazırlanma yeri artıq var.'),
    onSettled: refreshStations,
  })
  const stationActiveMutation = useMutation({
    mutationFn: (station: Station) => setStationActive(token, station.id, !station.isActive),
    onSuccess: (_, station) => {
      setConfirm(null)
      setNotice({ text: station.isActive ? `${station.name} deaktiv edildi.` : `${station.name} yenidən aktivdir.`, tone: 'success' })
    },
    onError: fail('Vəziyyəti dəyişmək alınmadı.'),
    onSettled: refreshStations,
  })

  const changeRole = (member: StaffMember, key: string) => {
    if (key === positionKey(member)) return
    // Açıq masası olan ofisiant başqa vəzifəyə keçəndə admin əvvəlcə xəbərdar olsun.
    if (member.role === 'Waiter' && member.openOrderCount > 0) setConfirm({ kind: 'staff-role', member, key })
    else roleMutation.mutate({ member, key })
  }

  const query = search.trim().toLocaleLowerCase('az')
  const visibleStaff = staff
    .filter((member) => filter === 'inactive' ? !member.isActive : member.isActive && (filter === 'all' || member.role === filter))
    .filter((member) => !query || `${member.fullName} ${member.email}`.toLocaleLowerCase('az').includes(query))
    .sort((a, b) => Number(b.id === myId) - Number(a.id === myId) || a.fullName.localeCompare(b.fullName, 'az'))

  const activeStations = stations.filter((station) => station.isActive)
  const inactiveStations = stations.filter((station) => !station.isActive)
  const busy = roleMutation.isPending || staffActiveMutation.isPending || stationActiveMutation.isPending

  if (userQuery.isPending) return <main className="admin-loading">Komanda hazırlanır…</main>

  return (
    <AdminLayout crumb="Komanda" crumbDetail="İşçilər və vəzifələr">
      {!isAdmin ? (
        <div className="admin-content"><div className="stk-empty"><b>Bu bölmə admin üçündür</b><small>İşçiləri idarə etmək üçün admin hesabı ilə daxil ol.</small></div></div>
      ) : (
        <div className="admin-content stk-content tm-content">
          <p className="admin-eyebrow">KOMANDA VƏ VƏZİFƏLƏR</p>
          <h1>Komanda.</h1>
          <p className="admin-intro">İşçilərə hesab aç və vəzifə ver. Vəzifə hər kəsin nəyi görəcəyini təyin edir: ofisiant mobil tətbiqdə sifariş verir, mətbəx və bar işçisi /kitchen ekranında yalnız öz sifarişlərini görür.</p>

          <section className="stk-summary" aria-label="Komandanın xülasəsi">
            <button type="button" className={tab === 'staff' && filter === 'all' ? 'active' : ''} onClick={() => { setTab('staff'); setFilter('all') }}>
              <span>AKTİV İŞÇİ</span><b>{activeStaff.length}</b><small>daxil ola bilər</small>
            </button>
            <button type="button" className={tab === 'staff' && filter === 'Waiter' ? 'active' : ''} onClick={() => { setTab('staff'); setFilter('Waiter') }}>
              <span>OFİSİANT</span><b>{countOf('Waiter')}</b><small>mobil tətbiqdə</small>
            </button>
            <button type="button" className={tab === 'staff' && filter === 'Kitchen' ? 'active' : ''} onClick={() => { setTab('staff'); setFilter('Kitchen') }}>
              <span>MƏTBƏX VƏ BAR</span><b>{countOf('Kitchen')}</b><small>/kitchen ekranında</small>
            </button>
            <button type="button" className={tab === 'stations' ? 'active' : ''} onClick={() => setTab('stations')}>
              <span>HAZIRLANMA YERİ</span><b>{activeStations.length + 1}</b><small>Mətbəx{activeStations.length > 0 ? ` + ${activeStations.map((station) => station.name).join(', ')}` : ''}</small>
            </button>
          </section>

          <div className="stk-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'staff'} className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>İşçilər <span>{activeStaff.length}</span></button>
            <button type="button" role="tab" aria-selected={tab === 'stations'} className={tab === 'stations' ? 'active' : ''} onClick={() => setTab('stations')}>Hazırlanma yerləri <span>{activeStations.length + 1}</span></button>
          </div>

          {tab === 'staff' ? (
            <section className="stk-panel">
              <div className="stk-toolbar">
                <div className="stk-filters">
                  {([['all', 'Hamısı'], ['Waiter', 'Ofisiant'], ['Kitchen', 'Mətbəx və bar'], ['Admin', 'Admin'], ['inactive', 'Deaktiv']] as const).map(([value, label]) => (
                    <button key={value} type="button" className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>
                  ))}
                </div>
                <label className="stk-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ad və ya email axtar" aria-label="İşçi axtar" /></label>
                <button type="button" className="stk-primary" onClick={() => setCreating(true)}>+ Yeni işçi</button>
              </div>

              {staffQuery.isPending ? (
                <div className="stk-empty"><span className="stk-spinner" /><b>Komanda yüklənir…</b></div>
              ) : staffQuery.isError ? (
                <div className="stk-empty"><b>İşçilər yüklənmədi</b><small>{teamErrorMessage(staffQuery.error, 'Serverə qoşulmaq alınmadı. Bir az sonra yenidən yoxla.')}</small><button type="button" className="stk-primary" onClick={() => void staffQuery.refetch()}>Yenidən yoxla</button></div>
              ) : staff.length <= 1 && filter === 'all' && !query ? (
                <>
                  {visibleStaff.length > 0 && staffList(visibleStaff)}
                  <div className="stk-empty">
                    <span className="stk-empty-icon">☺</span>
                    <b>Komandada hələ yalnız sən varsan</b>
                    <small>İlk ofisiantı və ya aşpazı əlavə et. Ona email və şifrə verəcəksən — o, bununla öz telefonunda və ya mətbəx ekranında daxil olacaq.</small>
                    <button type="button" className="stk-primary" onClick={() => setCreating(true)}>+ İlk işçini əlavə et</button>
                  </div>
                </>
              ) : visibleStaff.length === 0 ? (
                <div className="stk-empty stk-empty-small"><b>Uyğun işçi yoxdur</b><small>Filtri və ya axtarışı dəyiş.</small></div>
              ) : (
                staffList(visibleStaff)
              )}
            </section>
          ) : (
            <section className="stk-panel">
              <ol className="tm-steps" aria-label="Hazırlanma yeri necə işləyir">
                <li><b>1</b><span>Yer yarat<small>məsələn 🍹 Bar və ya 💨 Qəlyan</small></span></li>
                <li><b>2</b><span><Link to="/menu">Menyuda</Link> kateqoriyanı bura bağla<small>Kokteyllər → Bar</small></span></li>
                <li><b>3</b><span>İşçiyə bu vəzifəni ver<small>o, /kitchen ekranında yalnız bunları görür</small></span></li>
              </ol>

              <div className="tm-stations">
                <StationCard
                  icon={KITCHEN_STATION.icon}
                  name={KITCHEN_STATION.name}
                  tag="ƏSAS"
                  text="Yeri seçilməyən bütün kateqoriyalar bura gedir. Silinmir."
                  usage={usage.get(null)}
                />
                {activeStations.map((station) => (
                  <StationCard
                    key={station.id}
                    icon={station.icon || DEFAULT_STATION_ICON}
                    name={station.name}
                    tag="AKTİV"
                    usage={usage.get(station.id)}
                    actions={<>
                      <button type="button" className="stk-act" onClick={() => setStationEditing(station)}>✎ Redaktə</button>
                      <button type="button" className="stk-act stk-act-out" disabled={busy} onClick={() => setConfirm({ kind: 'station-active', station })}>Deaktiv et</button>
                    </>}
                  />
                ))}
                <button type="button" className="tm-station-add" onClick={() => setStationEditing('new')}>
                  <span>+</span>
                  <b>Yeni hazırlanma yeri</b>
                  <small>Bar, Qəlyan, Desert, Manqal…</small>
                </button>
              </div>

              {inactiveStations.length > 0 && (
                <>
                  <p className="tm-subhead">DEAKTİV YERLƏR</p>
                  <div className="tm-stations">
                    {inactiveStations.map((station) => (
                      <StationCard
                        key={station.id}
                        inactive
                        icon={station.icon || DEFAULT_STATION_ICON}
                        name={station.name}
                        tag="DEAKTİV"
                        usage={usage.get(station.id)}
                        actions={<>
                          <button type="button" className="stk-act" onClick={() => setStationEditing(station)}>✎ Redaktə</button>
                          <button type="button" className="stk-act stk-act-in" disabled={busy} onClick={() => stationActiveMutation.mutate(station)}>Aktiv et</button>
                        </>}
                      />
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}

      <Dialog open={creating} onClose={() => !createMutation.isPending && setCreating(false)} fullWidth maxWidth="sm" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {creating && <StaffDialog options={options} busy={createMutation.isPending} onSave={(request) => createMutation.mutate(request)} onClose={() => setCreating(false)} />}
      </Dialog>

      <Dialog open={Boolean(passwordFor)} onClose={() => !passwordMutation.isPending && setPasswordFor(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {passwordFor && <PasswordDialog key={passwordFor.id} member={passwordFor} busy={passwordMutation.isPending} onSave={(password) => passwordMutation.mutate({ member: passwordFor, password })} onClose={() => setPasswordFor(null)} />}
      </Dialog>

      <Dialog open={Boolean(handoff)} onClose={() => setHandoff(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {handoff && <HandoffDialog handoff={handoff} onClose={() => setHandoff(null)} />}
      </Dialog>

      <Dialog open={stationEditing !== null} onClose={() => !stationMutation.isPending && setStationEditing(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {stationEditing !== null && (
          <StationDialog
            key={stationEditing === 'new' ? 'new' : stationEditing.id}
            station={stationEditing === 'new' ? null : stationEditing}
            busy={stationMutation.isPending}
            onSave={(request) => stationMutation.mutate({ id: stationEditing === 'new' ? null : stationEditing.id, request })}
            onClose={() => setStationEditing(null)}
          />
        )}
      </Dialog>

      <Dialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {confirm && <ConfirmDialog confirm={confirm} options={options} usage={confirm.kind === 'station-active' ? usage.get(confirm.station.id) : undefined} busy={busy} onClose={() => setConfirm(null)} onConfirm={() => {
          if (confirm.kind === 'staff-active') staffActiveMutation.mutate(confirm.member)
          else if (confirm.kind === 'staff-role') roleMutation.mutate({ member: confirm.member, key: confirm.key })
          else stationActiveMutation.mutate(confirm.station)
        }} />}
      </Dialog>

      <Snackbar open={Boolean(notice)} autoHideDuration={5000} onClose={() => setNotice(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <div className={`stk-toast ${notice?.tone === 'error' ? 'error' : ''}`} role="status">
          <span>{notice?.tone === 'error' ? '!' : '✓'}</span>
          {notice?.text}
        </div>
      </Snackbar>
    </AdminLayout>
  )

  function staffList(members: StaffMember[]) {
    return (
      <div className="stk-list tm-list">
        <div className="tm-row stk-row-head" aria-hidden="true"><span>İŞÇİ</span><span>VƏZİFƏ</span><span>AÇIQ MASA</span><span>ƏMƏLİYYAT</span></div>
        {members.map((member) => {
          const isMe = member.id === myId
          const lastAdmin = member.role === 'Admin' && member.isActive && activeAdmins <= 1
          const locked = isMe || lastAdmin
          const lockReason = isMe ? 'Öz vəzifəni başqa admin dəyişə bilər' : 'Son aktiv admindir — əvvəlcə başqa birini admin et'
          const current = optionOf(member)
          const label = stationLabel(member.stationId, stations, member.stationName)
          return (
            <div key={member.id} className={`tm-row ${member.isActive ? '' : 'stk-row-inactive'}`}>
              <div className="tm-person">
                <span className={`tm-avatar tm-avatar-${member.role.toLowerCase()}`} aria-hidden="true">{initials(member.fullName)}</span>
                <div>
                  <b>{member.fullName}{isMe && <i className="tm-me">SƏN</i>}</b>
                  <small>{member.email}</small>
                </div>
              </div>

              <div className="tm-position">
                <label className={`tm-role-select ${locked || !member.isActive ? 'locked' : ''}`} title={locked ? lockReason : 'Vəzifəni dəyiş'}>
                  <select
                    value={positionKey(member)}
                    disabled={locked || !member.isActive || busy}
                    onChange={(event) => changeRole(member, event.target.value)}
                    aria-label={`${member.fullName} vəzifəsi`}
                  >
                    {options.map((option) => <option key={option.key} value={option.key}>{option.icon} {option.label}</option>)}
                    {!current && <option value={positionKey(member)}>{label.icon} {label.name} (deaktiv yer)</option>}
                  </select>
                  <em aria-hidden="true">▾</em>
                </label>
                <small>{locked && member.isActive ? lockReason : current?.hint ?? `${label.name} deaktivdir — başqa vəzifə seç`}</small>
              </div>

              <div className="tm-open">
                {member.openOrderCount > 0 ? <span className="stk-badge stk-badge-low">{member.openOrderCount} açıq masa</span> : <span className="tm-muted">—</span>}
              </div>

              <div className="stk-actions">
                {member.isActive && member.role === 'Waiter' && member.isOnShift !== undefined && (
                  <button type="button" className="stk-act" disabled={shiftMutation.isPending} onClick={() => shiftMutation.mutate(member)} title={member.isOnShift ? 'Növbədən çıxar' : 'Növbəyə əlavə et'}>{member.isOnShift ? '● Növbədə' : '○ Növbədə deyil'}</button>
                )}
                {member.isActive ? <span className="stk-badge stk-badge-ok">AKTİV</span> : <span className="stk-badge stk-badge-inactive">DEAKTİV</span>}
                <button type="button" className="stk-act" onClick={() => setPasswordFor(member)} title="İşçi şifrəsini unudubsa, yenisini ver">⚿ Şifrə</button>
                {member.isActive ? (
                  <button type="button" className="stk-act stk-act-out" disabled={locked || busy} title={locked ? lockReason : 'Daxil olmağı bağla'} onClick={() => setConfirm({ kind: 'staff-active', member })}>Deaktiv et</button>
                ) : (
                  <button type="button" className="stk-act stk-act-in" disabled={busy} onClick={() => setConfirm({ kind: 'staff-active', member })}>Aktiv et</button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }
}

function StationCard({ icon, name, tag, text, usage, actions, inactive }: {
  icon: string
  name: string
  tag: string
  text?: string
  usage: { categories: string[]; items: number; staff: number } | undefined
  actions?: ReactNode
  inactive?: boolean
}) {
  const categories = usage?.categories ?? []
  return (
    <article className={`tm-station ${inactive ? 'inactive' : ''} ${actions ? '' : 'fixed'}`}>
      <header>
        <span className="tm-station-icon" aria-hidden="true">{icon}</span>
        <div><b>{name}</b><small>{tag}</small></div>
      </header>
      {text && <p>{text}</p>}
      <dl className="tm-station-stats">
        <div><dt>kateqoriya</dt><dd>{categories.length}</dd></div>
        <div><dt>yemək</dt><dd>{usage?.items ?? 0}</dd></div>
        <div><dt>işçi</dt><dd>{usage?.staff ?? 0}</dd></div>
      </dl>
      <p className="tm-station-cats">
        {categories.length > 0
          ? <>{categories.slice(0, 4).join(', ')}{categories.length > 4 ? ` və daha ${categories.length - 4}` : ''}</>
          : actions ? <>Hələ kateqoriya bağlanmayıb — <Link to="/menu">Menyuda seç</Link></> : 'Kateqoriya yoxdur'}
      </p>
      {actions && <footer>{actions}</footer>}
    </article>
  )
}

function PasswordField({ value, onChange, autoFocus }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="stk-field">
      <span>Şifrə <small>— işçiyə verəcəksən, sonra dəyişmək olar</small></span>
      <div className="tm-password">
        <div className="stk-input-unit">
          <input autoFocus={autoFocus} type={visible ? 'text' : 'password'} value={value} onChange={(event) => onChange(event.target.value)} autoComplete="new-password" placeholder="Ən azı 6 simvol" aria-label="Şifrə" />
          <button type="button" className="tm-eye" onClick={() => setVisible((current) => !current)} aria-label={visible ? 'Şifrəni gizlət' : 'Şifrəni göstər'}>{visible ? 'Gizlət' : 'Göstər'}</button>
        </div>
        <button type="button" className="stk-secondary tm-generate" onClick={() => { onChange(generatePassword()); setVisible(true) }}>⟳ Yarat</button>
      </div>
      <ul className="tm-rules">
        {PASSWORD_RULES.map((rule) => <li key={rule.label} className={rule.test(value) ? 'ok' : ''}>{rule.test(value) ? '✓' : '○'} {rule.label}</li>)}
      </ul>
    </div>
  )
}

function StaffDialog({ options, busy, onSave, onClose }: { options: PositionOption[]; busy: boolean; onSave: (request: StaffCreate) => void; onClose: () => void }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [key, setKey] = useState('Waiter')
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const valid = fullName.trim().length > 1 && emailValid && password.length >= 6
  const selected = options.find((option) => option.key === key)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onSave({ fullName: fullName.trim(), email: email.trim(), password, ...positionFromKey(key) })
  }

  return (
    <form className="stk-form tm-form" onSubmit={submit}>
      <span className="stk-form-mark">☺</span>
      <h3>Yeni işçi</h3>
      <p>İşçi bu email və şifrə ilə daxil olacaq. Vəzifə onun nəyi görəcəyini təyin edir.</p>

      <div className="tm-form-grid">
        <label className="stk-field">
          <span>Ad və soyad</span>
          <input autoFocus value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Elvin Məmmədov" maxLength={120} />
        </label>
        <label className="stk-field">
          <span>Email</span>
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="elvin@restoran.az" autoComplete="off" maxLength={200} />
          {email.trim() !== '' && !emailValid && <small className="stk-help">Email düzgün deyil — məsələn: ad@restoran.az</small>}
        </label>
      </div>

      <PasswordField value={password} onChange={setPassword} />

      <div className="stk-field">
        <span>Vəzifə</span>
        <div className="tm-roles" role="radiogroup" aria-label="Vəzifə">
          {options.map((option) => (
            <button key={option.key} type="button" role="radio" aria-checked={key === option.key} className={key === option.key ? 'active' : ''} onClick={() => setKey(option.key)}>
              <span aria-hidden="true">{option.icon}</span>
              <b>{option.label}</b>
              <small>{option.hint}</small>
            </button>
          ))}
        </div>
        {selected?.role === 'Admin' && <small className="stk-help">Admin hər şeyi görür və dəyişə bilər — yalnız etibar etdiyin şəxsə ver.</small>}
      </div>

      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="stk-primary" disabled={busy || !valid}>{busy ? 'Əlavə olunur…' : 'İşçini əlavə et'}</button>
      </div>
    </form>
  )
}

function PasswordDialog({ member, busy, onSave, onClose }: { member: StaffMember; busy: boolean; onSave: (password: string) => void; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (password.length >= 6 && !busy) onSave(password)
  }
  return (
    <form className="stk-form" onSubmit={submit}>
      <span className="stk-form-mark">⚿</span>
      <h3>Yeni şifrə: {member.fullName}</h3>
      <p>Köhnə şifrə dərhal işləməyəcək. Yeni şifrəni işçiyə özün ver.</p>
      <PasswordField autoFocus value={password} onChange={setPassword} />
      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="stk-primary" disabled={busy || password.length < 6}>{busy ? 'Saxlanılır…' : 'Şifrəni dəyiş'}</button>
      </div>
    </form>
  )
}

function HandoffDialog({ handoff, onClose }: { handoff: Handoff; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const text = `${handoff.fullName}\nEmail: ${handoff.email}\nŞifrə: ${handoff.password}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  const where = handoff.position?.role === 'Waiter'
    ? 'Mobil tətbiqi açıb bu məlumatla daxil olsun.'
    : handoff.position?.role === 'Kitchen'
      ? `Mətbəx ekranında (/kitchen) daxil olsun — yalnız ${handoff.position.label} sifarişlərini görəcək.`
      : 'Admin panelinə bu məlumatla daxil olsun.'
  return (
    <div className="stk-form">
      <span className="stk-form-mark">✓</span>
      <h3>{handoff.fresh ? `${handoff.fullName} əlavə olundu` : 'Şifrə dəyişdi'}</h3>
      <p>Bu məlumatı işçiyə ver. Şifrəni yalnız indi görürsən.</p>
      <div className="tm-credentials">
        {handoff.position && <div><span>Vəzifə</span><b>{handoff.position.icon} {handoff.position.label}</b></div>}
        <div><span>Email</span><b>{handoff.email}</b></div>
        <div><span>Şifrə</span><b className="tm-secret">{handoff.password}</b></div>
      </div>
      <p className="tm-where">{where}</p>
      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={() => void copy()}>{copied ? '✓ Kopyalandı' : '⧉ Kopyala'}</button>
        <button type="button" className="stk-primary" onClick={onClose}>Hazırdır</button>
      </div>
    </div>
  )
}

function StationDialog({ station, busy, onSave, onClose }: { station: Station | null; busy: boolean; onSave: (request: StationWrite) => void; onClose: () => void }) {
  const [name, setName] = useState(station?.name ?? '')
  const [icon, setIcon] = useState<string | null>(station?.icon ?? '🍹')
  const valid = name.trim().length > 0 && name.trim().toLocaleLowerCase('az') !== KITCHEN_STATION.name.toLocaleLowerCase('az')
  const shown = name.trim() || 'Bar'

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onSave({ name: name.trim(), icon })
  }

  return (
    <form className="stk-form" onSubmit={submit}>
      <span className="stk-form-mark tm-form-icon">{icon ?? DEFAULT_STATION_ICON}</span>
      <h3>{station ? 'Hazırlanma yerini redaktə et' : 'Yeni hazırlanma yeri'}</h3>
      <p>Sifarişlərin ayrıca hazırlandığı yer: bar, qəlyan, desert küncü…</p>

      <label className="stk-field">
        <span>Adı</span>
        <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Bar" maxLength={60} />
        {!valid && name.trim() !== '' && <small className="stk-help">"Mətbəx" artıq var — başqa ad seç.</small>}
      </label>

      <div className="stk-field">
        <span>İkon</span>
        <div className="tm-icons" role="radiogroup" aria-label="İkon">
          {STATION_ICONS.map((value) => (
            <button key={value} type="button" role="radio" aria-checked={icon === value} className={icon === value ? 'active' : ''} onClick={() => setIcon(value)}>{value}</button>
          ))}
          <button type="button" role="radio" aria-checked={icon === null} className={`tm-icon-none ${icon === null ? 'active' : ''}`} onClick={() => setIcon(null)} title="İkonsuz">{DEFAULT_STATION_ICON}</button>
        </div>
      </div>

      <div className="stk-preview tm-station-preview">
        <div><span>Menyuda</span><b className="tm-chip">{icon ?? DEFAULT_STATION_ICON} {shown}</b></div>
        <div><span>Ekranda</span><b className="tm-kds-badge">{icon ?? DEFAULT_STATION_ICON} {shown.toLocaleUpperCase('az')}</b></div>
      </div>

      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="stk-primary" disabled={busy || !valid}>{busy ? 'Saxlanılır…' : station ? 'Yadda saxla' : 'Yarat'}</button>
      </div>
    </form>
  )
}

function confirmCopy(confirm: Confirm, options: PositionOption[], usage: { categories: string[]; staff: number } | undefined) {
  if (confirm.kind === 'staff-active') {
    const { member } = confirm
    return member.isActive ? {
      mark: '!', danger: true, button: 'Deaktiv et',
      title: `${member.fullName} deaktiv edilsin?`,
      text: 'Hesab silinmir — sadəcə daxil ola bilməyəcək. İstənilən vaxt yenidən aktiv edə bilərsən.',
      warning: member.openOrderCount > 0 ? `Onun ${member.openOrderCount} açıq masası var. Masalar açıq qalacaq — hesabı Sifarişlər bölməsində bağlaya bilərsən.` : '',
    } : {
      mark: '✓', danger: false, button: 'Aktiv et',
      title: `${member.fullName} aktiv edilsin?`,
      text: 'Köhnə şifrəsi ilə yenidən daxil ola biləcək.',
      warning: '',
    }
  }
  if (confirm.kind === 'staff-role') {
    const option = options.find((item) => item.key === confirm.key)
    return {
      mark: '!', danger: false, button: 'Vəzifəni dəyiş',
      title: `${confirm.member.fullName}: ${option ? `${option.icon} ${option.label}` : 'yeni vəzifə'}?`,
      text: option?.hint ?? '',
      warning: `Onun ${confirm.member.openOrderCount} açıq masası var. Masalar açıq qalacaq, amma o artıq mobil tətbiqdə sifariş verə bilməyəcək.`,
    }
  }
  const parts = [
    usage?.categories.length ? `${usage.categories.length} kateqoriya` : '',
    usage?.staff ? `${usage.staff} işçi` : '',
  ].filter(Boolean)
  return {
    mark: '!', danger: true, button: 'Deaktiv et',
    title: `${confirm.station.name} deaktiv edilsin?`,
    text: 'Yer silinmir, yalnız vəzifə və menyu seçimlərindən çıxır. Sonra yenidən aktiv edə bilərsən.',
    warning: parts.length > 0 ? `Bu yerə ${parts.join(' və ')} bağlıdır. Əvvəlcə onları başqa yerə keçirmək tövsiyə olunur.` : '',
  }
}

function ConfirmDialog({ confirm, options, usage, busy, onConfirm, onClose }: {
  confirm: Confirm
  options: PositionOption[]
  usage: { categories: string[]; items: number; staff: number } | undefined
  busy: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const { mark, title, text, warning, button, danger } = confirmCopy(confirm, options, usage)
  return (
    <div className={`stk-form ${danger ? 'stk-form-waste' : ''}`}>
      <span className="stk-form-mark">{mark}</span>
      <h3>{title}</h3>
      <p>{text}</p>
      {warning && <div className="tm-warning"><span>!</span>{warning}</div>}
      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="button" className={`stk-primary ${danger ? 'stk-primary-danger' : ''}`} disabled={busy} onClick={onConfirm}>{busy ? 'Gözlə…' : button}</button>
      </div>
    </div>
  )
}
