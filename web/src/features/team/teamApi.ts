import { authorizedRequest } from '../auth/authApi'
import { errorStatus } from '../kitchen/kitchenApi'

// Əsas mətbəx bazada sətir deyil: stationId = null həmişə "Mətbəx" deməkdir.
export const KITCHEN_STATION = { name: 'Mətbəx', icon: '🍳' } as const
export const DEFAULT_STATION_ICON = '◆'
export const STATION_ICONS = ['🍹', '🍸', '🍺', '🍷', '☕', '🧋', '🍰', '🍨', '🔥', '🥩', '🥗', '🍕', '🍣', '🍜', '🥙', '🧊', '💨', '🥐']

export type Station = {
  id: string
  name: string
  icon: string | null
  isActive: boolean
}

export type StationWrite = { name: string; icon: string | null }

export type StaffRole = 'Admin' | 'Waiter' | 'Kitchen'

export type StaffMember = {
  id: string
  fullName: string
  email: string
  role: StaffRole
  stationId: string | null
  stationName: string | null
  isActive: boolean
  openOrderCount: number
  // Yalnız ofisiant üçün; köhnə backend göndərməyə bilər.
  isOnShift?: boolean
}

export type StaffCreate = { fullName: string; email: string; password: string; role: StaffRole; stationId: string | null }

export const getStations = (token: string) => authorizedRequest<Station[]>(token, '/api/stations')
export const createStation = (token: string, request: StationWrite) => authorizedRequest<Station>(token, '/api/stations', 'POST', request)
export const updateStation = (token: string, id: string, request: StationWrite) => authorizedRequest<Station>(token, `/api/stations/${id}`, 'PUT', request)
export const setStationActive = (token: string, id: string, isActive: boolean) =>
  authorizedRequest<Station>(token, `/api/stations/${id}/active`, 'PUT', { isActive })

export const getStaff = (token: string) => authorizedRequest<StaffMember[]>(token, '/api/staff')
export const createStaff = (token: string, request: StaffCreate) => authorizedRequest<StaffMember>(token, '/api/staff', 'POST', request)
export const updateStaffRole = (token: string, id: string, role: StaffRole, stationId: string | null) =>
  authorizedRequest<StaffMember>(token, `/api/staff/${id}/role`, 'PUT', { role, stationId })
export const setStaffActive = (token: string, id: string, isActive: boolean) =>
  authorizedRequest<StaffMember>(token, `/api/staff/${id}/active`, 'PUT', { isActive })
export const setStaffShift = (token: string, id: string, onShift: boolean) =>
  authorizedRequest<StaffMember>(token, `/api/staff/${id}/shift`, 'PUT', { onShift })
export const resetStaffPassword = (token: string, id: string, password: string) =>
  authorizedRequest<void>(token, `/api/staff/${id}/password`, 'PUT', { password })

// Ad və ikon həmişə eyni qaydada: null → Mətbəx, tapılmayan id → serverin verdiyi ad.
export function stationLabel(stationId: string | null | undefined, stations: Station[], fallbackName?: string | null) {
  if (!stationId) return { name: KITCHEN_STATION.name, icon: KITCHEN_STATION.icon }
  const station = stations.find((item) => item.id === stationId)
  return { name: station?.name ?? fallbackName ?? 'Naməlum yer', icon: station?.icon || DEFAULT_STATION_ICON }
}

// Vəzifə = rol + (mətbəx işçisi üçün) hazırlanma yeri. Siyahılarda bir açarla saxlayırıq.
export type Position = { role: StaffRole; stationId: string | null }
export const positionKey = ({ role, stationId }: Position) => role === 'Kitchen' && stationId ? `station:${stationId}` : role
export const positionFromKey = (key: string): Position =>
  key.startsWith('station:') ? { role: 'Kitchen', stationId: key.slice(8) } : { role: key as StaffRole, stationId: null }

export type PositionOption = Position & { key: string; icon: string; label: string; hint: string; where: string }

