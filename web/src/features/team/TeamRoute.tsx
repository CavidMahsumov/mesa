import { lazy, Suspense } from 'react'

const TeamPage = lazy(() => import('./TeamPage.tsx'))

export default function TeamRoute() {
  return <Suspense fallback={<main className="admin-loading">Komanda hazırlanır…</main>}><TeamPage /></Suspense>
}
