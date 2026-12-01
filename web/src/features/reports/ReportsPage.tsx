import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AdminLayout from '../admin/AdminLayout'
import { getCurrentUser } from '../auth/authApi'
import { useAuthStore } from '../auth/authStore'
import { errorStatus } from '../kitchen/kitchenApi'
import {
  addDays, currentBusinessDate, daysBetween, getRevenueReport, longDate, presetRange, PRESETS, rangeLabel, shortDate, weekdayOf,
  type PresetKey, type RevenueReport, type RevenueSummary,
} from './reportsApi'
import './ReportsPage.css'

// "12 450.00 ₼" — minlik ayırıcı boşluqdur, kassada da belə oxunur.
const money = (value: number) =>
  `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,/g, ' ')} ₼`
const whole = (value: number) => value.toLocaleString('en-US').replace(/,/g, ' ')
const compact = (value: number) =>
  value >= 1000 ? `${Number((value / 1000).toFixed(value >= 10000 ? 0 : 1))}K` : String(Math.round(value))
const percentOf = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0)

type Column = { key: string; label: string; title: string; revenue: number; orderCount: number }

export default function ReportsPage() {
  const navigate = useNavigate()
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const token = session?.accessToken ?? ''

  const [preset, setPreset] = useState<PresetKey | 'custom'>('month')
  const [range, setRange] = useState(() => presetRange('month'))
  const [customFrom, setCustomFrom] = useState(range.from)
  const [customTo, setCustomTo] = useState(range.to)
  const [showTable, setShowTable] = useState(false)

  const userQuery = useQuery({ queryKey: ['auth', 'me', token], queryFn: () => getCurrentUser(token), enabled: Boolean(token), retry: false })
  const isAdmin = userQuery.data?.roles.includes('Admin') ?? false
  const reportQuery = useQuery({
    queryKey: ['revenue-report', token, range.from, range.to],
    queryFn: () => getRevenueReport(token, range.from, range.to),
    enabled: isAdmin,
    retry: false,
    // Yeni dövr yüklənərkən köhnə qrafik solğun qalır — səhifə tullanmır.
    placeholderData: keepPreviousData,
  })

  useEffect(() => {
    if (userQuery.isError || errorStatus(reportQuery.error) === 401) {
      clearSession()
      navigate('/login', { replace: true })
    }
  }, [clearSession, navigate, userQuery.isError, reportQuery.error])

  const choosePreset = (key: PresetKey) => {
    const next = presetRange(key)
    setPreset(key)
    setRange(next)
    setCustomFrom(next.from)
    setCustomTo(next.to)
  }

  const today = currentBusinessDate()
  const customDays = customFrom && customTo ? daysBetween(customFrom, customTo) : 0
  const customError = !customFrom || !customTo ? 'Hər iki tarixi seç.'
    : customFrom > customTo ? 'Başlanğıc tarixi sondan sonra ola bilməz.'
      : customDays > 365 ? 'Ən çox 365 günlük dövr seçmək olar.' : ''

  const applyCustom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (customError) return
    setPreset('custom')
    setRange({ from: customFrom, to: customTo })
  }

  const report = reportQuery.data
  if (userQuery.isPending) return <main className="admin-loading">Hesabat hazırlanır…</main>

  return (
    <AdminLayout crumb="Hesabat" crumbDetail="Dövriyyə">
      {!isAdmin ? (
        <div className="admin-content"><div className="rpt-empty"><b>Bu bölmə admin üçündür</b><small>Dövriyyəyə baxmaq üçün admin hesabı ilə daxil ol.</small></div></div>
      ) : (
        <div className="admin-content rpt-content">
          <p className="admin-eyebrow">DÖVRİYYƏ HESABATI</p>
          <h1>Hesabat.</h1>
          <p className="admin-intro">Bağlanmış hesablar üzrə satış. Gün səhər 06:00-da başlayır — gecə bağlanan hesablar əvvəlki günə yazılır.</p>

          {/* Filtrlər bir sırada, bütün səhifənin üstündə — aşağıdakı hər rəqəm bu dövrə aiddir. */}
          <section className="rpt-filters" aria-label="Dövr seçimi">
            <div className="rpt-presets" role="radiogroup" aria-label="Hazır dövrlər">
              {PRESETS.map((item) => (
                <button key={item.key} type="button" role="radio" aria-checked={preset === item.key} className={preset === item.key ? 'active' : ''} onClick={() => choosePreset(item.key)}>
                  {item.label}
                </button>
              ))}
            </div>
            <form className="rpt-custom" onSubmit={applyCustom}>
              <label><span>Başlanğıc</span><input type="date" value={customFrom} max={today} onChange={(event) => setCustomFrom(event.target.value)} /></label>
              <span className="rpt-custom-dash" aria-hidden="true">–</span>
              <label><span>Son</span><input type="date" value={customTo} max={today} onChange={(event) => setCustomTo(event.target.value)} /></label>
              <button type="submit" className={preset === 'custom' ? 'active' : ''} disabled={Boolean(customError)} title={customError || undefined}>Göstər</button>
            </form>
          </section>

          {reportQuery.isPending ? (
            <div className="rpt-empty"><span className="rpt-spinner" /><b>Hesabat hazırlanır…</b></div>
          ) : reportQuery.isError || !report ? (
            <div className="rpt-empty">
              <b>Hesabat yüklənmədi</b>
              <small>{reportQuery.error instanceof Error ? reportQuery.error.message : 'Yenidən cəhd et.'}</small>
              <button type="button" className="rpt-primary" onClick={() => void reportQuery.refetch()}>Yenidən yoxla</button>
            </div>
          ) : (
            <div className={`rpt-body ${reportQuery.isFetching ? 'is-refreshing' : ''}`}>
              <ReportBody report={report} showTable={showTable} onToggleTable={() => setShowTable((value) => !value)} />
            </div>
          )}
        </div>
      )}
    </AdminLayout>
  )
}

