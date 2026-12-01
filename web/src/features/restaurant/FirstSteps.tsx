import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getMenuItems } from '../auth/authApi'
import { getStaff } from '../team/teamApi'
import './RestaurantPage.css'

// Yeni restoran üçün yol göstərici; hər şey hazır olanda özü itir.
export default function FirstSteps({ token, hasTables }: { token: string; hasTables: boolean }) {
  const itemsQuery = useQuery({ queryKey: ['menu', token, 'items'], queryFn: () => getMenuItems(token), retry: false })
  const staffQuery = useQuery({ queryKey: ['team', 'staff', token], queryFn: () => getStaff(token), retry: false })
  if (!itemsQuery.data || !staffQuery.data) return null

  const active = staffQuery.data.filter((member) => member.isActive)
  const steps = [
    { done: hasTables, title: 'Masaları əlavə et', text: 'Aşağıdakı zal planında «Yeni masa əlavə et»', to: null },
    { done: itemsQuery.data.length > 0, title: 'Menyunu doldur', text: 'Kateqoriya yarat, sonra yeməkləri yaz', to: '/menu' },
    { done: active.some((member) => member.role === 'Waiter'), title: 'Ofisiant əlavə et', text: 'QR sifarişi ofisianta düşür — onsuz qəbul olunmur', to: '/team' },
    { done: active.some((member) => member.role === 'Kitchen'), title: 'Mətbəx işçisi əlavə et', text: 'Sifarişlər onun ekranında görünəcək', to: '/team' },
  ]
  const left = steps.filter((step) => !step.done).length
  if (left === 0) return null

  return (
    <section className="fst" aria-label="İlk addımlar">
      <header><b>İlk addımlar</b><span>{steps.length - left} / {steps.length} hazırdır</span></header>
      <ol>
        {steps.map((step, index) => (
          <li key={step.title} className={step.done ? 'done' : ''}>
            <i>{step.done ? '✓' : index + 1}</i>
            <span><b>{step.title}</b><small>{step.text}</small></span>
            {!step.done && step.to && <Link to={step.to}>Keç →</Link>}
          </li>
        ))}
      </ol>
    </section>
  )
}
