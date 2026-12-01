import { lazy, Suspense } from 'react'

const ReservationsPage = lazy(() => import('./ReservationsPage.tsx'))

export default function ReservationsRoute() {
  return <Suspense fallback={<main className="admin-loading">Rezervlər hazırlanır…</main>}><ReservationsPage /></Suspense>
}
