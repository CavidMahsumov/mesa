import { lazy, Suspense } from 'react'

const StockPage = lazy(() => import('./StockPage.tsx'))

export default function StockRoute() {
  return <Suspense fallback={<main className="admin-loading">Anbar hazırlanır…</main>}><StockPage /></Suspense>
}