export function positionOptions(stations: Station[]): PositionOption[] {
  const base: PositionOption[] = [
    { key: 'Waiter', role: 'Waiter', stationId: null, icon: '🛎', label: 'Ofisiant', hint: 'Mobil tətbiqdə masaları açır və sifariş verir', where: 'Mobil tətbiq' },
    { key: 'Kitchen', role: 'Kitchen', stationId: null, icon: KITCHEN_STATION.icon, label: KITCHEN_STATION.name, hint: '/kitchen ekranında mətbəx yeməklərini görür və hazır edir', where: '/kitchen ekranı' },
  ]
  const stationOptions = stations.filter((station) => station.isActive).map((station): PositionOption => ({
    key: `station:${station.id}`, role: 'Kitchen', stationId: station.id, icon: station.icon || DEFAULT_STATION_ICON,
    label: station.name, hint: `/kitchen ekranında yalnız ${station.name} sifarişlərini görür`, where: '/kitchen ekranı',
  }))
  const admin: PositionOption = { key: 'Admin', role: 'Admin', stationId: null, icon: '🔑', label: 'Admin', hint: 'Hər şeyi idarə edir: menyu, anbar, komanda və hesablar', where: 'Admin paneli' }
  return [...base, ...stationOptions, admin]
}

// Oxunması asan, Identity-nin standart qaydalarına uyğun şifrə: böyük/kiçik hərf, rəqəm, simvol.
const WORDS = ['Nar', 'Ulduz', 'Bulud', 'Dalga', 'Zeytun', 'Lale', 'Ceyran', 'Sahil', 'Fidan', 'Ayna']
export function generatePassword() {
  const random = new Uint32Array(2)
  crypto.getRandomValues(random)
  return `${WORDS[random[0] % WORDS.length]}${String(1000 + (random[1] % 9000))}!`
}

export const PASSWORD_RULES: { label: string; test: (value: string) => boolean }[] = [
  { label: 'ən azı 6 simvol', test: (value) => value.length >= 6 },
  { label: 'böyük və kiçik hərf', test: (value) => /[A-ZƏÖÜÇŞĞI]/.test(value) && /[a-zəöüçşğı]/.test(value) },
  { label: 'rəqəm', test: (value) => /\d/.test(value) },
  { label: 'simvol (! - . @)', test: (value) => /[^\p{L}\d]/u.test(value) },
]

// Server ingiliscə qaytara bilər — admin üçün başa düşülən dilə çeviririk.
const KNOWN: [string, string][] = [
  ['own role', 'Öz admin vəzifəni dəyişə bilməzsən — başqa admin bunu etməlidir.'],
  ['yourself', 'Öz hesabını deaktiv edə bilməzsən.'],
  ['own account', 'Öz hesabını deaktiv edə bilməzsən.'],
  ['last active admin', 'Bu restoranın son aktiv adminidir. Əvvəlcə başqa birini admin et.'],
  ['last admin', 'Bu restoranın son aktiv adminidir. Əvvəlcə başqa birini admin et.'],
  ['station is inactive', 'Bu hazırlanma yeri deaktivdir — əvvəlcə onu aktiv et.'],
  ['station not found', 'Hazırlanma yeri tapılmadı — siyahı yeniləndi.'],
]

// Identity-nin şifrə xətaları bir mətndə birləşib gəlir — hər birini ayrıca tərcümə edirik.
const PASSWORD_ERRORS: [RegExp, string][] = [
  [/at least (\d+) characters/i, 'ən azı $1 simvol'],
  [/non alphanumeric/i, 'ən azı bir simvol (! - . @)'],
  [/digit/i, 'ən azı bir rəqəm'],
  [/uppercase/i, 'ən azı bir böyük hərf'],
  [/lowercase/i, 'ən azı bir kiçik hərf'],
  [/unique chars|different characters/i, 'daha müxtəlif simvollar'],
]

export function teamErrorMessage(error: unknown, fallback: string, conflict?: string) {
  const raw = error instanceof Error ? error.message : ''
  const message = raw.toLowerCase()
  if (message.includes('password')) {
    const parts = PASSWORD_ERRORS.flatMap(([pattern, text]) => {
      const match = raw.match(pattern)
      return match ? [text.replace('$1', match[1] ?? '')] : []
    })
    if (parts.length > 0) return `Şifrə zəifdir: ${parts.join(', ')} lazımdır.`
  }
  const known = KNOWN.find(([fragment]) => message.includes(fragment))
  if (known) return known[1]
  const status = errorStatus(error)
  if (status === 409 && conflict) return conflict
  if (status === 403) return 'Bu əməliyyat üçün admin icazəsi lazımdır.'
  if (status === 404) return 'Tapılmadı — yəqin ki, artıq silinib. Siyahı yeniləndi.'
  // Azərbaycanca gələn domen mesajlarını olduğu kimi göstəririk.
  if ((status === 400 || status === 409) && raw && !raw.startsWith('Sorğu uğursuz')) return raw
  return fallback
}
