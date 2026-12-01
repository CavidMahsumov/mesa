import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import { useAuthStore } from '../auth/authStore'
import { closeRestaurant, getRestaurant, renameRestaurant, type RestaurantProfile } from './restaurantApi'
import './RestaurantPage.css'

export default function RestaurantPage() {
  const session = useAuthStore((state) => state.session)
  const token = session?.accessToken ?? ''
  const isAdmin = session?.roles.includes('Admin') ?? false
  const query = useQuery({ queryKey: ['restaurant', token], queryFn: () => getRestaurant(token), enabled: isAdmin, retry: false })

  return (
    <AdminLayout crumb="Restoran" crumbDetail="Ad və giriş kodu">
      <div className="admin-content">
        <p className="admin-eyebrow">RESTORANIN HESABI</p>
        <h1>Restoran.</h1>
        {!isAdmin ? <p className="admin-intro">Bu bölmə admin üçündür.</p>
          : query.isPending ? <p className="admin-intro">Yüklənir…</p>
          : query.isError ? <p className="admin-intro">{query.error.message}</p>
          : <RestaurantSettings key={query.data.name} profile={query.data} token={token} />}
      </div>
    </AdminLayout>
  )
}

function RestaurantSettings({ profile, token }: { profile: RestaurantProfile; token: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const clearSession = useAuthStore((state) => state.clearSession)
  const [name, setName] = useState(profile.name)
  const [copied, setCopied] = useState(false)
  const [closing, setClosing] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmCode, setConfirmCode] = useState('')

  const renameMutation = useMutation({
    mutationFn: () => renameRestaurant(token, name.trim()),
    onSuccess: (updated) => {
      queryClient.setQueryData(['restaurant', token], updated)
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
  })
  const closeMutation = useMutation({
    mutationFn: () => closeRestaurant(token, password),
    onSuccess: () => {
      clearSession()
      queryClient.clear()
      navigate('/login', { replace: true })
    },
  })

  const copy = () => {
    navigator.clipboard.writeText(profile.code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => undefined)
  }
  const submitName = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!renameMutation.isPending) renameMutation.mutate() }
  const submitClose = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!closeMutation.isPending) closeMutation.mutate() }

  return (
    <div className="rst-grid">
      <section className="rst-card">
        <h2>Giriş kodu</h2>
        <p>Admin, ofisiant və mətbəx işçiləri bu kod, öz emaili və şifrəsi ilə daxil olur.</p>
        <div className="rst-code"><b>{profile.code}</b><button type="button" onClick={copy}>{copied ? '✓ Kopyalandı' : 'Kopyala'}</button></div>
      </section>

      <form className="rst-card" onSubmit={submitName}>
        <h2>Restoranın adı</h2>
        <p>Müştərilər bu adı tətbiqdə, rezervdə və bal siyahısında görür.</p>
        <label className="reg-field"><input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} aria-label="Restoranın adı" /></label>
        {renameMutation.isError && <p className="reg-error">{renameMutation.error.message}</p>}
        <button type="submit" className="rst-button" disabled={renameMutation.isPending || name.trim().length < 2 || name.trim() === profile.name}>{renameMutation.isPending ? 'Saxlanır…' : 'Adı saxla'}</button>
      </form>

      <section className="rst-card rst-danger">
        <h2>Restoranı bağla</h2>
        <p>Heç kim daxil ola bilməyəcək, müştərilər restoranı görməyəcək və QR kodlar işləməyəcək. Hesabatlar bazada qalır. Geri açmağı yalnız sistemin sahibi edə bilər.</p>
        {!closing ? <button type="button" className="rst-button rst-button-danger" onClick={() => setClosing(true)}>Bağlamaq istəyirəm</button> : (
          <form onSubmit={submitClose}>
            <label className="reg-field"><span>Təsdiq üçün kodu yaz: {profile.code}</span><input value={confirmCode} onChange={(event) => setConfirmCode(event.target.value.toUpperCase())} autoComplete="off" /></label>
            <label className="reg-field"><span>Şifrən</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
            {closeMutation.isError && <p className="reg-error">{closeMutation.error.message}</p>}
            <div className="rst-actions">
              <button type="button" className="rst-button rst-button-ghost" onClick={() => setClosing(false)} disabled={closeMutation.isPending}>Geri</button>
              <button type="submit" className="rst-button rst-button-danger" disabled={closeMutation.isPending || confirmCode !== profile.code || password === ''}>{closeMutation.isPending ? 'Bağlanır…' : 'Restoranı bağla'}</button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
