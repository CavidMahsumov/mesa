import { lazy, Suspense } from 'react'

const KitchenPage = lazy(() => import('./KitchenPage.tsx'))

export default function KitchenRoute() {
  return <Suspense fallback={<main className="admin-loading">Mətbəx ekranı hazırlanır…</main>}><KitchenPage /></Suspense>
}
