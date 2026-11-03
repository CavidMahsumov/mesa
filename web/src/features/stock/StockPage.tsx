import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Dialog, Drawer, Snackbar } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import { getCurrentUser, getMenuCategories, getMenuItems } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import type { MenuItem } from '../auth/authTypes'
import { errorStatus } from '../kitchen/kitchenApi'
import {
  clearRecipe, countIngredient, createIngredient, getIngredients, getMovements, getRecipes, getStockControl,
  MOVEMENT_LABELS, MovementType, restockIngredient, saveRecipe, setIngredientActive, setStockControl, stockErrorMessage,
  Unit, UNIT_LABELS, updateIngredient, wasteIngredient,
  type Ingredient, type IngredientWrite, type RecipeRow, type UnitValue,
} from './stockApi'
import './StockPage.css'

type Tab = 'ingredients' | 'recipes'
type Filter = 'all' | 'low' | 'out' | 'inactive'
type Level = 'ok' | 'low' | 'out' | 'inactive'
type ActionKind = 'restock' | 'count' | 'waste'
type Notice = { text: string; tone: 'success' | 'error' }

const levelOf = (item: Ingredient): Level =>
  !item.isActive ? 'inactive' : item.currentQuantity <= 0 ? 'out' : item.currentQuantity <= item.minimumQuantity ? 'low' : 'ok'

const LEVEL_LABELS: Record<Level, string> = { ok: 'Kifayətdir', low: 'Az qalıb', out: 'Bitib', inactive: 'Deaktiv' }

