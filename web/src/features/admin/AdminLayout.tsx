import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { getCurrentUser, logout as endSession } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import '../auth/DashboardPage.css'
import './AdminLayout.css'

export type AdminNavKey = 'dashboard' | 'orders' | 'reservations' | 'kitchen' | 'reports' | 'menu' | 'stock' | 'team' | 'restaurant'

// Hər bölmənin yanında qısa izah var — yeni işçi nəyin harada olduğunu soruşmadan tapsın.
const NAV_GROUPS: { caption: string; items: { key: AdminNavKey; to: string; icon: string; label: string; hint: string }[] }[] = [
  {
    caption: 'GÜNDƏLİK İŞ',
    items: [
      { key: 'dashboard', to: '/dashboard', icon: '◫', label: 'Zal və masalar', hint: 'Masaların planı' },
      { key: 'orders', to: '/orders', icon: '₼', label: 'Sifarişlər', hint: 'Hesabı bağla, endirim et' },
      { key: 'reservations', to: '/reservations', icon: '◴', label: 'Rezervlər', hint: 'Masa rezervasiyaları' },
      { key: 'kitchen', to: '/kitchen', icon: '◷', label: 'Mətbəx ekranı', hint: 'Mətbəx və bar üçün canlı ekran' },
      { key: 'reports', to: '/reports', icon: '↗', label: 'Hesabat', hint: 'Dövriyyə, endirim, servis' },
    ],
  },
  {
    caption: 'İDARƏETMƏ',
    items: [
      { key: 'menu', to: '/menu', icon: '≋', label: 'Menyu', hint: 'Yeməklər və qiymətlər' },
      { key: 'stock', to: '/stock', icon: '▤', label: 'Anbar', hint: 'İnqrediyentlər və stok' },
      { key: 'team', to: '/team', icon: '☺', label: 'Komanda', hint: 'İşçilər və vəzifələr' },
      { key: 'restaurant', to: '/restaurant', icon: '⌂', label: 'Restoran', hint: 'Ad, giriş kodu, bağlamaq' },
    ],
  },
]

type AdminLayoutProps = {
  crumb: string
  crumbDetail?: string
  topbarRight?: ReactNode
  // Bölmənin yanında rəqəm: məsələn bağlanmağa hazır hesablar və ya bitmiş məhsullar.
  badges?: Partial<Record<AdminNavKey, number>>
  children: ReactNode
}

export default function AdminLayout({ crumb, crumbDetail, topbarRight, badges, children }: AdminLayoutProps) {
  const navigate = useNavigate()
  const session = useAuthStore((state) => state.session)
  const token = session?.accessToken ?? ''
  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token), enabled: Boolean(token), retry: false })
  const user = userQuery.data
  const isAdmin = (user?.roles ?? session?.roles ?? []).includes('Admin')
  const fullName = user?.fullName ?? session?.fullName ?? 'Komanda'

  const logout = () => {
    void endSession()
    navigate('/login', { replace: true })
  }

  return (
    <main className="admin-shell adm-shell">
      <aside className="admin-sidebar adm-sidebar">
        <Link className="admin-brand" style={{ textDecoration: 'none' }} to="/dashboard">mesa<span>.</span><small>RESTORAN İDARƏSİ</small></Link>
        <div className="admin-restaurant"><span className="admin-restaurant-mark">M</span><span><small>RESTORAN</small><b>{user?.restaurantName ?? user?.tenantId.slice(0, 8) ?? '—'}</b></span></div>

        <nav className="adm-nav" aria-label="Admin bölmələri">
          {NAV_GROUPS.map((group) => (
            <div className="adm-nav-group" key={group.caption}>
              <p className="admin-nav-caption">{group.caption}</p>
              {group.items.map((item) => (
                <NavLink key={item.key} to={item.to} className={({ isActive }) => `adm-nav-item ${isActive ? 'active' : ''}`}>
                  <span className="adm-nav-icon" aria-hidden="true">{item.icon}</span>
                  <span className="adm-nav-text"><b>{item.label}</b><small>{item.hint}</small></span>
                  {badges?.[item.key] ? <i className="adm-nav-badge">{badges[item.key]}</i> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="admin-sidebar-bottom">
          <span className="admin-avatar">{fullName.slice(0, 1)}</span>
          <span><b>{fullName}</b><small>{isAdmin ? 'İdarəçi' : 'Komanda üzvü'}</small></span>
          <button type="button" onClick={logout} aria-label="Sistemdən çıx" title="Çıxış">↗</button>
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <span>{crumb}{crumbDetail && <> <i>/</i> {crumbDetail}</>}</span>
          {topbarRight}
        </header>
        {children}
      </section>
    </main>
  )
}
