import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CellStyleModule, ClientSideRowModelModule, ModuleRegistry, themeQuartz } from 'ag-grid-community'
import type { ColDef } from 'ag-grid-community'
import { AgGridReact } from 'ag-grid-react'
import {
  Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, MenuItem as SelectItem, Snackbar, Stack, Switch, TextField,
} from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded'
import { useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import {
  createMenuCategory, createMenuItem, deactivateMenuItem, deleteMenuCategory, getCurrentUser,
  getMenuCategories, getMenuItems, setMenuItemAvailability, setMenuItemReward, setMenuItemRewards, updateMenuCategory,
  updateMenuItem,
} from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import type {
  MenuCategory, MenuCategoryWriteRequest, MenuItem, MenuItemWriteRequest,
} from '../auth/authTypes'
import RewardsDialog from './RewardsDialog'
import { DEFAULT_STATION_ICON, getStations, KITCHEN_STATION, stationLabel } from '../team/teamApi'
import './MenuManagementPage.css'

ModuleRegistry.registerModules([CellStyleModule, ClientSideRowModelModule])

const gridTheme = themeQuartz.withParams({
  backgroundColor: '#fbfbf8', foregroundColor: '#30372f', headerBackgroundColor: '#f4f5ef',
  borderColor: '#e5e6de', rowHoverColor: '#f4f5ef', accentColor: '#6f8058',
  fontFamily: 'Inter, system-ui, sans-serif', fontSize: 14, headerFontSize: 12,
})

const blankCategory: MenuCategoryWriteRequest = { name: '', sortOrder: 1, description: null, stationId: null }
const blankItem: MenuItemWriteRequest = { menuCategoryId: '', name: '', price: 0, description: null, imageUrl: null, stationId: null }

// Select boş dəyəri göstərmir: "kitchen" — əsas Mətbəx, "inherit" — kateqoriyaya görə.
const KITCHEN_VALUE = 'kitchen'
const INHERIT_VALUE = 'inherit'

export default function MenuManagementPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const token = session?.accessToken ?? ''
  const [activeCategoryId, setActiveCategoryId] = useState('all')
  const [categoryDialog, setCategoryDialog] = useState(false)
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null)
  const [categoryForm, setCategoryForm] = useState(blankCategory)
  const [itemDialog, setItemDialog] = useState(false)
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null)
  const [itemForm, setItemForm] = useState(blankItem)
  const [rawReward, setRawReward] = useState('')
  const [rewardsOpen, setRewardsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [errorNotice, setErrorNotice] = useState(false)
  const queryKey = ['menu', token] as const
  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token), enabled: Boolean(token), retry: false })
  const categoriesQuery = useQuery({ queryKey: [...queryKey, 'categories'], queryFn: () => getMenuCategories(token), enabled: Boolean(userQuery.data), retry: false })
  const itemsQuery = useQuery({ queryKey: [...queryKey, 'items'], queryFn: () => getMenuItems(token), enabled: Boolean(userQuery.data), retry: false })
  const stationsQuery = useQuery({ queryKey: ['stations', token], queryFn: () => getStations(token), enabled: Boolean(userQuery.data), retry: false })
  const isAdmin = userQuery.data?.roles.includes('Admin') ?? false

  useEffect(() => {
    if (userQuery.isError) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, navigate, userQuery.isError])

  const refreshMenu = async () => { await queryClient.invalidateQueries({ queryKey }) }
  const failed = (error: Error) => { setErrorNotice(true); setNotice(error.message || 'Əməliyyat zamanı xəta baş verdi.') }
  const categoryMutation = useMutation({
    mutationFn: () => editingCategory
      ? updateMenuCategory(token, editingCategory.id, categoryForm)
      : createMenuCategory(token, categoryForm),
    onSuccess: async (category) => {
      await refreshMenu()
      setActiveCategoryId(category.id)
      setCategoryDialog(false)
      setNotice(editingCategory ? 'Kateqoriya yeniləndi.' : 'Kateqoriya əlavə edildi.')
      setErrorNotice(false)
    },
    onError: failed,
  })
  const itemMutation = useMutation({
    mutationFn: async () => {
      const saved = editingItem
        ? await updateMenuItem(token, editingItem.id, itemForm)
        : await createMenuItem(token, itemForm)
      // Bal ayrıca saxlanır — yalnız dəyişibsə göndərilir.
      const reward = rawReward.trim() === '' ? null : Number(rawReward)
      if (reward !== (editingItem?.rewardPoints ?? null)) await setMenuItemReward(token, editingItem?.id ?? saved.id, reward)
      return saved
    },
    onSuccess: async () => {
      await refreshMenu()
      setItemDialog(false)
      setNotice(editingItem ? 'Yemək yeniləndi.' : 'Yemək menyuya əlavə edildi.')
      setErrorNotice(false)
    },
    onError: failed,
  })
  const rewardsMutation = useMutation({
    mutationFn: (changes: { menuItemId: string; points: number | null }[]) => setMenuItemRewards(token, changes),
    onSuccess: async (_, changes) => {
      await refreshMenu()
      setRewardsOpen(false)
      setNotice(`${changes.length} yeməyin balı yeniləndi.`)
      setErrorNotice(false)
    },
    onError: failed,
  })
  const availabilityMutation = useMutation({
    mutationFn: ({ item, value }: { item: MenuItem; value: boolean }) => setMenuItemAvailability(token, item.id, value),
    onSuccess: async () => { await refreshMenu(); setNotice('Mövcudluq yeniləndi.') },
    onError: failed,
  })
  const deactivateMutation = useMutation({
    mutationFn: (item: MenuItem) => deactivateMenuItem(token, item.id),
    onSuccess: async () => { await refreshMenu(); setNotice('Yemək menyudan çıxarıldı.') },
    onError: failed,
  })

  const deleteCategoryMutation = useMutation({
    mutationFn: (category: MenuCategory) => deleteMenuCategory(token, category.id),
    onSuccess: async (_, category) => {
      await refreshMenu()
      setActiveCategoryId('all')
      setCategoryDialog(false)
      setNotice(`${category.name} kateqoriyası silindi.`)
      setErrorNotice(false)
    },
    onError: failed,
  })

  // Silinmiş kateqoriya bazada qalır, menyuda görünmür.
  const categories = (categoriesQuery.data ?? []).filter((category) => category.isActive)
  const items = itemsQuery.data ?? []
  const visibleItems = items.filter((item) => activeCategoryId === 'all' || item.menuCategoryId === activeCategoryId)
  const categoryName = (id: string) => categories.find((category) => category.id === id)?.name ?? 'Kateqoriyasız'
  const stations = stationsQuery.data ?? []
  const categoryStationId = (id: string) => categories.find((category) => category.id === id)?.stationId ?? null
  // Yeməyin öz seçimi yoxdursa, kateqoriyanın yeri götürülür.
  const itemStationId = (item: MenuItem) => item.stationId ?? categoryStationId(item.menuCategoryId)
  // Deaktiv yer seçimdən çıxır, amma artıq ona bağlı forma üçün görünür qalır.
  const stationChoices = (currentId: string | null) => stations.filter((station) => station.isActive || station.id === currentId)
  const formCategoryStationId = categoryStationId(itemForm.menuCategoryId)
  const formCategoryStation = stationLabel(formCategoryStationId, stations)
  // Mətbəx sakit boz, ayrıca yerlər (Bar…) seçilən rəngdə; "•" — yemək üçün ayrıca seçilib.
  const stationBadge = (id: string | null, own: boolean) => {
    const label = stationLabel(id, stations)
    return <i className={`menu-station-badge ${id ? 'station' : ''}`} title={own ? 'Bu yemək üçün ayrıca seçilib' : 'Kateqoriyanın hazırlanma yeri'}>{label.icon} {label.name}{own ? ' •' : ''}</i>
  }
  const columns: ColDef<MenuItem>[] = [
    { field: 'name', headerName: 'Yeməyin adı', minWidth: 190, flex: 1.4, cellRenderer: ({ data }: { data?: MenuItem }) => data && <div className="menu-grid-name"><span className="menu-food-icon"><RestaurantMenuRoundedIcon fontSize="small" /></span><span><b>{data.name}</b><small>{stationBadge(itemStationId(data), Boolean(data.stationId))}{data.rewardPoints ? <i className="menu-reward-badge">★ {data.rewardPoints} bal</i> : null}{data.description || 'Təsvir əlavə edilməyib'}</small></span></div> },
    { field: 'menuCategoryId', headerName: 'Kateqoriya', minWidth: 135, flex: 0.8, valueGetter: ({ data }) => data ? categoryName(data.menuCategoryId) : '' },
    { field: 'price', headerName: 'Qiymət', minWidth: 105, flex: 0.55, valueFormatter: ({ value }) => `${Number(value).toFixed(2)} ₼`, cellClass: 'menu-price-cell' },
    { field: 'isAvailable', headerName: 'Vəziyyət', minWidth: 125, flex: 0.6, cellRenderer: ({ data }: { data?: MenuItem }) => data && <Chip size="small" label={data.isAvailable ? 'Mövcuddur' : 'Mövcud deyil'} className={data.isAvailable ? 'menu-chip-available' : 'menu-chip-off'} /> },
    { headerName: 'Əməliyyat', minWidth: 128, maxWidth: 150, sortable: false, filter: false, cellRenderer: ({ data }: { data?: MenuItem }) => data && <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}><IconButton size="small" aria-label={`${data.name} redaktə et`} onClick={() => openItem(data)}><EditOutlinedIcon fontSize="small" /></IconButton><Switch size="small" checked={data.isAvailable} onChange={(_, value) => availabilityMutation.mutate({ item: data, value })} slotProps={{ input: { 'aria-label': `${data.name} mövcudluğu` } }} /><IconButton size="small" color="error" aria-label={`${data.name} menyudan çıxar`} onClick={() => { if (window.confirm(`“${data.name}” yeməyi menyudan çıxarılsın?`)) deactivateMutation.mutate(data) }}>×</IconButton></Stack> },
  ]

  const openCategory = (category?: MenuCategory) => {
    setEditingCategory(category ?? null)
    setCategoryForm(category ? { name: category.name, sortOrder: category.sortOrder, description: category.description, stationId: category.stationId ?? null } : { ...blankCategory, sortOrder: categories.length + 1 })
    setCategoryDialog(true)
  }
  function openItem(item?: MenuItem) {
    setEditingItem(item ?? null)
    setItemForm(item
      ? { menuCategoryId: item.menuCategoryId, name: item.name, price: item.price, description: item.description, imageUrl: item.imageUrl, stationId: item.stationId ?? null }
      : { ...blankItem, menuCategoryId: activeCategoryId === 'all' ? categories[0]?.id ?? '' : activeCategoryId })
    setRawReward(item?.rewardPoints ? String(item.rewardPoints) : '')
    setItemDialog(true)
  }
  const submitCategory = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); categoryMutation.mutate() }
  const submitItem = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); itemMutation.mutate() }

  if (userQuery.isPending) return <main className="admin-loading">Menyu hazırlanır…</main>

  return <AdminLayout crumb="Menyu" crumbDetail="Kateqoriyalar və yeməklər" topbarRight={<span className="admin-live"><i /> Canlı idarəetmə</span>}>
      <div className="admin-content menu-content">
        <div className="menu-heading-row"><div><p className="admin-eyebrow">RESTORAN MENYUSU</p><h1>Menyunu idarə et.</h1><p className="admin-intro">Kateqoriyaları və təqdim etdiyin yeməkləri buradan yenilə.</p></div><div className="menu-heading-actions"><Button className="menu-outline-button" variant="outlined" onClick={() => setRewardsOpen(true)} disabled={!isAdmin || items.length === 0}>★ Yeməklərin balları</Button><Button className="menu-primary-button" variant="contained" startIcon={<AddRoundedIcon />} onClick={() => openItem()} disabled={!isAdmin || categories.length === 0}>Yemək əlavə et</Button></div></div>
        {!isAdmin && <Alert severity="info" sx={{ mt: 3 }}>Menyuya baxa bilərsən. Dəyişikliklər üçün admin hesabı lazımdır.</Alert>}
        <section className="menu-overview" aria-label="Menyu xülasəsi"><article><span>KATEQORİYALAR</span><b>{categoriesQuery.isPending ? '—' : categories.length.toString().padStart(2, '0')}</b><small>Menyu bölmələri</small></article><article><span>YEMƏKLƏR</span><b>{itemsQuery.isPending ? '—' : items.length.toString().padStart(2, '0')}</b><small>{items.filter((item) => item.isAvailable).length} hazırda mövcuddur</small></article><article className="menu-highlight-card"><span>SEÇİLMİŞ BÖLMƏ</span><b>{activeCategoryId === 'all' ? 'Bütün menyu' : categoryName(activeCategoryId)}</b><small>{visibleItems.length} yemək göstərilir</small></article></section>
        <section className="menu-catalog-panel">
          <div className="menu-panel-heading"><div><p className="admin-eyebrow">KATALOQ</p><h2>Kateqoriyalar</h2><p className="admin-intro">Menyu bölmələrini seç və çeşidlərə bax.</p></div>{isAdmin && <Button className="menu-outline-button" variant="outlined" startIcon={<AddRoundedIcon />} onClick={() => openCategory()}>Kateqoriya</Button>}</div>
          <div className="menu-category-strip"><button className={activeCategoryId === 'all' ? 'menu-category-tab active' : 'menu-category-tab'} onClick={() => setActiveCategoryId('all')}>Hamısı <span>{items.length}</span></button>{categories.map((category) => <div key={category.id} className={activeCategoryId === category.id ? 'menu-category-tab-wrap active' : 'menu-category-tab-wrap'}><button className="menu-category-tab" onClick={() => setActiveCategoryId(category.id)} title={`Hazırlanır: ${stationLabel(category.stationId, stations).name}`}>{category.stationId && <i className="menu-tab-station" aria-hidden="true">{stationLabel(category.stationId, stations).icon}</i>}{category.name}<span>{items.filter((item) => item.menuCategoryId === category.id).length}</span></button>{isAdmin && <IconButton size="small" aria-label={`${category.name} redaktə et`} onClick={() => openCategory(category)}><EditOutlinedIcon fontSize="inherit" /></IconButton>}</div>)}</div>
          {(categoriesQuery.isError || itemsQuery.isError) && <Alert severity="error" sx={{ mt: 2 }}>Menyu məlumatlarını yükləmək olmadı. API-nin işlədiyinə və giriş sessiyasına bax.</Alert>}
          <div className="menu-table-heading"><div><h3>{activeCategoryId === 'all' ? 'Bütün yeməklər' : categoryName(activeCategoryId)}</h3><span>{visibleItems.length} çeşid</span></div><span className="menu-table-note">Yenilənmiş menyu</span></div>
          {categoriesQuery.isPending || itemsQuery.isPending ? <div className="menu-grid-empty">Menyu yüklənir…</div> : visibleItems.length === 0 ? <div className="menu-grid-empty"><span className="menu-empty-mark"><RestaurantMenuRoundedIcon /></span><b>Bu bölmədə hələ yemək yoxdur</b><small>İlk yeməyi əlavə edib menyunu tamamlaya bilərsən.</small>{isAdmin && <Button startIcon={<AddRoundedIcon />} onClick={() => openItem()} disabled={categories.length === 0}>Yemək əlavə et</Button>}</div> : <div className="menu-grid-wrap"><AgGridReact<MenuItem> theme={gridTheme} rowData={visibleItems} columnDefs={columns} getRowId={({ data }) => data.id} rowHeight={72} headerHeight={45} domLayout="autoHeight" suppressCellFocus /></div>}
        </section>
        {categories.length === 0 && !categoriesQuery.isPending && isAdmin && <Alert className="menu-first-category" severity="info" action={<Button color="inherit" size="small" onClick={() => openCategory()}>Kateqoriya yarat</Button>}>Yemək əlavə etmək üçün əvvəlcə kateqoriya yarat.</Alert>}
      </div>
    <Dialog open={categoryDialog} onClose={() => setCategoryDialog(false)} fullWidth maxWidth="xs"><form onSubmit={submitCategory}><DialogTitle>{editingCategory ? 'Kateqoriyanı redaktə et' : 'Yeni kateqoriya'}</DialogTitle><DialogContent className="menu-dialog-fields"><TextField autoFocus required label="Kateqoriya adı" value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} /><TextField label="Qısa təsvir" multiline minRows={2} value={categoryForm.description ?? ''} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value || null })} /><TextField select label="Hazırlanma yeri" value={categoryForm.stationId ?? KITCHEN_VALUE} onChange={(event) => setCategoryForm({ ...categoryForm, stationId: event.target.value === KITCHEN_VALUE ? null : event.target.value })} helperText="Bu kateqoriyanın sifarişləri hansı ekrana getsin"><SelectItem value={KITCHEN_VALUE}>{KITCHEN_STATION.icon} {KITCHEN_STATION.name}</SelectItem>{stationChoices(categoryForm.stationId).map((station) => <SelectItem key={station.id} value={station.id}>{station.icon || DEFAULT_STATION_ICON} {station.name}{station.isActive ? '' : ' (deaktiv)'}</SelectItem>)}</TextField><TextField label="Sıra nömrəsi" type="number" required slotProps={{ htmlInput: { min: 1 } }} value={categoryForm.sortOrder} onChange={(event) => setCategoryForm({ ...categoryForm, sortOrder: Number(event.target.value) })} /></DialogContent><DialogActions>{editingCategory && <Button color="error" sx={{ mr: 'auto' }} disabled={deleteCategoryMutation.isPending} onClick={() => { if (window.confirm(`“${editingCategory.name}” kateqoriyası silinsin?`)) deleteCategoryMutation.mutate(editingCategory) }}>Sil</Button>}<Button onClick={() => setCategoryDialog(false)}>Bağla</Button><Button type="submit" variant="contained" disabled={categoryMutation.isPending}>{categoryMutation.isPending ? 'Saxlanır…' : 'Yadda saxla'}</Button></DialogActions></form></Dialog>
    <Dialog open={rewardsOpen} onClose={() => !rewardsMutation.isPending && setRewardsOpen(false)} fullWidth maxWidth="md">{rewardsOpen && <RewardsDialog items={items} categories={categories} busy={rewardsMutation.isPending} onSave={(changes) => rewardsMutation.mutate(changes)} onClose={() => setRewardsOpen(false)} />}</Dialog>
    <Dialog open={itemDialog} onClose={() => setItemDialog(false)} fullWidth maxWidth="sm"><form onSubmit={submitItem}><DialogTitle>{editingItem ? 'Yeməyi redaktə et' : 'Menyuya yeni yemək'}</DialogTitle><DialogContent className="menu-dialog-fields"><TextField select label="Kateqoriya" required value={itemForm.menuCategoryId} onChange={(event) => setItemForm({ ...itemForm, menuCategoryId: event.target.value })}>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</TextField><TextField autoFocus required label="Yeməyin adı" value={itemForm.name} onChange={(event) => setItemForm({ ...itemForm, name: event.target.value })} /><TextField required label="Qiymət (₼)" type="number" slotProps={{ htmlInput: { min: 0, step: '0.01' } }} value={itemForm.price} onChange={(event) => setItemForm({ ...itemForm, price: Number(event.target.value) })} /><TextField label="Balla qiymət (istəyə görə)" value={rawReward} onChange={(event) => setRawReward(event.target.value.replace(/\D/g, '').slice(0, 6))} error={rawReward !== '' && Number(rawReward) < 1} helperText={rawReward ? `Müştəri bu yeməyi ${rawReward} bala pulsuz ala bilər` : 'Boş qalsa, yemək yalnız pulla satılır'} slotProps={{ htmlInput: { inputMode: 'numeric' } }} /><TextField select label="Hazırlanma yeri" value={itemForm.stationId ?? INHERIT_VALUE} onChange={(event) => setItemForm({ ...itemForm, stationId: event.target.value === INHERIT_VALUE ? null : event.target.value })} helperText={itemForm.stationId ? 'Bu yemək kateqoriyadan fərqli yerdə hazırlanır' : 'Adətən kateqoriyanın yeri kifayətdir'}><SelectItem value={INHERIT_VALUE}>Kateqoriyaya görə ({formCategoryStation.icon} {formCategoryStation.name})</SelectItem>{formCategoryStationId && <SelectItem value={KITCHEN_VALUE} disabled>{KITCHEN_STATION.icon} {KITCHEN_STATION.name} — kateqoriyanı Mətbəxə keçir</SelectItem>}{stationChoices(itemForm.stationId).filter((station) => station.id !== formCategoryStationId).map((station) => <SelectItem key={station.id} value={station.id}>{station.icon || DEFAULT_STATION_ICON} {station.name}{station.isActive ? '' : ' (deaktiv)'}</SelectItem>)}</TextField><TextField label="Təsvir" multiline minRows={2} value={itemForm.description ?? ''} onChange={(event) => setItemForm({ ...itemForm, description: event.target.value || null })} /><TextField label="Şəkil linki (istəyə görə)" value={itemForm.imageUrl ?? ''} onChange={(event) => setItemForm({ ...itemForm, imageUrl: event.target.value || null })} /></DialogContent><DialogActions><Button onClick={() => setItemDialog(false)}>Bağla</Button><Button type="submit" variant="contained" disabled={itemMutation.isPending || categories.length === 0 || (rawReward !== '' && Number(rawReward) < 1)}>{itemMutation.isPending ? 'Saxlanır…' : 'Yadda saxla'}</Button></DialogActions></form></Dialog>
    <Snackbar open={Boolean(notice)} autoHideDuration={4000} onClose={() => setNotice('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}><Alert severity={errorNotice ? 'error' : 'success'} onClose={() => setNotice('')}>{notice}</Alert></Snackbar>
  </AdminLayout>
}
