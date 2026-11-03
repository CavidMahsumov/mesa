import { useEffect, useState } from 'react'
import ArrowOutwardRoundedIcon from '@mui/icons-material/ArrowOutwardRounded'
import BoltRoundedIcon from '@mui/icons-material/BoltRounded'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded'
import LocalFireDepartmentRoundedIcon from '@mui/icons-material/LocalFireDepartmentRounded'
import MenuRoundedIcon from '@mui/icons-material/MenuRounded'
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded'
import TableRestaurantRoundedIcon from '@mui/icons-material/TableRestaurantRounded'
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded'
import { Link } from 'react-router-dom'

const heroPhoto =
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1800&q=88'
const kitchenPhoto =
  'https://images.unsplash.com/photo-1488992783499-418eb1f62d08?auto=format&fit=crop&w=1400&q=85'
const diningPhoto =
  'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1400&q=85'

const navigation = [
  { label: 'Platforma', href: '#platform' },
  { label: 'İmkanlar', href: '#features' },
  { label: 'İş prinsipi', href: '#flow' },
]

const features = [
  {
    number: '01',
    icon: <TableRestaurantRoundedIcon />,
    title: 'Zalın ritmi',
    copy: 'Masaların vəziyyətini bir baxışda gör. Zal planını öz məkanına uyğun qur və dəyiş.',
    image: diningPhoto,
    imageAlt: 'İsti işıqlı restoranda hazır masa',
    tag: 'MASALAR · SİFARİŞLƏR',
  },
  {
    number: '02',
    icon: <LocalFireDepartmentRoundedIcon />,
    title: 'Mətbəxdə hər şey aydın',
    copy: 'Yeni sifariş mətbəxə dərhal düşür. Hazırlanırdan hazır olana qədər bütün komanda eyni statusu görür.',
    image: kitchenPhoto,
    imageAlt: 'Mətbəxdə yeməyi təqdimata hazırlayan aşpaz',
    tag: 'CANLI MƏTBƏX AXINI',
  },
  {
    number: '03',
    icon: <Inventory2RoundedIcon />,
    title: 'Stok nəzarətdə',
    copy: 'Məhsul qalığını və hərəkətləri izləyərək ehtiyacları vaxtında gör.',
    image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1400&q=85',
    imageAlt: 'Təzə tərəvəzlər və inqrediyentlər',
    tag: 'MƏHSUL · İNQREDİYENT',
  },
]

function BrandMark() {
  return (
    <a className="brand" href="#top" aria-label="MESA ana səhifə">
      <span className="brand-symbol" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="brand-name">mesa<span>.</span></span>
      <span className="brand-caption">RESTORAN İDARƏSİ</span>
    </a>
  )
}