function ReportBody({ report, showTable, onToggleTable }: { report: RevenueReport; showTable: boolean; onToggleTable: () => void }) {
  const { summary, previousPeriod } = report
  const days = daysBetween(report.from, report.to)
  const previousLabel = rangeLabel(addDays(report.from, -days), addDays(report.from, -1))
  const foodRevenue = summary.revenue - summary.serviceChargeTotal
  // Ödəniş üsulu qeyd olunmazdan əvvəl bağlanmış hesablar nə nağda, nə karta düşür.
  const prepaidTotal = summary.prepaidTotal ?? 0
  const unrecordedPayment = Math.max(0, Math.round((summary.revenue - summary.cashTotal - summary.cardTotal - prepaidTotal) * 100) / 100)

  // 3 aydan uzun dövrdə günlük sütunlar çox nazik olur — həftələrə yığırıq.
  const dailyColumns = useMemo<Column[]>(() => {
    if (report.byDay.length <= 92) {
      return report.byDay.map((day) => ({
        key: day.date,
        label: shortDate(day.date),
        title: `${weekdayOf(day.date)} ${longDate(day.date)}`,
        revenue: day.revenue,
        orderCount: day.orderCount,
      }))
    }
    const weeks: Column[] = []
    for (let index = 0; index < report.byDay.length; index += 7) {
      const slice = report.byDay.slice(index, index + 7)
      const first = slice[0].date
      const last = slice[slice.length - 1].date
      weeks.push({
        key: first,
        label: shortDate(first),
        title: `${shortDate(first)} – ${shortDate(last)}`,
        revenue: slice.reduce((sum, day) => sum + day.revenue, 0),
        orderCount: slice.reduce((sum, day) => sum + day.orderCount, 0),
      })
    }
    return weeks
  }, [report.byDay])

  const hourColumns = useMemo<Column[]>(() => report.byHour.map((slot) => ({
    key: String(slot.hour),
    label: String(slot.hour).padStart(2, '0'),
    title: `${String(slot.hour).padStart(2, '0')}:00 – ${String((slot.hour + 1) % 24).padStart(2, '0')}:00`,
    revenue: slot.revenue,
    orderCount: slot.orderCount,
  })), [report.byHour])

  const busiestHour = report.byHour.reduce((best, slot) => (slot.revenue > best.revenue ? slot : best), report.byHour[0])

  const downloadCsv = () => {
    const rows = [['Tarix', 'Dövriyyə (AZN)', 'Hesab sayı'], ...report.byDay.map((day) => [day.date, day.revenue.toFixed(2), String(day.orderCount)])]
    // Excel Azərbaycan hərflərini düzgün açsın deyə əvvəlinə BOM qoyuruq.
    const csv = '﻿' + rows.map((row) => row.join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `dovriyye-${report.from}-${report.to}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  if (summary.orderCount === 0) {
    return (
      <>
        <div className="rpt-period"><b>{rangeLabel(report.from, report.to)}</b><span>{days} gün</span></div>
        <div className="rpt-empty">
          <span className="rpt-empty-icon">₼</span>
          <b>Bu dövrdə bağlanmış hesab yoxdur</b>
          <small>Hesablar "Sifarişlər" bölməsində bağlandıqca dövriyyə burada görünəcək. Başqa dövr seçə bilərsən.</small>
          {previousPeriod.orderCount > 0 && <small>Əvvəlki dövrdə ({previousLabel}): {money(previousPeriod.revenue)} · {previousPeriod.orderCount} hesab</small>}
        </div>
      </>
    )
  }

  return (
    <>
      <div className="rpt-period">
        <b>{rangeLabel(report.from, report.to)}</b>
        <span>{days} gün · müqayisə: {previousLabel}</span>
      </div>

      <section className="rpt-top">
        {/* Səhifənin tək əsas rəqəmi — dövriyyə. */}
        <article className="rpt-hero">
          <span className="rpt-label">Dövriyyə</span>
          <b className="rpt-hero-value">{money(summary.revenue)}</b>
          <Delta current={summary.revenue} previous={previousPeriod.revenue} label="əvvəlki dövrə görə" />
          <p className="rpt-hero-note">Müştərilərin real ödədiyi məbləğ — endirim çıxılıb, servis haqqı daxildir.</p>
        </article>

        <article className="rpt-breakdown" aria-label="Dövriyyənin bölgüsü">
          <span className="rpt-label">Bu məbləğ necə yarandı</span>
          <dl className="rpt-lines">
            <div><dt>Yeməklər <small>menyu qiyməti ilə</small></dt><dd>{money(summary.subtotal)}</dd></div>
            <div className="minus">
              <dt>Endirimlər <small>{summary.discountedOrderCount} hesabda</small></dt>
              <dd>{summary.discountTotal > 0 ? `−${money(summary.discountTotal)}` : money(0)}</dd>
            </div>
            <div className="plus">
              <dt>Servis haqqı <small>{summary.serviceChargeOrderCount} hesabda</small></dt>
              <dd>+{money(summary.serviceChargeTotal)}</dd>
            </div>
            <div className="total"><dt>Dövriyyə</dt><dd>{money(summary.revenue)}</dd></div>
          </dl>

          <div className="rpt-split">
            <div className="rpt-split-bar" role="img" aria-label={`Yemək satışı ${money(foodRevenue)}, servis haqqı ${money(summary.serviceChargeTotal)}`}>
              <i className="food" style={{ flexGrow: Math.max(foodRevenue, 0) }} />
              {summary.serviceChargeTotal > 0 && <i className="service" style={{ flexGrow: summary.serviceChargeTotal }} />}
            </div>
            <ul className="rpt-legend">
              <li><span className="swatch food" aria-hidden="true" />Yemək satışından <b>{money(foodRevenue)}</b><em>{percentOf(foodRevenue, summary.revenue).toFixed(1)}%</em></li>
              <li><span className="swatch service" aria-hidden="true" />Servis haqqından <b>{money(summary.serviceChargeTotal)}</b><em>{percentOf(summary.serviceChargeTotal, summary.revenue).toFixed(1)}%</em></li>
            </ul>
          </div>

          <div className="rpt-split rpt-payments">
            <h3>Necə ödənildi</h3>
            <div className="rpt-split-bar" role="img" aria-label={`Nağd ${money(summary.cashTotal)}, kart ${money(summary.cardTotal)}, rezervdə ${money(prepaidTotal)}, qeyd olunmayıb ${money(unrecordedPayment)}`}>
              {summary.cashTotal > 0 && <i className="food" style={{ flexGrow: summary.cashTotal }} />}
              {summary.cardTotal > 0 && <i className="service" style={{ flexGrow: summary.cardTotal }} />}
              {prepaidTotal > 0 && <i className="prepaid" style={{ flexGrow: prepaidTotal }} />}
              {unrecordedPayment > 0 && <i className="unrecorded" style={{ flexGrow: unrecordedPayment }} />}
            </div>
            <ul className="rpt-legend">
              <li><span className="swatch food" aria-hidden="true" />Nağd <b>{money(summary.cashTotal)}</b><em>{percentOf(summary.cashTotal, summary.revenue).toFixed(1)}%</em></li>
              <li><span className="swatch service" aria-hidden="true" />Kart <b>{money(summary.cardTotal)}</b><em>{percentOf(summary.cardTotal, summary.revenue).toFixed(1)}%</em></li>
              {prepaidTotal > 0 && <li><span className="swatch prepaid" aria-hidden="true" />Rezervdə qabaqcadan <b>{money(prepaidTotal)}</b><em>{percentOf(prepaidTotal, summary.revenue).toFixed(1)}%</em></li>}
              {unrecordedPayment > 0 && <li><span className="swatch unrecorded" aria-hidden="true" />Qeyd olunmayıb <b>{money(unrecordedPayment)}</b><em>{percentOf(unrecordedPayment, summary.revenue).toFixed(1)}%</em></li>}
            </ul>
          </div>
        </article>
      </section>

      <section className="rpt-tiles" aria-label="Əsas göstəricilər">
        <StatTile label="Bağlanmış hesab" value={whole(summary.orderCount)} current={summary.orderCount} previous={previousPeriod.orderCount} />
        <StatTile label="Orta çek" value={money(summary.averageCheck)} current={summary.averageCheck} previous={previousPeriod.averageCheck} />
        <StatTile label="Satılan porsiya" value={whole(summary.itemsSold)} current={summary.itemsSold} previous={previousPeriod.itemsSold} />
        <StatTile label="Ləğv olunan sifariş" value={whole(summary.cancelledOrderCount)} current={summary.cancelledOrderCount} previous={previousPeriod.cancelledOrderCount} upIsBad />
      </section>

      <section className="rpt-card">
        <header className="rpt-card-head">
          <div>
            <h2>{report.byDay.length > 92 ? 'Həftələr üzrə dövriyyə' : 'Günlər üzrə dövriyyə'}</h2>
            <p>Sütunun üstünə gəl — həmin günün məbləği və hesab sayı görünəcək.</p>
          </div>
          <div className="rpt-card-actions">
            <button type="button" className="rpt-ghost" onClick={onToggleTable} aria-pressed={showTable}>{showTable ? 'Qrafiki göstər' : 'Cədvəl kimi göstər'}</button>
            <button type="button" className="rpt-ghost" onClick={downloadCsv}>CSV yüklə</button>
          </div>
        </header>
        {showTable ? <DayTable report={report} /> : <ColumnChart columns={dailyColumns} labelEvery={Math.ceil(dailyColumns.length / 10)} />}
      </section>

      <section className="rpt-grid">
        <article className="rpt-card">
          <header className="rpt-card-head">
            <div>
              <h2>Ən sıx saatlar</h2>
              <p>{busiestHour.revenue > 0 ? <>Ən çox satış <b>{String(busiestHour.hour).padStart(2, '0')}:00 – {String((busiestHour.hour + 1) % 24).padStart(2, '0')}:00</b> arasında olub.</> : 'Hesabın bağlandığı saata görə (Bakı vaxtı).'}</p>
            </div>
          </header>
          <ColumnChart columns={hourColumns} labelEvery={3} compactHeight />
        </article>

        <article className="rpt-card">
          <header className="rpt-card-head">
            <div><h2>Bölmələr üzrə satış</h2><p>Mətbəx, bar və digər hazırlanma yerləri.</p></div>
          </header>
          <BarList
            rows={report.byStation.map((station) => ({
              key: station.stationId ?? 'kitchen',
              label: `${station.stationIcon ?? '▪'} ${station.stationName}`,
              meta: `${whole(station.quantity)} porsiya`,
              value: station.revenue,
            }))}
            emptyText="Bu dövrdə satış yoxdur."
          />
          <p className="rpt-footnote">Məbləğlər menyu qiyməti ilədir — endirim bütün hesaba verildiyi üçün yeməklərə bölünmür.</p>
        </article>
      </section>

      <section className="rpt-grid">
        <article className="rpt-card">
          <header className="rpt-card-head"><div><h2>Ən çox satılan yeməklər</h2><p>Satılan porsiya sayına görə ilk 10.</p></div></header>
          <BarList
            rows={report.topItems.map((item, index) => ({
              key: item.name,
              label: `${index + 1}. ${item.name}`,
              meta: money(item.revenue),
              value: item.quantity,
              valueLabel: `${whole(item.quantity)} porsiya`,
            }))}
            emptyText="Bu dövrdə satış yoxdur."
          />
        </article>

        <article className="rpt-card">
          <header className="rpt-card-head"><div><h2>Ofisiantlar</h2><p>Bağladıqları hesabların dövriyyəsi.</p></div></header>
          <BarList
            rows={report.byWaiter.map((waiter) => ({
              key: waiter.waiterId,
              label: waiter.waiterName,
              meta: `${waiter.orderCount} hesab · orta ${money(waiter.orderCount ? waiter.revenue / waiter.orderCount : 0)}`,
              value: waiter.revenue,
            }))}
            emptyText="Bu dövrdə bağlanmış hesab yoxdur."
          />
        </article>
      </section>
    </>
  )
}

function Delta({ current, previous, label, upIsBad = false }: { current: number; previous: number; label?: string; upIsBad?: boolean }) {
  if (previous === 0) {
    return <span className="rpt-delta neutral">{current > 0 ? 'əvvəlki dövrdə yox idi' : '—'}</span>
  }
  const change = ((current - previous) / previous) * 100
  if (Math.abs(change) < 0.05) return <span className="rpt-delta neutral">dəyişməyib{label ? ` ${label}` : ''}</span>
  const up = change > 0
  const good = upIsBad ? !up : up
  return (
    <span className={`rpt-delta ${good ? 'good' : 'bad'}`}>
      <i aria-hidden="true">{up ? '▲' : '▼'}</i>
      {Math.abs(change).toFixed(1)}%{label ? <small> {label}</small> : null}
    </span>
  )
}

function StatTile({ label, value, current, previous, upIsBad }: { label: string; value: string; current: number; previous: number; upIsBad?: boolean }) {
  return (
    <article className="rpt-tile">
      <span className="rpt-label">{label}</span>
      <b>{value}</b>
      <Delta current={current} previous={previous} upIsBad={upIsBad} />
    </article>
  )
}

// Tək seriya — legend lazım deyil, başlıq nəyi göstərdiyini deyir. Hər sütun öz tooltip-i ilə.
function ColumnChart({ columns, labelEvery, compactHeight = false }: { columns: Column[]; labelEvery: number; compactHeight?: boolean }) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(...columns.map((column) => column.revenue), 0)
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1] || 1
  const peakIndex = max > 0 ? columns.findIndex((column) => column.revenue === max) : -1
  const activeColumn = active !== null ? columns[active] : null

  return (
    <div className={`rpt-chart ${compactHeight ? 'compact' : ''}`} onPointerLeave={() => setActive(null)}>
      <div className="rpt-chart-axis" aria-hidden="true">
        {[...ticks].reverse().map((tick) => <span key={tick}>{compact(tick)}</span>)}
      </div>
      <div className="rpt-chart-plot">
        <div className="rpt-chart-grid" aria-hidden="true">
          {ticks.map((tick) => <i key={tick} style={{ bottom: `${(tick / top) * 100}%` }} />)}
        </div>
        <div className="rpt-chart-columns" role="list">
          {columns.map((column, index) => {
            const height = (column.revenue / top) * 100
            return (
              <div
                key={column.key}
                role="listitem"
                tabIndex={0}
                className={`rpt-col ${active === index ? 'active' : ''}`}
                aria-label={`${column.title}: ${money(column.revenue)}, ${column.orderCount} hesab`}
                onPointerEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
              >
                <span className="rpt-col-bar" style={{ height: `${height}%` }}>
                  {index === peakIndex && <em className="rpt-col-peak">{whole(Math.round(column.revenue))} ₼</em>}
                </span>
                <span className="rpt-col-label" aria-hidden="true">{index % labelEvery === 0 ? column.label : ''}</span>
              </div>
            )
          })}
        </div>
        {activeColumn && (
          <div
            className={`rpt-tooltip ${active !== null && active > columns.length * 0.66 ? 'left' : ''}`}
            style={{ left: `${((active! + 0.5) / columns.length) * 100}%` }}
            role="status"
          >
            <b>{money(activeColumn.revenue)}</b>
            <span>{activeColumn.title}</span>
            <span>{activeColumn.orderCount} hesab</span>
          </div>
        )}
      </div>
    </div>
  )
}

// Ox üçün yuvarlaq bölgülər: 0, 500, 1000… — maksimumdan bir az yuxarı.
function niceTicks(max: number) {
  if (max <= 0) return [0, 1]
  const rough = max / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= rough) ?? 10 * power
  const ticks: number[] = []
  for (let tick = 0; tick < max + step; tick += step) ticks.push(Math.round(tick * 100) / 100)
  return ticks
}

type BarRow = { key: string; label: string; meta: string; value: number; valueLabel?: string }

function BarList({ rows, emptyText }: { rows: BarRow[]; emptyText: string }) {
  const max = Math.max(...rows.map((row) => row.value), 0)
  if (rows.length === 0) return <p className="rpt-list-empty">{emptyText}</p>
  return (
    <ul className="rpt-bars">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="rpt-bars-text">
            <span>{row.label}</span>
            <b>{row.valueLabel ?? money(row.value)}</b>
          </div>
          <div className="rpt-bars-track" aria-hidden="true"><i style={{ width: `${max > 0 ? (row.value / max) * 100 : 0}%` }} /></div>
          <small>{row.meta}</small>
        </li>
      ))}
    </ul>
  )
}

function DayTable({ report }: { report: RevenueReport }) {
  const total: RevenueSummary = report.summary
  return (
    <div className="rpt-table-wrap">
      <table className="rpt-table">
        <thead><tr><th>Tarix</th><th>Dövriyyə</th><th>Hesab</th><th>Orta çek</th></tr></thead>
        <tbody>
          {report.byDay.map((day) => (
            <tr key={day.date} className={day.orderCount === 0 ? 'zero' : ''}>
              <td>{weekdayOf(day.date)} {longDate(day.date)}</td>
              <td>{money(day.revenue)}</td>
              <td>{day.orderCount}</td>
              <td>{day.orderCount ? money(day.revenue / day.orderCount) : '—'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td>Cəmi</td><td>{money(total.revenue)}</td><td>{total.orderCount}</td><td>{money(total.averageCheck)}</td></tr></tfoot>
      </table>
    </div>
  )
}
