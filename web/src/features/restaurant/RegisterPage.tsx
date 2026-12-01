import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../auth/authStore'
import { PASSWORD_RULES } from '../team/teamApi'
import { cleanCode, codeFromName, registerRestaurant, type RegisterResult } from './restaurantApi'
import './RestaurantPage.css'

// Yeni restoran özü qeydiyyatdan keçir və dərhal admin panelinə düşür.
export default function RegisterPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((state) => state.setSession)
  const [restaurantName, setRestaurantName] = useState('')
  // null — istifadəçi kodu əl ilə dəyişməyib, addan yaranır.
  const [ownCode, setOwnCode] = useState<string | null>(null)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [created, setCreated] = useState<RegisterResult | null>(null)

  const code = ownCode ?? codeFromName(restaurantName)
  const codeValid = code.length >= 3
  const passwordValid = PASSWORD_RULES.every((rule) => rule.test(password))
  const valid = restaurantName.trim().length >= 2 && codeValid && fullName.trim().length >= 2 && email.trim() !== '' && passwordValid

  const mutation = useMutation({ mutationFn: registerRestaurant, onSuccess: setCreated })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!valid || mutation.isPending) return
    mutation.mutate({ restaurantName: restaurantName.trim(), restaurantCode: code, fullName: fullName.trim(), email: email.trim(), password })
  }

  const enter = () => {
    if (!created) return
    setSession(created.session)
    navigate('/dashboard', { replace: true })
  }

  return (
    <main className="reg-page">
      <header className="reg-top">
        <Link className="reg-brand" to="/">mesa<span>.</span></Link>
        <Link to="/login">Daxil ol</Link>
      </header>

      {created ? (
        <section className="reg-card reg-done">
          <span className="reg-mark">✓</span>
          <h1>Restoranın hazırdır.</h1>
          <p>Sən və işçilərin hər dəfə bu kodla daxil olacaqsınız. Onu yadda saxla:</p>
          <b className="reg-code">{created.restaurantCode}</b>
          <p>Növbəti addım: masaları, menyunu və komandanı əlavə et.</p>
          <button type="button" className="reg-submit" onClick={enter}>Panelə keç →</button>
        </section>
      ) : (
        <form className="reg-card" onSubmit={submit}>
          <h1>Restoranını qeydiyyatdan keçir.</h1>
          <p>Masalar, menyu, mətbəx ekranı, anbar, rezerv, bal sistemi və hesabat — hamısı dərhal açıq olur.</p>

          <label className="reg-field"><span>Restoranın adı</span>
            <input autoFocus value={restaurantName} maxLength={60} onChange={(event) => setRestaurantName(event.target.value)} placeholder="Məsələn: Şirin Çay Evi" autoComplete="organization" required />
          </label>
          <label className="reg-field"><span>Restoran kodu</span>
            <input className="reg-code-input" value={code} onChange={(event) => setOwnCode(cleanCode(event.target.value))} placeholder="SIRINCAYEVI" autoComplete="off" required />
            <small className={code && !codeValid ? 'bad' : ''}>{code && !codeValid ? 'Kod ən azı 3 simvol olmalıdır.' : 'İşçilər girişdə yazır. Qısa və yadda qalan olsun.'}</small>
          </label>
          <label className="reg-field"><span>Adın və soyadın</span>
            <input value={fullName} maxLength={100} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required />
          </label>
          <label className="reg-field"><span>Email</span>
            <input type="email" value={email} maxLength={200} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </label>
          <label className="reg-field"><span>Şifrə</span>
            <span className="reg-password">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required />
              <button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Gizlət' : 'Göstər'}</button>
            </span>
            <span className="reg-rules">{PASSWORD_RULES.map((rule) => <i key={rule.label} className={rule.test(password) ? 'ok' : ''}>{rule.test(password) ? '✓' : '○'} {rule.label}</i>)}</span>
          </label>

          {mutation.isError && <p className="reg-error" role="alert">{mutation.error.message}</p>}
          <button type="submit" className="reg-submit" disabled={!valid || mutation.isPending}>{mutation.isPending ? 'Yaradılır…' : 'Restoranı yarat'}</button>
        </form>
      )}
    </main>
  )
}