function DashboardPreview() {
  const [selectedTable, setSelectedTable] = useState('02')
  const [nextOrderNumber, setNextOrderNumber] = useState(249)
  const [notice, setNotice] = useState('')
  const [orders, setOrders] = useState([
    { id: 248, table: '05', dishes: 2, minutes: 4, status: 'Hazırlanır' },
    { id: 247, table: '02', dishes: 3, minutes: 7, status: 'Hazırdır' },
    { id: 246, table: '08', dishes: 1, minutes: 9, status: 'Hazırlanır' },
  ])

  const addOrder = () => {
    const orderNumber = nextOrderNumber
    setOrders((current) => [
      { id: orderNumber, table: '07', dishes: 2, minutes: 0, status: 'Hazırlanır' },
      ...current,
    ])
    setNextOrderNumber((number) => number + 1)
    setSelectedTable('07')
    setNotice(`#${orderNumber} · Masa 07 sifarişi mətbəxə göndərildi`)
    window.setTimeout(() => setNotice(''), 2800)
  }

  const toggleOrderStatus = (orderId: number) => {
    setOrders((current) => current.map((order) =>
      order.id === orderId
        ? { ...order, status: order.status === 'Hazırdır' ? 'Hazırlanır' : 'Hazırdır' }
        : order,
    ))
  }

  const tableNumbers = ['01', '02', '03', '04', '05', '06', '07', '08', '09']
  const occupiedTables = new Set(orders.map((order) => order.table))

  return (
    <div className="dashboard-window" aria-label="MESA idarəetmə panelinin önizləməsi">
      <div className="dashboard-topbar">
        <div className="window-dots"><i /><i /><i /></div>
        <span className="dashboard-breadcrumb">MESA <b>/</b> İdarə paneli</span>
        <span className="live-pill"><i /> CANLI</span>
      </div>

      <div className="dashboard-content">
        <div className="dashboard-heading">
          <div>
            <span className="tiny-label">CÜMƏ AXŞAMI · 19:42</span>
            <h3>Axşam növbəsi</h3>
          </div>
          <div className="avatar-stack" aria-label="Növbədə olan komanda">
            <span>AY</span><span>MK</span><span>+3</span>
          </div>
        </div>

        <div className="metric-row">
          <div className="mini-metric">
            <span>Bu günün satışı</span>
            <strong>₼ 2,840</strong>
            <small><TrendingUpRoundedIcon /> +12.8%</small>
          </div>
          <div className="mini-metric">
            <span>Aktiv sifarişlər</span>
            <strong>{18 + orders.length - 3}</strong>
            <small className="muted-mini">{orders.filter((order) => order.status === 'Hazırlanır').length} sifariş hazırlanır</small>
          </div>
          <div className="mini-metric">
            <span>Doluluq</span>
            <strong>76%</strong>
            <div className="occupancy"><i /></div>
          </div>
        </div>

        <div className="dashboard-lower">
          <div className="floor-card">
            <div className="panel-title"><b>Zal planı</b><span>15 masa <ChevronRightRoundedIcon /></span></div>
            <div className="floor-plan">
              {tableNumbers.map((table) => {
                const occupied = occupiedTables.has(table)
                const ready = table === '06'
                const statusClass = occupied ? 'table-busy' : ready ? 'table-ready' : 'table-free'
                return (
                  <button
                    key={table}
                    type="button"
                    className={`floor-table ${statusClass} ${selectedTable === table ? 'table-selected' : ''}`}
                    onClick={() => setSelectedTable(table)}
                    aria-pressed={selectedTable === table}
                    aria-label={`Masa ${table}${occupied ? ', sifariş var' : ', boş'}`}
                  >
                    {table}{occupied && <i />}
                  </button>
                )
              })}
            </div>
            <div className="selected-table-note"><b>Masa {selectedTable}</b><span>{occupiedTables.has(selectedTable) ? 'Sifariş davam edir' : 'Yeni qonaq üçün hazırdır'}</span></div>
            <div className="floor-legend"><span><i className="legend-free" /> Boş</span><span><i className="legend-busy" /> Sifariş var</span></div>
          </div>

          <div className="kitchen-card">
            <div className="panel-title">
              <b>Mətbəxdə</b>
              <div className="kitchen-actions">
                <button className="demo-order-button" type="button" onClick={addOrder}>+ SİFARİŞ SINA</button>
                <span className="count-badge">{String(orders.length).padStart(2, '0')}</span>
              </div>
            </div>
            {orders.slice(0, 3).map((order) => (
              <div className="kitchen-order" key={order.id}>
                <div><b>#{order.id} · Masa {order.table}</b><small>{order.dishes} yemək · {order.minutes === 0 ? 'indicə' : `${order.minutes} dəq əvvəl`}</small></div>
                <button
                  className={`kitchen-status ${order.status === 'Hazırdır' ? 'status-ready' : 'status-cooking'}`}
                  type="button"
                  onClick={() => toggleOrderStatus(order.id)}
                  aria-label={`${order.id} sifarişinin statusunu dəyiş`}
                  title="Statusu dəyişmək üçün toxun"
                >
                  <i /> {order.status}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
      {notice && <div className="demo-toast" role="status"><CheckCircleRoundedIcon /> {notice}</div>}
      <div className="dashboard-glow" />
    </div>
  )
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>('[data-reveal]')
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.14 },
    )

    elements.forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [])

  return (
    <div className="site-shell" id="top">
      <header className="site-header">
        <div className="header-inner">
          <BrandMark />
          <button
            className="mobile-menu-toggle"
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? 'Menyunu bağla' : 'Menyunu aç'}
          >
            {menuOpen ? <CloseRoundedIcon /> : <MenuRoundedIcon />}
          </button>
          <nav className={menuOpen ? 'main-nav is-open' : 'main-nav'} aria-label="Əsas menyu">
            {navigation.map((item) => (
              <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>{item.label}</a>
            ))}
            <Link className="nav-cta" to="/login" onClick={() => setMenuOpen(false)}>
              Daxil ol <ArrowOutwardRoundedIcon />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero-section" aria-labelledby="hero-title">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> RESTORAN İDARƏETMƏ SİSTEMİ</div>
            <h1 id="hero-title">Yaxşı xidmət<br />öz <em>ritmini</em><br />tapır.</h1>
            <p className="hero-description">
              Masalar, sifarişlər, mətbəx və komanda — restoranının bütün axını bir yerdə, bir-biri ilə sinxron.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#platform">Sistemi kəşf et <ArrowOutwardRoundedIcon /></a>
              <a className="text-link" href="#flow"><span className="play-button">▶</span> Necə işləyir?</a>
            </div>
            <div className="hero-proof">
              <div className="proof-avatars"><span>A</span><span>R</span><span>M</span></div>
              <p><strong>Bir komanda. Bir axın.</strong><br />Hər növbədə hər şey nəzarətdə.</p>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-photo-wrap">
              <img className="hero-photo" src={heroPhoto} alt="İsti işıqlı, qonaqlar üçün hazırlanmış restoran zalı" />
              <div className="photo-shade" />
              <span className="photo-caption"><i /> BAKI · AXŞAM NÖVBƏSİ</span>
              <div className="hero-note">
                <span className="note-icon"><BoltRoundedIcon /></span>
                <span><b>Hər şey sinxron.</b><small>Komanda eyni məlumatı görür.</small></span>
                <CheckCircleRoundedIcon className="note-check" />
              </div>
            </div>
            <div className="hero-index"><span>01</span><i /><span>04</span></div>
            <div className="hero-orbit" aria-hidden="true">MESA · MESA · MESA ·</div>
          </div>
          <a className="scroll-cue" href="#platform"><span>AŞAĞI SÜRÜŞDÜR</span><span className="scroll-line" /></a>
        </section>

        <div className="ticker" aria-label="Sistemin modulları">
          <div className="ticker-track">
            {[0, 1].map((copy) => (
              <div className="ticker-set" key={copy} aria-hidden={copy === 1}>
                <span>MASA İDARƏETMƏSİ</span><i>✳</i><span>SİFARİŞ AXINI</span><i>✳</i><span>MƏTBƏX STATUSU</span><i>✳</i><span>STOK NƏZARƏTİ</span><i>✳</i><span>KOMANDA</span><i>✳</i>
              </div>
            ))}
          </div>
        </div>

        <section className="platform-section section-pad" id="platform">
          <div className="section-heading" data-reveal>
            <div>
              <div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> BİR BAXIŞDA BÜTÜN RESTORAN</div>
              <h2>İdarəetmə<br />qarışıq <em>olmamalıdır.</em></h2>
            </div>
            <p>Günün ən gur saatında belə nə baş verdiyini bil. MESA restoranın əsas iş axınlarını bir canlı paneldə birləşdirir.</p>
          </div>
          <div className="dashboard-stage" data-reveal>
            <div className="stage-orb stage-orb-one" />
            <div className="stage-orb stage-orb-two" />
            <DashboardPreview />
            <div className="stage-caption"><span>CANLI İDARƏETMƏ PANELİ</span><span>01 — 03</span></div>
          </div>
          <div className="platform-footnote" data-reveal>
            <span>GÖRÜNƏN. ANLAŞILAN. İDARƏ OLUNAN.</span>
            <span><i /> Bütün komanda eyni məlumatla işləyir</span>
          </div>
        </section>

        <section className="features-section section-pad" id="features">
          <div className="features-intro" data-reveal>
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> BİR MƏKAN, DÖRD AXIN</div>
              <h2>Hər detal<br /><em>yerində.</em></h2>
            </div>
            <p>Gündəlik işi yüngülləşdirən əsas alətlər — işin təbii axınına uyğun, lazımsız addımlar olmadan.</p>
          </div>
          <div className="feature-grid">
            {features.map((feature) => (
              <article className="feature-card" key={feature.number} data-reveal>
                <div className="feature-image-wrap">
                  <img src={feature.image} alt={feature.imageAlt} loading="lazy" />
                  <span className="feature-number">{feature.number}</span>
                  <span className="feature-icon">{feature.icon}</span>
                  <span className="feature-image-label">{feature.tag}</span>
                </div>
                <div className="feature-copy">
                  <h3>{feature.title}</h3>
                  <p>{feature.copy}</p>
                  <a href="#flow" aria-label={`${feature.title} haqqında`}><ArrowOutwardRoundedIcon /></a>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="flow-section section-pad" id="flow">
          <div className="flow-top" data-reveal>
            <div>
              <div className="eyebrow eyebrow-light"><span className="eyebrow-line" /> MASADAN MƏTBƏXƏ, BİR NƏFƏSDƏ</div>
              <h2>Sifarişin yolu<br /><em>aydındır.</em></h2>
            </div>
            <p>Ofisiant sifarişi göndərir. Mətbəx hazırlayır. Komanda hazır statusunu görür. Hər kəs öz işinə fokuslanır.</p>
          </div>
          <div className="flow-steps" data-reveal>
            <div className="flow-step">
              <span className="step-index">01</span>
              <div className="step-symbol"><TableRestaurantRoundedIcon /></div>
              <span className="step-role">OFİSİANT</span>
              <h3>Masa seçilir</h3>
              <p>Ofisiant mobil tətbiqdə masanı seçir, sifarişi rahatlıqla daxil edir.</p>
              <span className="step-line" />
            </div>
            <div className="flow-step">
              <span className="step-index">02</span>
              <div className="step-symbol"><RestaurantRoundedIcon /></div>
              <span className="step-role">MƏTBƏX</span>
              <h3>Hazırlıq başlayır</h3>
              <p>Sifariş mətbəx ekranına düşür, hər yeməyin statusu görünür.</p>
              <span className="step-line" />
            </div>
            <div className="flow-step">
              <span className="step-index">03</span>
              <div className="step-symbol step-symbol-accent"><CheckCircleRoundedIcon /></div>
              <span className="step-role">BÜTÜN KOMANDA</span>
              <h3>Hazırdır. Hamı bilir.</h3>
              <p>Yemək hazır olan kimi status yenilənir — artıq gedib-gəlməyə ehtiyac yoxdur.</p>
              <span className="step-line" />
            </div>
          </div>
          <div className="flow-quote" data-reveal>
            <span>“</span>
            <p>Yaxşı sistem hiss olunmur. Sadəcə hər şeyin öz vaxtında baş verdiyini görürsən.</p>
            <small>MESA · RESTORAN İDARƏSİ</small>
          </div>
        </section>

        <section className="closing-section">
          <div className="closing-image" aria-hidden="true">
            <img src={diningPhoto} alt="" loading="lazy" />
          </div>
          <div className="closing-copy" data-reveal>
            <div className="eyebrow"><span className="eyebrow-line" /> NÖVBƏNİ ADDIM</div>
            <h2>Restoranının<br />ritmini <em>qur.</em></h2>
            <p>Bir idarəetmə paneli. Bir mobil tətbiq. Komandanın birlikdə işlədiyi aydın sistem.</p>
            <a className="button button-dark" href="#top">Yuxarı qayıt <ArrowOutwardRoundedIcon /></a>
          </div>
          <div className="closing-stamp"><span>M</span><small>MADE FOR<br />HOSPITALITY</small></div>
        </section>
      </main>

      <footer className="site-footer">
        <BrandMark />
        <span>Restoranın hər günü daha axıcı olsun.</span>
        <a href="#top">© MESA 2026 <ArrowOutwardRoundedIcon /></a>
      </footer>
    </div>
  )
}

export default App
