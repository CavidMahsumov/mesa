import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { getTables } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import { TableQr } from './TableQr'
import './QrCodesPage.css'

// Masalara yapışdırmaq üçün QR kartları. ?table=<id> — yalnız bir masa, yoxsa bütün aktiv masalar.
export default function QrCodesPage() {
  const token = useAuthStore((state) => state.session?.accessToken ?? '')
  const isAdmin = useAuthStore((state) => state.session?.roles.includes('Admin') ?? false)
  const [params] = useSearchParams()
  const onlyTableId = params.get('table')
  const tablesQuery = useQuery({ queryKey: ['tables', token], queryFn: () => getTables(token), enabled: Boolean(token) && isAdmin, retry: false })

  if (!isAdmin) return <main className="qr-page"><p className="qr-state">QR kodları yalnız admin çap edə bilər.</p></main>

  const tables = (tablesQuery.data ?? [])
    .filter((table) => table.qrToken && (!onlyTableId || table.id === onlyTableId))
    .sort((a, b) => a.number - b.number)

  return (
    <main className={`qr-page ${onlyTableId ? 'qr-page-single' : ''}`}>
      <header className="qr-toolbar">
        <div>
          <b>Masa QR kodları</b>
          <small>{onlyTableId ? 'Bir masa' : `${tables.length} masa`} · A4 kağıza çap et, kəs və masalara yapışdır.</small>
        </div>
        <button type="button" onClick={() => window.print()} disabled={tables.length === 0}>Çap et</button>
      </header>

      {tablesQuery.isPending ? (
        <p className="qr-state">QR kodlar hazırlanır…</p>
      ) : tablesQuery.isError ? (
        <p className="qr-state">Masalar yüklənmədi. Səhifəni yenilə.</p>
      ) : tables.length === 0 ? (
        <p className="qr-state">Çap ediləcək masa tapılmadı.</p>
      ) : (
        <section className="qr-sheet">
          {tables.map((table) => (
            <article key={table.id} className="qr-card">
              <div className="qr-card-top">
                <span className="qr-brand">mesa<i>.</i></span>
                <span className="qr-table"><small>MASA</small><b>{String(table.number).padStart(2, '0')}</b></span>
              </div>
              <TableQr qrToken={table.qrToken!} size={onlyTableId ? 300 : 200} label={`Masa ${table.number} QR kodu`} />
              <p className="qr-card-title">Telefonunla oxut, sifariş ver</p>
              <p className="qr-card-hint">mesa tətbiqində «QR oxut» düyməsinə toxun</p>
            </article>
          ))}
        </section>
      )}
    </main>
  )
}