// 3 rəqəmə qədər onluq, artıq sıfırlar olmadan: 2.5, 0.125, 12
const qty = (value: number) => String(Math.round(value * 1000) / 1000)
const parseNumber = (raw: string) => Number(raw.replace(',', '.').trim())
const unitShort = (unit: UnitValue) => UNIT_LABELS[unit]?.short ?? ''
// Brauzerlərin az-AZ formatı fərqlidir, ona görə "27.10 18:45" formasını özümüz yığırıq.
const dateTime = (value: string) => {
  const date = new Date(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function StockPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const token = session?.accessToken ?? ''

  const [tab, setTab] = useState<Tab>('ingredients')
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null)
  const [action, setAction] = useState<{ kind: ActionKind; id: string } | null>(null)
  const [historyId, setHistoryId] = useState<string | null>(null)
  const [selectedMenuItemId, setSelectedMenuItemId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token), enabled: Boolean(token), retry: false })
  const isAdmin = userQuery.data?.roles.includes('Admin') ?? false
  const enabled = isAdmin
  const ingredientsQuery = useQuery({ queryKey: ['stock', 'ingredients', token], queryFn: () => getIngredients(token), enabled, retry: false })
  const controlQuery = useQuery({ queryKey: ['stock', 'control', token], queryFn: () => getStockControl(token), enabled, retry: false })
  const recipesQuery = useQuery({ queryKey: ['stock', 'recipes', token], queryFn: () => getRecipes(token), enabled, retry: false })
  const menuItemsQuery = useQuery({ queryKey: ['menu', token, 'items'], queryFn: () => getMenuItems(token), enabled, retry: false })
  const categoriesQuery = useQuery({ queryKey: ['menu', token, 'categories'], queryFn: () => getMenuCategories(token), enabled, retry: false })

  useEffect(() => {
    if (userQuery.isError || errorStatus(ingredientsQuery.error) === 401) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, navigate, userQuery.isError, ingredientsQuery.error])

  const ingredients = useMemo(() => ingredientsQuery.data ?? [], [ingredientsQuery.data])
  const recipes = useMemo(() => recipesQuery.data ?? [], [recipesQuery.data])
  const menuItems = useMemo(() => menuItemsQuery.data ?? [], [menuItemsQuery.data])
  const ingredientsById = useMemo(() => new Map(ingredients.map((item) => [item.id, item])), [ingredients])
  const recipesByMenuItem = useMemo(() => {
    const map = new Map<string, RecipeRow[]>()
    recipes.forEach((row) => map.set(row.menuItemId, [...(map.get(row.menuItemId) ?? []), row]))
    return map
  }, [recipes])

  const activeIngredients = ingredients.filter((item) => item.isActive)
  const lowCount = activeIngredients.filter((item) => levelOf(item) === 'low').length
  const outCount = activeIngredients.filter((item) => levelOf(item) === 'out').length
  const missingRecipe = menuItems.filter((item) => !recipesByMenuItem.has(item.id))
  const stockControlOn = controlQuery.data ?? false

  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['stock'] }) }
  const fail = (fallback: string) => (error: Error) => setNotice({ text: stockErrorMessage(error, fallback), tone: 'error' })

  const controlMutation = useMutation({
    mutationFn: (value: boolean) => setStockControl(token, value),
    onSuccess: (value) => {
      queryClient.setQueryData(['stock', 'control', token], value)
      setNotice({ text: value ? 'Stok nəzarəti açıldı — sifarişlər artıq anbardan avtomatik çıxılacaq.' : 'Stok nəzarəti bağlandı — sifarişlər anbara toxunmayacaq.', tone: 'success' })
    },
    onError: fail('Stok nəzarətini dəyişmək alınmadı.'),
  })
  const saveIngredientMutation = useMutation({
    mutationFn: ({ id, request }: { id: string | null; request: IngredientWrite }) =>
      id ? updateIngredient(token, id, request) : createIngredient(token, request),
    onSuccess: (item, { id }) => {
      setEditing(null)
      setNotice({ text: id ? `${item.name} yeniləndi.` : `${item.name} anbara əlavə olundu. İndi "+ Mədaxil" ilə miqdarını yaz.`, tone: 'success' })
    },
    onError: fail('İnqrediyenti yadda saxlamaq alınmadı.'),
    onSettled: refresh,
  })
  const activeMutation = useMutation({
    mutationFn: (item: Ingredient) => setIngredientActive(token, item.id, !item.isActive),
    onSuccess: (item) => setNotice({ text: item.isActive ? `${item.name} yenidən aktivdir.` : `${item.name} deaktiv edildi — reseptlərdə və mədaxildə görünməyəcək.`, tone: 'success' }),
    onError: fail('Vəziyyəti dəyişmək alınmadı.'),
    onSettled: refresh,
  })
  const stockActionMutation = useMutation({
    mutationFn: ({ kind, item, value, note }: { kind: ActionKind; item: Ingredient; value: number; note: string | null }) =>
      kind === 'restock' ? restockIngredient(token, item.id, value, note)
        : kind === 'count' ? countIngredient(token, item.id, value, note)
          : wasteIngredient(token, item.id, value, note),
    onSuccess: (item, { kind }) => {
      setAction(null)
      const verb = kind === 'restock' ? 'mədaxil edildi' : kind === 'count' ? 'sayıldı' : 'silindi'
      setNotice({ text: `${item.name} ${verb}. Qalıq: ${qty(item.currentQuantity)} ${unitShort(item.unit)}`, tone: 'success' })
    },
    onError: fail('Əməliyyat alınmadı.'),
    onSettled: () => { refresh(); void queryClient.invalidateQueries({ queryKey: ['stock-movements'] }) },
  })
  const recipeMutation = useMutation({
    mutationFn: ({ menuItem, rows }: { menuItem: MenuItem; rows: { ingredientId: string; quantityRequired: number }[] }) =>
      rows.length === 0 ? clearRecipe(token, menuItem.id) : saveRecipe(token, menuItem.id, rows),
    onSuccess: (_, { menuItem, rows }) => setNotice({ text: rows.length === 0 ? `${menuItem.name} resepti silindi.` : `${menuItem.name} resepti yadda saxlanıldı.`, tone: 'success' }),
    onError: fail('Resepti yadda saxlamaq alınmadı.'),
    onSettled: refresh,
  })

  const query = search.trim().toLocaleLowerCase('az')
  const visibleIngredients = ingredients
    .filter((item) => filter === 'all' ? item.isActive : levelOf(item) === filter)
    .filter((item) => !query || item.name.toLocaleLowerCase('az').includes(query))
    // Bitən və az qalan yuxarıda — adminin ilk baxacağı yer.
    .sort((a, b) => ['out', 'low', 'ok', 'inactive'].indexOf(levelOf(a)) - ['out', 'low', 'ok', 'inactive'].indexOf(levelOf(b)) || a.name.localeCompare(b.name, 'az'))

  const actionItem = action ? ingredientsById.get(action.id) ?? null : null
  const historyItem = historyId ? ingredientsById.get(historyId) ?? null : null
  const busy = saveIngredientMutation.isPending || activeMutation.isPending || stockActionMutation.isPending

  if (userQuery.isPending) return <main className="admin-loading">Anbar hazırlanır…</main>

  return (
    <AdminLayout crumb="Anbar" crumbDetail="İnqrediyentlər və stok" badges={{ stock: lowCount + outCount }}>
      {!isAdmin ? (
        <div className="admin-content"><div className="stk-empty"><b>Bu bölmə admin üçündür</b><small>Anbarı idarə etmək üçün admin hesabı ilə daxil ol.</small></div></div>
      ) : (
        <div className="admin-content stk-content">
          <p className="admin-eyebrow">ANBAR VƏ STOK</p>
          <h1>Anbar.</h1>
          <p className="admin-intro">Məhsulları əlavə et, gələn malı mədaxil et, ayın sonunda say. Stok nəzarəti açıq olanda hər sifariş reseptə görə anbardan özü çıxılır.</p>

          <section className={`stk-control ${stockControlOn ? 'on' : ''}`} aria-label="Avtomatik stok nəzarəti">
            <div className="stk-control-main">
              <span className="stk-control-icon" aria-hidden="true">{stockControlOn ? '✓' : '⏻'}</span>
              <div>
                <small>AVTOMATİK STOK NƏZARƏTİ</small>
                <b>{stockControlOn ? 'Açıqdır — sifarişlər anbardan çıxılır' : 'Bağlıdır — sifarişlər anbara toxunmur'}</b>
                <p>{stockControlOn
                  ? 'Ofisiant sifariş verəndə reseptdəki inqrediyentlər anbardan çıxılır. Stok çatmasa, sifariş qəbul olunmur.'
                  : 'Anbarı yalnız əl ilə izləyirsən. Açmazdan əvvəl hər yeməyin reseptini yaz.'}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={stockControlOn}
              className="stk-big-switch"
              disabled={controlQuery.isPending || controlMutation.isPending}
              onClick={() => controlMutation.mutate(!stockControlOn)}
            >
              <span className="stk-big-switch-track"><i /></span>
              <b>{stockControlOn ? 'AÇIQ' : 'BAĞLI'}</b>
            </button>
            {missingRecipe.length > 0 && (
              <div className={`stk-control-warning ${stockControlOn ? 'danger' : ''}`}>
                <span>!</span>
                <p>
                  <b>{missingRecipe.length} yeməyin resepti yoxdur.</b>{' '}
                  {stockControlOn ? 'Stok nəzarəti açıq olduğu üçün bu yeməklər sifariş edilə bilməz.' : 'Stok nəzarətini açmazdan əvvəl onları tamamla.'}
                </p>
                <button type="button" onClick={() => setTab('recipes')}>Reseptləri tamamla →</button>
              </div>
            )}
          </section>

          <section className="stk-summary" aria-label="Anbarın xülasəsi">
            <button type="button" className={filter === 'all' && tab === 'ingredients' ? 'active' : ''} onClick={() => { setTab('ingredients'); setFilter('all') }}>
              <span>İNQREDİYENT</span><b>{activeIngredients.length}</b><small>aktiv məhsul</small>
            </button>
            <button type="button" className={`warn ${filter === 'low' && tab === 'ingredients' ? 'active' : ''}`} onClick={() => { setTab('ingredients'); setFilter('low') }}>
              <span>AZ QALIB</span><b>{lowCount}</b><small>minimuma çatıb</small>
            </button>
            <button type="button" className={`danger ${filter === 'out' && tab === 'ingredients' ? 'active' : ''}`} onClick={() => { setTab('ingredients'); setFilter('out') }}>
              <span>BİTİB</span><b>{outCount}</b><small>anbarda yoxdur</small>
            </button>
            <button type="button" className={tab === 'recipes' ? 'active' : ''} onClick={() => setTab('recipes')}>
              <span>RESEPTSİZ YEMƏK</span><b>{missingRecipe.length}</b><small>{menuItems.length} yeməkdən</small>
            </button>
          </section>

          <div className="stk-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'ingredients'} className={tab === 'ingredients' ? 'active' : ''} onClick={() => setTab('ingredients')}>İnqrediyentlər <span>{activeIngredients.length}</span></button>
            <button type="button" role="tab" aria-selected={tab === 'recipes'} className={tab === 'recipes' ? 'active' : ''} onClick={() => setTab('recipes')}>Reseptlər <span>{menuItems.length - missingRecipe.length}/{menuItems.length}</span></button>
          </div>

          {tab === 'ingredients' ? (
            <section className="stk-panel">
              <div className="stk-toolbar">
                <div className="stk-filters">
                  {([['all', 'Hamısı'], ['low', 'Az qalan'], ['out', 'Bitən'], ['inactive', 'Deaktiv']] as const).map(([value, label]) => (
                    <button key={value} type="button" className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>
                  ))}
                </div>
                <label className="stk-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Məhsul axtar" aria-label="İnqrediyent axtar" /></label>
                <button type="button" className="stk-primary" onClick={() => setEditing('new')}>+ Yeni inqrediyent</button>
              </div>

              {ingredientsQuery.isPending ? (
                <div className="stk-empty"><span className="stk-spinner" /><b>Anbar yüklənir…</b></div>
              ) : ingredients.length === 0 ? (
                <div className="stk-empty">
                  <span className="stk-empty-icon">▤</span>
                  <b>Anbar hələ boşdur</b>
                  <small>İlk məhsulu əlavə et: məsələn "Un", "Kartof", "Pomidor". Sonra gələn malı "+ Mədaxil" ilə yaz.</small>
                  <button type="button" className="stk-primary" onClick={() => setEditing('new')}>+ İlk inqrediyenti əlavə et</button>
                </div>
              ) : visibleIngredients.length === 0 ? (
                <div className="stk-empty stk-empty-small"><b>Uyğun məhsul yoxdur</b><small>Filtri və ya axtarışı dəyiş.</small></div>
              ) : (
                <div className="stk-list">
                  <div className="stk-row stk-row-head" aria-hidden="true"><span>MƏHSUL</span><span>QALIQ</span><span>MİNİMUM</span><span>ƏMƏLİYYAT</span></div>
                  {visibleIngredients.map((item) => (
                    <IngredientRow
                      key={item.id}
                      item={item}
                      busy={busy}
                      usedIn={recipes.filter((row) => row.ingredientId === item.id).length}
                      onAction={(kind) => setAction({ kind, id: item.id })}
                      onEdit={() => setEditing(item)}
                      onHistory={() => setHistoryId(item.id)}
                      onToggleActive={() => activeMutation.mutate(item)}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <RecipesPanel
              menuItems={menuItems}
              categoryName={(id) => categoriesQuery.data?.find((category) => category.id === id)?.name ?? 'Kateqoriyasız'}
              ingredients={activeIngredients}
              ingredientsById={ingredientsById}
              recipesByMenuItem={recipesByMenuItem}
              selectedId={selectedMenuItemId}
              onSelect={setSelectedMenuItemId}
              saving={recipeMutation.isPending}
              onSave={(menuItem, rows) => recipeMutation.mutate({ menuItem, rows })}
              onAddIngredient={() => setEditing('new')}
            />
          )}
        </div>
      )}

      <Dialog open={editing !== null} onClose={() => !busy && setEditing(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {editing !== null && (
          <IngredientDialog
            key={editing === 'new' ? 'new' : editing.id}
            item={editing === 'new' ? null : editing}
            busy={saveIngredientMutation.isPending}
            onSave={(request) => saveIngredientMutation.mutate({ id: editing === 'new' ? null : editing.id, request })}
            onClose={() => setEditing(null)}
          />
        )}
      </Dialog>

      <Dialog open={Boolean(actionItem)} onClose={() => !busy && setAction(null)} fullWidth maxWidth="xs" slotProps={{ paper: { className: 'stk-dialog' } }}>
        {action && actionItem && (
          <StockActionDialog
            key={`${action.kind}-${actionItem.id}`}
            kind={action.kind}
            item={actionItem}
            busy={stockActionMutation.isPending}
            onSubmit={(value, note) => stockActionMutation.mutate({ kind: action.kind, item: actionItem, value, note })}
            onClose={() => setAction(null)}
          />
        )}
      </Dialog>

      <Drawer anchor="right" open={Boolean(historyItem)} onClose={() => setHistoryId(null)} slotProps={{ paper: { className: 'stk-drawer' } }}>
        {historyItem && <HistoryPanel token={token} item={historyItem} onClose={() => setHistoryId(null)} />}
      </Drawer>

      <Snackbar open={Boolean(notice)} autoHideDuration={4500} onClose={() => setNotice(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <div className={`stk-toast ${notice?.tone === 'error' ? 'error' : ''}`} role="status">
          <span>{notice?.tone === 'error' ? '!' : '✓'}</span>
          {notice?.text}
        </div>
      </Snackbar>
    </AdminLayout>
  )
}

type IngredientRowProps = {
  item: Ingredient
  busy: boolean
  usedIn: number
  onAction: (kind: ActionKind) => void
  onEdit: () => void
  onHistory: () => void
  onToggleActive: () => void
}

function IngredientRow({ item, busy, usedIn, onAction, onEdit, onHistory, onToggleActive }: IngredientRowProps) {
  const level = levelOf(item)
  const unit = unitShort(item.unit)
  // Zolaq minimumun iki qatına qədər dolur; xətt minimumun yerini göstərir.
  const scale = Math.max(item.minimumQuantity * 2, item.currentQuantity, 1)
  const fill = Math.min(100, (item.currentQuantity / scale) * 100)
  const minMark = item.minimumQuantity > 0 ? (item.minimumQuantity / scale) * 100 : null

  return (
    <div className={`stk-row stk-row-${level}`}>
      <div className="stk-name">
        <span className="stk-dot" aria-hidden="true" />
        <div>
          <b>{item.name}</b>
          <small>{UNIT_LABELS[item.unit]?.long ?? ''}{usedIn > 0 ? ` · ${usedIn} reseptdə` : ' · reseptdə istifadə olunmur'}</small>
        </div>
      </div>

      <div className="stk-qty">
        <div className="stk-qty-top">
          <b>{qty(item.currentQuantity)}<em>{unit}</em></b>
          <span className={`stk-badge stk-badge-${level}`}>{LEVEL_LABELS[level]}</span>
        </div>
        <div className="stk-bar" aria-hidden="true">
          <i style={{ width: `${fill}%` }} />
          {minMark !== null && <span style={{ left: `${minMark}%` }} />}
        </div>
      </div>

      <div className="stk-min">{item.minimumQuantity > 0 ? `${qty(item.minimumQuantity)} ${unit}` : '—'}</div>

      <div className="stk-actions">
        {item.isActive ? (
          <>
            <button type="button" className="stk-act stk-act-in" disabled={busy} onClick={() => onAction('restock')} title="Gələn malı əlavə et">+ Mədaxil</button>
            <button type="button" className="stk-act" disabled={busy} onClick={() => onAction('count')} title="Faktiki qalığı yaz">Sayım</button>
            <button type="button" className="stk-act stk-act-out" disabled={busy} onClick={() => onAction('waste')} title="Xarab olan və ya itən məhsul">Silinmə</button>
          </>
        ) : (
          <button type="button" className="stk-act stk-act-in" disabled={busy} onClick={onToggleActive}>Aktiv et</button>
        )}
        <span className="stk-more">
          <button type="button" className="stk-icon-btn" onClick={onHistory} title="Tarixçə" aria-label={`${item.name} tarixçəsi`}>◷</button>
          <button type="button" className="stk-icon-btn" onClick={onEdit} title="Redaktə et" aria-label={`${item.name} redaktə et`}>✎</button>
          {item.isActive && <button type="button" className="stk-icon-btn" disabled={busy} onClick={onToggleActive} title="Deaktiv et" aria-label={`${item.name} deaktiv et`}>⦸</button>}
        </span>
      </div>
    </div>
  )
}

function IngredientDialog({ item, busy, onSave, onClose }: { item: Ingredient | null; busy: boolean; onSave: (request: IngredientWrite) => void; onClose: () => void }) {
  const [name, setName] = useState(item?.name ?? '')
  const [unit, setUnit] = useState<UnitValue>(item?.unit ?? Unit.Kilogram)
  const [rawMin, setRawMin] = useState(item ? qty(item.minimumQuantity) : '')
  const min = rawMin.trim() === '' ? 0 : parseNumber(rawMin)
  const unitLocked = Boolean(item && item.currentQuantity !== 0)
  const valid = name.trim().length > 0 && Number.isFinite(min) && min >= 0

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !busy) onSave({ name: name.trim(), unit, minimumQuantity: min })
  }

  return (
    <form className="stk-form" onSubmit={submit}>
      <span className="stk-form-mark">▤</span>
      <h3>{item ? 'İnqrediyenti redaktə et' : 'Yeni inqrediyent'}</h3>
      <p>{item ? 'Adı, ölçü vahidini və minimum qalığı dəyiş.' : 'Məsələn: "Toyuq filesi", kiloqramla, minimum 2 kq.'}</p>

      <label className="stk-field">
        <span>Adı</span>
        <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Toyuq filesi" maxLength={120} />
      </label>

      <div className="stk-field">
        <span>Ölçü vahidi</span>
        <div className="stk-units" role="radiogroup" aria-label="Ölçü vahidi">
          {(Object.keys(UNIT_LABELS).map(Number) as UnitValue[]).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={unit === value} disabled={unitLocked} className={unit === value ? 'active' : ''} onClick={() => setUnit(value)}>
              <b>{UNIT_LABELS[value].short}</b><small>{UNIT_LABELS[value].long}</small>
            </button>
          ))}
        </div>
        {unitLocked && <small className="stk-help">Anbarda məhsul olduğu üçün vahidi dəyişmək olmur. Əvvəl sayımla qalığı 0 et.</small>}
      </div>

      <label className="stk-field">
        <span>Minimum qalıq <small>— bundan az olanda "Az qalıb" xəbərdarlığı çıxır</small></span>
        <div className="stk-input-unit">
          <input inputMode="decimal" value={rawMin} onChange={(event) => setRawMin(event.target.value)} placeholder="0" />
          <em>{unitShort(unit)}</em>
        </div>
      </label>

      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className="stk-primary" disabled={busy || !valid}>{busy ? 'Saxlanılır…' : item ? 'Yadda saxla' : 'Əlavə et'}</button>
      </div>
    </form>
  )
}

const ACTION_COPY: Record<ActionKind, { title: string; text: string; label: string; button: string; mark: string }> = {
  restock: { title: 'Mədaxil', text: 'Gələn malın miqdarını yaz — anbardakı qalığa əlavə olunacaq.', label: 'Gələn miqdar', button: 'Mədaxil et', mark: '+' },
  count: { title: 'Sayım', text: 'Anbarda faktiki nə qədər olduğunu yaz. Fərq avtomatik düzəliş kimi qeyd olunur.', label: 'Faktiki qalıq', button: 'Sayımı yadda saxla', mark: '=' },
  waste: { title: 'Silinmə / itki', text: 'Xarab olan, düşüb dağılan və ya istifadəyə yararsız məhsulu yaz — anbardan çıxılacaq.', label: 'Silinən miqdar', button: 'Anbardan sil', mark: '−' },
}

function StockActionDialog({ kind, item, busy, onSubmit, onClose }: {
  kind: ActionKind
  item: Ingredient
  busy: boolean
  onSubmit: (value: number, note: string | null) => void
  onClose: () => void
}) {
  const copy = ACTION_COPY[kind]
  const unit = unitShort(item.unit)
  const [raw, setRaw] = useState(kind === 'count' ? qty(item.currentQuantity) : '')
  const [note, setNote] = useState('')
  const value = parseNumber(raw)
  const valid = raw.trim() !== '' && Number.isFinite(value) && (kind === 'count' ? value >= 0 : value > 0)
  const after = !valid ? item.currentQuantity : kind === 'restock' ? item.currentQuantity + value : kind === 'count' ? value : item.currentQuantity - value
  const tooMuch = kind === 'waste' && valid && after < 0
  const presets = item.unit === Unit.Gram || item.unit === Unit.Milliliter ? [100, 250, 500, 1000] : [1, 2, 5, 10]

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (valid && !tooMuch && !busy) onSubmit(Math.round(value * 1000) / 1000, note.trim() || null)
  }

  return (
    <form className={`stk-form stk-form-${kind}`} onSubmit={submit}>
      <span className="stk-form-mark">{copy.mark}</span>
      <h3>{copy.title}: {item.name}</h3>
      <p>{copy.text}</p>

      <label className="stk-field">
        <span>{copy.label}</span>
        <div className="stk-input-unit stk-input-big">
          <input autoFocus inputMode="decimal" value={raw} onChange={(event) => setRaw(event.target.value)} placeholder="0" />
          <em>{unit}</em>
        </div>
      </label>

      {kind !== 'count' && (
        <div className="stk-presets">
          {presets.map((preset) => <button key={preset} type="button" onClick={() => setRaw(String(preset))}>{kind === 'restock' ? '+' : '−'}{preset} {unit}</button>)}
        </div>
      )}

      <label className="stk-field">
        <span>Qeyd <small>— istəyə görə</small></span>
        <input value={note} onChange={(event) => setNote(event.target.value)} placeholder={kind === 'restock' ? 'Təchizatçı, qaimə nömrəsi…' : kind === 'waste' ? 'Səbəb: xarab olub, düşüb…' : 'Ay sonu sayımı'} maxLength={500} />
      </label>

      <div className={`stk-preview ${tooMuch ? 'error' : ''}`}>
        <div><span>İndiki qalıq</span><b>{qty(item.currentQuantity)} {unit}</b></div>
        <div className="stk-preview-total">
          <span>{tooMuch ? 'Anbarda bu qədər yoxdur' : 'Yeni qalıq'}</span>
          <b>{qty(Math.max(after, 0))} {unit}</b>
        </div>
      </div>

      <div className="stk-form-actions">
        <button type="button" className="stk-secondary" onClick={onClose} disabled={busy}>Geri</button>
        <button type="submit" className={`stk-primary ${kind === 'waste' ? 'stk-primary-danger' : ''}`} disabled={busy || !valid || tooMuch}>{busy ? 'Yadda saxlanılır…' : copy.button}</button>
      </div>
    </form>
  )
}

function HistoryPanel({ token, item, onClose }: { token: string; item: Ingredient; onClose: () => void }) {
  const movementsQuery = useQuery({ queryKey: ['stock-movements', token, item.id], queryFn: () => getMovements(token, item.id), retry: false })
  const unit = unitShort(item.unit)

  return (
    <div className="stk-history">
      <header>
        <div><small>TARİXÇƏ</small><h3>{item.name}</h3><p>Qalıq: <b>{qty(item.currentQuantity)} {unit}</b></p></div>
        <button type="button" className="stk-icon-btn" onClick={onClose} aria-label="Bağla">×</button>
      </header>
      {movementsQuery.isPending ? (
        <div className="stk-empty stk-empty-small"><span className="stk-spinner" /></div>
      ) : movementsQuery.isError ? (
        <div className="stk-empty stk-empty-small"><b>Tarixçə yüklənmədi</b></div>
      ) : movementsQuery.data.length === 0 ? (
        <div className="stk-empty stk-empty-small"><b>Hələ hərəkət yoxdur</b><small>Mədaxil, sayım və sifarişlər burada görünəcək.</small></div>
      ) : (
        <ol className="stk-timeline">
          {movementsQuery.data.map((movement) => (
            <li key={movement.id} className={movement.quantityChange > 0 ? 'in' : 'out'}>
              <span className="stk-timeline-mark" aria-hidden="true">{movement.quantityChange > 0 ? '+' : '−'}</span>
              <div>
                <b>{MOVEMENT_LABELS[movement.type] ?? 'Hərəkət'}</b>
                <small>{dateTime(movement.createdAt)}{movement.createdByName ? ` · ${movement.createdByName}` : ''}</small>
                {movement.note && movement.type !== MovementType.Consumed && <em>{movement.note}</em>}
              </div>
              <strong>{movement.quantityChange > 0 ? '+' : '−'}{qty(Math.abs(movement.quantityChange))} {unit}</strong>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

type RecipesPanelProps = {
  menuItems: MenuItem[]
  categoryName: (id: string) => string
  ingredients: Ingredient[]
  ingredientsById: Map<string, Ingredient>
  recipesByMenuItem: Map<string, RecipeRow[]>
  selectedId: string | null
  onSelect: (id: string) => void
  saving: boolean
  onSave: (menuItem: MenuItem, rows: { ingredientId: string; quantityRequired: number }[]) => void
  onAddIngredient: () => void
}

function RecipesPanel({ menuItems, categoryName, ingredients, ingredientsById, recipesByMenuItem, selectedId, onSelect, saving, onSave, onAddIngredient }: RecipesPanelProps) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLocaleLowerCase('az')
  // Reseptsiz yeməklər yuxarıda — tamamlanmalı olanlar.
  const sorted = [...menuItems]
    .filter((item) => !query || item.name.toLocaleLowerCase('az').includes(query))
    .sort((a, b) => Number(recipesByMenuItem.has(a.id)) - Number(recipesByMenuItem.has(b.id)) || a.name.localeCompare(b.name, 'az'))
  const selected = menuItems.find((item) => item.id === selectedId) ?? sorted[0] ?? null

  if (menuItems.length === 0) {
    return <section className="stk-panel"><div className="stk-empty"><b>Menyuda yemək yoxdur</b><small>Əvvəlcə Menyu bölməsində yemək əlavə et, sonra reseptini burada yaz.</small></div></section>
  }

  return (
    <section className="stk-recipes">
      <div className="stk-recipe-list">
        <label className="stk-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Yemək axtar" aria-label="Yemək axtar" /></label>
        <ul>
          {sorted.map((item) => {
            const rows = recipesByMenuItem.get(item.id)
            return (
              <li key={item.id}>
                <button type="button" className={selected?.id === item.id ? 'active' : ''} onClick={() => onSelect(item.id)}>
                  <span><b>{item.name}</b><small>{categoryName(item.menuCategoryId)}</small></span>
                  {rows ? <em className="ok">✓ {rows.length}</em> : <em className="missing">resept yoxdur</em>}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      {selected && (
        <RecipeEditor
          key={selected.id + (recipesByMenuItem.get(selected.id)?.length ?? 0)}
          menuItem={selected}
          categoryName={categoryName(selected.menuCategoryId)}
          initialRows={recipesByMenuItem.get(selected.id) ?? []}
          ingredients={ingredients}
          ingredientsById={ingredientsById}
          saving={saving}
          onSave={(rows) => onSave(selected, rows)}
          onAddIngredient={onAddIngredient}
        />
      )}
    </section>
  )
}

type DraftRow = { key: number; ingredientId: string; raw: string }

function RecipeEditor({ menuItem, categoryName, initialRows, ingredients, ingredientsById, saving, onSave, onAddIngredient }: {
  menuItem: MenuItem
  categoryName: string
  initialRows: RecipeRow[]
  ingredients: Ingredient[]
  ingredientsById: Map<string, Ingredient>
  saving: boolean
  onSave: (rows: { ingredientId: string; quantityRequired: number }[]) => void
  onAddIngredient: () => void
}) {
  const [rows, setRows] = useState<DraftRow[]>(() => initialRows.map((row, index) => ({ key: index, ingredientId: row.ingredientId, raw: qty(row.quantityRequired) })))
  const [nextKey, setNextKey] = useState(initialRows.length)

  const parsed = rows.map((row) => ({ ...row, value: parseNumber(row.raw) }))
  const filled = parsed.filter((row) => row.ingredientId)
  const duplicate = new Set(filled.map((row) => row.ingredientId)).size !== filled.length
  const invalid = filled.some((row) => !Number.isFinite(row.value) || row.value <= 0)
  const changed = JSON.stringify(filled.map((row) => [row.ingredientId, row.value])) !== JSON.stringify(initialRows.map((row) => [row.ingredientId, row.quantityRequired]))
  // Anbardakı qalıqla bu yeməkdən neçə porsiya çıxar — ən az çatan inqrediyent həll edir.
  const portions = !invalid && filled.length > 0
    ? Math.min(...filled.map((row) => Math.floor((ingredientsById.get(row.ingredientId)?.currentQuantity ?? 0) / row.value)))
    : null

  const addRow = () => { setRows((current) => [...current, { key: nextKey, ingredientId: '', raw: '' }]); setNextKey((key) => key + 1) }
  const updateRow = (key: number, patch: Partial<DraftRow>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row))
  const removeRow = (key: number) => setRows((current) => current.filter((row) => row.key !== key))

  return (
    <div className="stk-recipe-editor">
      <header>
        <div>
          <small>{categoryName.toLocaleUpperCase('az')}</small>
          <h3>{menuItem.name}</h3>
          <p>1 porsiya üçün lazım olan inqrediyentlər</p>
        </div>
        <span className="stk-price">{menuItem.price.toFixed(2)} ₼</span>
      </header>

      {portions !== null && (
        <div className={`stk-portions ${portions === 0 ? 'zero' : portions < 10 ? 'low' : ''}`}>
          <b>{portions}</b>
          <span>porsiya hazırlamaq olar<br /><small>indiki anbar qalığı ilə</small></span>
        </div>
      )}

      {ingredients.length === 0 ? (
        <div className="stk-empty stk-empty-small">
          <b>Əvvəlcə inqrediyent əlavə et</b>
          <small>Resept yazmaq üçün anbarda ən azı bir məhsul olmalıdır.</small>
          <button type="button" className="stk-primary" onClick={onAddIngredient}>+ İnqrediyent</button>
        </div>
      ) : (
        <>
          <ul className="stk-recipe-rows">
            {parsed.map((row) => {
              const ingredient = ingredientsById.get(row.ingredientId)
              return (
                <li key={row.key}>
                  <select value={row.ingredientId} onChange={(event) => updateRow(row.key, { ingredientId: event.target.value })} aria-label="İnqrediyent">
                    <option value="">İnqrediyent seç…</option>
                    {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <div className="stk-input-unit">
                    <input inputMode="decimal" value={row.raw} onChange={(event) => updateRow(row.key, { raw: event.target.value })} placeholder="0" aria-label="Miqdar" />
                    <em>{ingredient ? unitShort(ingredient.unit) : ''}</em>
                  </div>
                  <button type="button" className="stk-icon-btn" onClick={() => removeRow(row.key)} aria-label="Sətri sil">×</button>
                </li>
              )
            })}
          </ul>
          {rows.length === 0 && <p className="stk-recipe-hint">Bu yeməyin resepti yoxdur. "+ İnqrediyent əlavə et" ilə başla — məsələn, Plov üçün 0.15 kq düyü, 0.1 kq ət.</p>}
          <button type="button" className="stk-add-row" onClick={addRow}>+ İnqrediyent əlavə et</button>
          {duplicate && <p className="stk-error">Eyni inqrediyent iki dəfə seçilib.</p>}
          {invalid && <p className="stk-error">Hər sətirdə miqdar 0-dan böyük olmalıdır.</p>}

          <div className="stk-form-actions">
            {initialRows.length > 0 && <button type="button" className="stk-link-danger" disabled={saving} onClick={() => onSave([])}>Resepti sil</button>}
            <button
              type="button"
              className="stk-primary"
              disabled={saving || !changed || duplicate || invalid || filled.length === 0}
              onClick={() => onSave(filled.map((row) => ({ ingredientId: row.ingredientId, quantityRequired: Math.round(row.value * 10000) / 10000 })))}
            >
              {saving ? 'Saxlanılır…' : changed ? 'Resepti yadda saxla' : 'Dəyişiklik yoxdur'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
