import { lazy, Suspense } from 'react'

const MenuManagementPage = lazy(() => import('./MenuManagementPage.tsx'))

export default function MenuManagementRoute() {
  return <Suspense fallback={<main className="admin-loading">Menyu hazırlanır…</main>}><MenuManagementPage /></Suspense>
}
