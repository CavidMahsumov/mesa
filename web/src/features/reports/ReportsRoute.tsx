import { lazy, Suspense } from 'react'

const ReportsPage = lazy(() => import('./ReportsPage.tsx'))

export default function ReportsRoute() {
  return <Suspense fallback={<main className="admin-loading">Hesabat hazırlanır…</main>}><ReportsPage /></Suspense>
}
