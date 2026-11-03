import { lazy, Suspense } from 'react'

const OrdersPage = lazy(() => import('./OrdersPage.tsx'))

export default function OrdersRoute() {
  return <Suspense fallback={<main className="admin-loading">Sifarişlər hazırlanır…</main>}><OrdersPage /></Suspense>
}
