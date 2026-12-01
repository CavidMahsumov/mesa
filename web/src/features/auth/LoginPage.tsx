import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded'
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined'
import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { login } from './authApi'
import { useAuthStore } from './authStore'
import type { LoginRequest } from './authTypes'
import './LoginPage.css'

export default function LoginPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((state) => state.setSession)
  const [errorMessage, setErrorMessage] = useState('')
  const loginMutation = useMutation({
    mutationFn: login,
    onSuccess: (session) => {
      setSession(session)
      setErrorMessage('')
      // Mətbəx işçisi birbaşa mətbəx ekranına düşür.
      const kitchenOnly = session.roles.includes('Kitchen') && !session.roles.includes('Admin')
      navigate(kitchenOnly ? '/kitchen' : '/dashboard', { replace: true })
    },
    onError: () => setErrorMessage('Daxil olmaq alınmadı. Restoran kodunu, email ünvanını və şifrəni yoxla.'),
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage('')
    const formData = new FormData(event.currentTarget)
    const request: LoginRequest = {
      restaurantCode: String(formData.get('restaurantCode')).trim(),
      email: String(formData.get('email')).trim(),
      password: String(formData.get('password')),
    }
    loginMutation.mutate(request)
  }

  return (
    <main className="login-page">
      <section className="login-visual" aria-label="MESA restoran idarəetmə sistemi">
        <img
          className="login-visual-image"
          src="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1800&q=88"
          alt="Axşam növbəsinə hazır restoran zalı"
        />
        <div className="login-visual-overlay" />

        <Link className="login-brand" to="/" aria-label="MESA ana səhifə">
          <span className="login-brand-mark"><i /><i /><i /><i /></span>
          <span className="login-brand-name">mesa<span>.</span></span>
          <span className="login-brand-caption">RESTORAN İDARƏSİ</span>
        </Link>

        <Link className="login-back-link" to="/">
          <ArrowBackRoundedIcon /> Ana səhifə
        </Link>

        <div className="login-visual-copy">
          <div className="login-eyebrow"><span /> KOMANDA ÜÇÜN DAXİLİ GİRİŞ</div>
          <h1>Xidmətin<br />arxasında<br /><em>aydınlıq.</em></h1>
          <p>Restoranın ritmini, komandanın işini və hər sifarişin yolunu bir mərkəzdən idarə et.</p>
          <div className="login-visual-bottom">
            <div className="login-visual-dash"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
            <span>HƏR NÖVBƏDƏ · HƏR MASADA · BİRLİKDƏ</span>
          </div>
        </div>

        <div className="login-live-card">
          <span className="login-live-icon"><span /></span>
          <span><b>Axşam növbəsi aktivdir</b><small>Komandanız sistemdədir</small></span>
          <span className="login-live-count">06</span>
        </div>
        <div className="login-image-index">MESA <span>—</span> 01</div>
      </section>

      <section className="login-form-side">
        <div className="login-mobile-brand">
          <Link className="login-brand login-brand-dark" to="/" aria-label="MESA ana səhifə">
            <span className="login-brand-mark"><i /><i /><i /><i /></span>
            <span className="login-brand-name">mesa<span>.</span></span>
            <span className="login-brand-caption">RESTORAN İDARƏSİ</span>
          </Link>
          <Link className="mobile-back-link" to="/"><ArrowBackRoundedIcon /> Ana səhifə</Link>
        </div>

        <div className="login-form-wrap">
          <div className="login-form-kicker"><span className="login-lock"><LockOutlinedIcon /></span> TƏHLÜKƏSİZ GİRİŞ</div>
          <h2>Yenidən<br /><em>xoş gəldin.</em></h2>
          <p className="login-form-intro">İş yerinə davam etmək üçün hesab məlumatlarını daxil et.</p>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-field">
              <span>RESTORAN KODU</span>
              <span className="login-input-wrap">
                <ApartmentRoundedIcon />
                <input name="restaurantCode" type="text" placeholder="Məsələn, MESA-BAKU" autoComplete="organization" required />
              </span>
            </label>

            <label className="login-field">
              <span>EMAIL</span>
              <span className="login-input-wrap">
                <PersonOutlineRoundedIcon />
                <input name="email" type="email" placeholder="Email ünvanını daxil et" autoComplete="email" required />
              </span>
            </label>

            <label className="login-field">
              <span>ŞİFRƏ</span>
              <span className="login-input-wrap">
                <LockOutlinedIcon />
                <input name="password" type="password" placeholder="Şifrənizi daxil edin" autoComplete="current-password" required />
              </span>
            </label>

            <button className="login-submit" type="submit" disabled={loginMutation.isPending}>
              <span>{loginMutation.isPending ? 'Yoxlanılır…' : 'Daxil ol'}</span><ArrowForwardRoundedIcon />
            </button>
            {errorMessage && <p className="login-form-message login-form-error" role="alert">{errorMessage}</p>}
          </form>

          <p className="login-register-row">Restoranın hələ mesa-da deyil? <Link to="/register">Qeydiyyatdan keçir</Link></p>

          <div className="login-help-row">
            <span><ShieldOutlinedIcon /> İşçi hesabını restoranın admini yaradır</span>
            <a href="mailto:admin@mesa.local">Kömək al</a>
          </div>
        </div>

        <footer className="login-footer">
          <span>© 2026 MESA · RESTORAN İDARƏSİ</span>
          <span>HOSPITALITY, IN SYNC.</span>
        </footer>
      </section>
    </main>
  )
}
