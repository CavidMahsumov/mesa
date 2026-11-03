import { loadFont } from '@remotion/google-fonts/Inter'
import { Audio } from '@remotion/media'
import type { CSSProperties, ReactNode } from 'react'
import {
  AbsoluteFill, Easing, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion'
import { C, END_CARD_AT, START, SWITCH_AT, VOICE } from './timeline'

// latin-ext — Azərbaycan hərfləri (ə, ş, ğ, ı) üçün.
const { fontFamily } = loadFont('normal', { weights: ['500', '700', '800'], subsets: ['latin', 'latin-ext'] })
const SERIF = 'Georgia, "Times New Roman", serif'
const TOP_BAND = 560

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const ease = Easing.bezier(0.16, 1, 0.3, 1)
const fade = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], { ...clamp, easing: ease })

// Danışıq gedəndə musiqi enir ki, sözlər aydın eşidilsin; fasilələrdə və brend kartında qalxır.
const SPEECH_PAD = 9
const musicVolume = (frame: number) => {
  const speaking = Math.max(...START.map((start, i) => {
    const end = start + VOICE[i].frames - SPEECH_PAD
    return interpolate(frame, [start - 6, start, end, end + 6], [0, 1, 1, 0], clamp)
  }))
  return 0.34 - 0.2 * speaking
}

export const MesaPromo = () => {
  const frame = useCurrentFrame()
  const topBandOpacity = 1 - fade(frame, END_CARD_AT - 6, END_CARD_AT + 6)

  return (
    <AbsoluteFill style={{ backgroundColor: C.paper, fontFamily }}>
      <Audio src={staticFile('music.wav')} volume={musicVolume} />
      {VOICE.map((line, index) => (
        <Sequence key={line.id} name={`Səs ${line.id}`} from={START[index]} durationInFrames={line.frames + 10} layout="none">
          <Audio src={staticFile(`voice/${line.id}.mp3`)} />
        </Sequence>
      ))}

      <Sequence name="mesa olmadan" from={0} durationInFrames={SWITCH_AT + 12}>
        <ChaosScene />
      </Sequence>
      <Sequence name="mesa ilə" from={SWITCH_AT} durationInFrames={END_CARD_AT - SWITCH_AT + 12}>
        <SolutionScene />
      </Sequence>

      <AbsoluteFill style={{ height: TOP_BAND, opacity: topBandOpacity, backgroundColor: C.paper, boxShadow: '0 10px 40px rgba(29,42,36,0.06)' }}>
        <Toggle />
        <Captions />
      </AbsoluteFill>

      <Sequence name="Brend kartı" from={END_CARD_AT - 6}>
        <EndCard />
      </Sequence>
    </AbsoluteFill>
  )
}

// ---------------- Üst hissə: "mesa olmadan / mesa ilə" keçidi və sinxron yazılar ----------------

const Toggle = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const progress = spring({ frame: frame - SWITCH_AT + 4, fps, config: { damping: 16, stiffness: 140 } })
  const width = 680
  const knobWidth = width / 2 - 8
  const intro = fade(frame, 0, 14)

  return (
    <div style={{ position: 'absolute', top: 150, left: (1080 - width) / 2, width, height: 96, borderRadius: 48, backgroundColor: '#e9e8e1', opacity: intro, transform: `translateY(${(1 - intro) * -20}px)` }}>
      <div style={{
        position: 'absolute', top: 8, left: 8 + progress * (width / 2), width: knobWidth, height: 80, borderRadius: 40,
        backgroundColor: progress > 0.5 ? C.coral : C.forest, boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
      }} />
      {['mesa olmadan', 'mesa ilə'].map((label, index) => {
        const active = index === 0 ? progress < 0.5 : progress >= 0.5
        return (
          <div key={label} style={{ position: 'absolute', top: 0, left: index * (width / 2), width: width / 2, height: 96, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, fontWeight: 700, color: active ? '#fff' : '#8a8f84' }}>
            {label}
          </div>
        )
      })}
    </div>
  )
}

const Captions = () => {
  const frame = useCurrentFrame()
  const index = START.reduce((found, start, i) => (frame >= start ? i : found), -1)
  const line = VOICE[Math.max(index, 0)]
  if (!line || !line.caption[0]) return null
  const local = frame - START[index]
  const first = fade(local, 0, 10)
  const second = fade(local, 6, 16)
  const accent = index >= 3 ? C.coral : C.forest

  return (
    <div style={{ position: 'absolute', top: 300, left: 70, right: 70, textAlign: 'center', fontWeight: 800, fontSize: 70, lineHeight: 1.14, letterSpacing: -1.2 }}>
      <div style={{ color: C.forest, opacity: first, transform: `translateY(${(1 - first) * 24}px)` }}>{line.caption[0]}</div>
      <div style={{ color: accent, opacity: second, transform: `translateY(${(1 - second) * 24}px)` }}>{line.caption[1]}</div>
    </div>
  )
}

// ---------------- "mesa olmadan": yuxarıdan görünən zal, xaos ----------------

type Point = [number, number]

// Ofisiantın yolu: [kadr, x, y] nöqtələri arasında hamar hərəkət.
const path = (frame: number, keys: [number, number, number][]): Point => {
  const frames = keys.map((key) => key[0])
  return [
    interpolate(frame, frames, keys.map((key) => key[1]), { ...clamp, easing: Easing.inOut(Easing.cubic) }),
    interpolate(frame, frames, keys.map((key) => key[2]), { ...clamp, easing: Easing.inOut(Easing.cubic) }),
  ]
}

const GUEST_COLORS = ['#5b6b8c', '#8c5b6b', '#6b8c5b', '#8c7a5b', '#5b8c86', '#7a5b8c']

const HAIR_COLORS = ['#3b2f2a', '#1f1b19', '#6b4a32', '#2b2420', '#8a6a4a']
const SKIN = '#e2b896'

// Yuxarıdan baxış: stul arxada (+y), qollar masaya tərəf (−y).
const Guest = ({ x, y, color, angle = 0 }: { x: number; y: number; color: string; angle?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <rect x={-42} y={4} width={84} height={46} rx={16} fill="#2f3a35" />
    <ellipse cx={4} cy={8} rx={40} ry={28} fill="rgba(0,0,0,0.13)" />
    {[-27, 27].map((dx) => (
      <g key={dx}>
        <rect x={dx - 9} y={-44} width={18} height={44} rx={9} fill={color} />
        <circle cx={dx} cy={-46} r={8} fill={SKIN} />
      </g>
    ))}
    <ellipse cx={0} cy={0} rx={37} ry={25} fill={color} />
    <ellipse cx={-8} cy={-6} rx={20} ry={10} fill="rgba(255,255,255,0.12)" />
    <ellipse cx={0} cy={-14} rx={10} ry={7} fill={SKIN} />
    <circle cx={0} cy={-3} r={17} fill={HAIR_COLORS[Math.abs(Math.round(x + y)) % HAIR_COLORS.length]} />
    <circle cx={-5} cy={-8} r={6} fill="rgba(255,255,255,0.1)" />
  </g>
)

const Table = ({ x, y, round = false, guests, plates = 0 }: { x: number; y: number; round?: boolean; guests: { dx: number; dy: number; angle: number }[]; plates?: number }) => (
  <g>
    {guests.map((guest, index) => <Guest key={index} x={x + guest.dx} y={y + guest.dy} color={GUEST_COLORS[(index + x) % GUEST_COLORS.length]} angle={guest.angle} />)}
    {round
      ? <circle cx={x} cy={y} r={110} fill={C.wood} stroke={C.woodDark} strokeWidth={4} />
      : <rect x={x - 100} y={y - 130} width={200} height={260} rx={18} fill={C.wood} stroke={C.woodDark} strokeWidth={4} />}
    {Array.from({ length: plates }).map((_, index) => (
      <circle key={index} cx={x - 40 + (index % 2) * 80} cy={y - 50 + Math.floor(index / 2) * 100} r={30} fill="#fff" stroke="#ddd" strokeWidth={3} />
    ))}
  </g>
)

const ChaosScene = () => {
  const frame = useCurrentFrame()
  const [l2, l3] = [START[1], START[2]]

  // Ofisiant: əvvəl arxası dönük, sonra masaya, sonra mətbəxə qaçır.
  const [wx, wy] = path(frame, [
    [0, 760, 1010], [l2 + 4, 760, 1010], [l2 + 30, 650, 500], [l2 + 54, 650, 500], [l2 + 96, 540, 1240], [l3 + 95, 540, 1240],
  ])
  const handPulse = (Math.sin(frame / 4) + 1) / 2
  const noteIn = fade(frame, l2 + 30, l2 + 40) * (1 - fade(frame, l2 + 60, l2 + 70))
  const platesIn = fade(frame, l3, l3 + 10)
  const waitMinutes = Math.floor(interpolate(frame, [l3, l3 + 90], [3, 14], clamp))
  const appear = fade(frame, 0, 12)

  return (
    <AbsoluteFill style={{ top: TOP_BAND - 40, opacity: appear }}>
      <svg width={1080} height={1400} viewBox="0 0 1080 1400">
        <rect width={1080} height={1400} fill={C.floor} />
        {Array.from({ length: 10 }).map((_, col) => <line key={`c${col}`} x1={col * 120} y1={0} x2={col * 120} y2={1400} stroke={C.tile} strokeWidth={2} />)}
        {Array.from({ length: 12 }).map((_, row) => <line key={`r${row}`} x1={0} y1={row * 120} x2={1080} y2={row * 120} stroke={C.tile} strokeWidth={2} />)}

        {/* Mətbəx piştaxtası */}
        <rect x={240} y={1290} width={600} height={90} rx={14} fill="#cfd3c7" stroke="#b6bbac" strokeWidth={4} />
        <text x={540} y={1350} textAnchor="middle" fontSize={34} fontWeight={800} fill="#6c7466" fontFamily={fontFamily} letterSpacing={6}>MƏTBƏX</text>
        {[0, 1, 2].map((index) => (
          <g key={index} opacity={platesIn} transform={`translate(${380 + index * 160} 1300)`}>
            <circle r={34} fill="#fff" stroke="#ddd" strokeWidth={3} />
            <circle r={18} fill={['#c97b4a', '#9bb06a', '#d9b25c'][index]} />
            {[0, 1].map((steam) => (
              <path key={steam} d={`M ${-10 + steam * 20} -44 q 8 -14 0 -28`} stroke="#b9b9b9" strokeWidth={4} fill="none" opacity={0.4 + 0.6 * ((Math.sin(frame / 5 + steam) + 1) / 2)} />
            ))}
          </g>
        ))}

        <Table x={300} y={330} guests={[{ dx: -150, dy: -50, angle: 90 }, { dx: -150, dy: 60, angle: 90 }, { dx: 150, dy: -50, angle: -90 }, { dx: 150, dy: 60, angle: -90 }]} plates={2} />
        <Table x={780} y={330} guests={[{ dx: -150, dy: -40, angle: 90 }, { dx: 150, dy: 30, angle: -90 }]} />
        <Table x={300} y={880} round guests={[{ dx: 0, dy: -150, angle: 180 }, { dx: 150, dy: 0, angle: -90 }, { dx: 0, dy: 150, angle: 0 }, { dx: -150, dy: 0, angle: 90 }]} plates={3} />
        <Table x={780} y={830} guests={[{ dx: -150, dy: 0, angle: 90 }]} />

        {/* Masa 2: müştəri əlini qaldırıb gözləyir */}
        <g transform="translate(930 300)">
          <circle r={60 + handPulse * 26} fill="none" stroke={C.coral} strokeWidth={5} opacity={0.6 - handPulse * 0.4} />
          <circle cx={6} cy={-44} r={14} fill="#e8c2a0" stroke="#3b2f2a" strokeWidth={3} />
        </g>
        {frame > l3 && [0, 1].map((index) => (
          <g key={index} transform={`translate(${index ? 965 : 600} ${index ? 230 : 270})`} opacity={fade(frame, l3 + 6 + index * 8, l3 + 16 + index * 8)}>
            <rect x={-46} y={-36} width={92} height={56} rx={28} fill="#fff" stroke={C.line} strokeWidth={3} />
            <text y={4} textAnchor="middle" fontSize={34} fontWeight={800} fill={C.muted} fontFamily={fontFamily}>…</text>
          </g>
        ))}

        {/* Ofisiant */}
        <g transform={`translate(${wx} ${wy})`}>
          <ellipse rx={40} ry={28} fill={C.forest} />
          <circle cy={-4} r={19} fill="#2a211d" />
          <circle r={56} fill="none" stroke={C.lime} strokeWidth={4} opacity={0.7} />
        </g>

        {/* Kağız sifariş */}
        <g transform={`translate(${wx + 70} ${wy - 140}) rotate(-6)`} opacity={noteIn}>
          <rect width={250} height={130} rx={10} fill="#fffbe9" stroke="#e6dcb4" strokeWidth={3} />
          <text x={22} y={50} fontSize={30} fontWeight={700} fill="#5a4a2a" fontFamily={fontFamily}>Masa 2</text>
          <text x={22} y={96} fontSize={28} fill="#7a6a4a" fontFamily={fontFamily}>2× Plov ✎</text>
        </g>

        {/* Mətbəxdə gözləyən yemək — vaxt keçir */}
        <g transform="translate(900 1210)" opacity={platesIn}>
          <rect x={-120} y={-50} width={240} height={90} rx={45} fill={C.coral} />
          <text y={12} textAnchor="middle" fontSize={40} fontWeight={800} fill="#fff" fontFamily={fontFamily}>⏱ {waitMinutes} dəq</text>
        </g>
      </svg>
    </AbsoluteFill>
  )
}

// ---------------- "mesa ilə": telefon, mətbəx/bar ekranları, hesab, dövriyyə ----------------

const SolutionScene = () => {
  const frame = useCurrentFrame()
  const at = (index: number) => START[index] - SWITCH_AT
  const appear = fade(frame, 0, 12)

  return (
    <AbsoluteFill style={{ top: TOP_BAND - 40, backgroundColor: '#eef0e8', opacity: appear }}>
      <Sequence name="Telefon: sifariş" from={0} durationInFrames={at(5) + 10} layout="none"><PhoneOrder /></Sequence>
      <Sequence name="Mətbəx və bar" from={at(4)} durationInFrames={at(6) - at(4) + 10} layout="none"><Stations /></Sequence>
      <Sequence name="Bildiriş" from={at(5)} durationInFrames={at(6) - at(5) + 10} layout="none"><ReadyPing /></Sequence>
      <Sequence name="Hesab və dövriyyə" from={at(6)} layout="none"><BillAndRevenue /></Sequence>
    </AbsoluteFill>
  )
}

const Phone = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => (
  <div style={{ position: 'absolute', width: 540, height: 1080, borderRadius: 70, backgroundColor: '#111', padding: 16, boxShadow: '0 40px 90px rgba(29,42,36,0.28)', ...style }}>
    <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 56, overflow: 'hidden', backgroundColor: C.paper }}>
      <div style={{ position: 'absolute', top: 18, left: '50%', width: 150, height: 38, marginLeft: -75, borderRadius: 20, backgroundColor: '#111', zIndex: 5 }} />
      {children}
    </div>
  </div>
)

const MENU = [
  { name: 'Plov', price: 14, qty: 2, at: 14, color: '#d9b25c' },
  { name: 'Lülə kabab', price: 12, qty: 1, at: 28, color: '#c97b4a' },
  { name: 'Ayran', price: 2, qty: 2, at: 42, color: '#9fb7c9' },
  // Seçilmir — sadəcə menyu dolu görünsün.
  { name: 'Çay dəsti', price: 10, qty: 0, at: 99999, color: '#9bb06a' },
]

// Emojilər render-də fərqli görünür — bölmə işarəsini rəngli nöqtə ilə veririk.
const StationDot = ({ color }: { color: string }) => (
  <span style={{ display: 'inline-block', width: 22, height: 22, borderRadius: 11, backgroundColor: color, marginRight: 12, verticalAlign: 'middle' }} />
)

const PhoneOrder = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const enter = spring({ frame, fps, config: { damping: 18 } })
  const leave = interpolate(frame, [START[4] - SWITCH_AT - 4, START[4] - SWITCH_AT + 14], [0, 1], { ...clamp, easing: ease })
  const tap = 74
  const sent = frame >= tap + 6
  const ripple = interpolate(frame, [tap, tap + 14], [0, 1], clamp)
  const count = MENU.reduce((sum, item) => sum + (frame >= item.at ? item.qty : 0), 0)
  const total = MENU.reduce((sum, item) => sum + (frame >= item.at ? item.qty * item.price : 0), 0)

  return (
    <Phone style={{
      left: 270 - leave * 180, top: 150 + (1 - enter) * 700,
      transform: `scale(${1 - leave * 0.32})`, transformOrigin: 'top left',
    }}>
      <div style={{ padding: '80px 34px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontFamily: SERIF, fontWeight: 700, fontSize: 48, color: C.forest, letterSpacing: -2 }}>mesa<span style={{ color: C.coral }}>.</span></span>
          <span style={{ padding: '10px 18px', backgroundColor: C.forest, color: '#fff', fontWeight: 800, fontSize: 26 }}>MASA 5</span>
        </div>
        <div style={{ marginTop: 34, fontSize: 22, fontWeight: 700, color: C.muted, letterSpacing: 2 }}>MENYU</div>
        {MENU.map((item) => {
          const chosen = frame >= item.at
          const pop = spring({ frame: frame - item.at, fps, config: { damping: 10, stiffness: 220 } })
          return (
            <div key={item.name} style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 18, padding: 20, border: `2px solid ${chosen ? C.green : C.line}`, backgroundColor: chosen ? '#f1f5e6' : '#fff' }}>
              <div style={{ width: 70, height: 70, backgroundColor: '#edf0e5', display: 'grid', placeItems: 'center' }}>
                <div style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: item.color, boxShadow: 'inset 0 0 0 6px rgba(255,255,255,0.55)' }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 30, fontWeight: 700, color: C.forest }}>{item.name}</div>
                <div style={{ fontSize: 24, color: C.muted, marginTop: 4 }}>{item.price.toFixed(2)} ₼</div>
              </div>
              <div style={{ width: 64, height: 64, display: 'grid', placeItems: 'center', backgroundColor: chosen ? C.green : C.forest, color: '#fff', fontSize: 30, fontWeight: 800, transform: `scale(${chosen ? 0.9 + pop * 0.1 : 1})` }}>
                {chosen ? item.qty : '+'}
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 150, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 34px', backgroundColor: sent ? C.green : C.forest, color: '#fff', overflow: 'hidden' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, opacity: 0.85, letterSpacing: 1 }}>{sent ? 'MƏTBƏXƏ VƏ BARA GETDİ' : `SİFARİŞİ GÖNDƏR · ${count} MƏHSUL`}</div>
          <div style={{ fontFamily: SERIF, fontSize: 40, marginTop: 4 }}>{sent ? '✓ Göndərildi' : `${total.toFixed(2)} ₼`}</div>
        </div>
        <div style={{ fontSize: 46 }}>{sent ? '✓' : '→'}</div>
        {frame >= tap && <div style={{ position: 'absolute', left: 400, top: 75, width: 40, height: 40, marginLeft: -20, marginTop: -20, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.35)', transform: `scale(${ripple * 22})`, opacity: 1 - ripple }} />}
      </div>
    </Phone>
  )
}

const StationCard = ({ title, dot, lines, top, frame, enterAt, readyAt }: { title: string; dot: string; lines: string[]; top: number; frame: number; enterAt: number; readyAt?: number }) => {
  const { fps } = useVideoConfig()
  const enter = spring({ frame: frame - enterAt, fps, config: { damping: 16 } })
  const ready = readyAt !== undefined && frame >= readyAt
  const press = readyAt !== undefined ? interpolate(frame, [readyAt - 4, readyAt, readyAt + 6], [1, 0.92, 1], clamp) : 1
  const seconds = Math.max(0, Math.floor((frame - enterAt) / 10))

  return (
    <div style={{ position: 'absolute', left: 520, top, width: 500, padding: 30, backgroundColor: '#17241e', color: '#f4f2eb', borderTop: `8px solid ${C.lime}`, boxShadow: '0 30px 60px rgba(0,0,0,0.25)', opacity: enter, transform: `translateX(${(1 - enter) * 300}px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 30, fontWeight: 800, letterSpacing: 2 }}><StationDot color={dot} />{title}</span>
        <span style={{ fontFamily: SERIF, fontSize: 34, color: C.lime }}>00:{String(seconds).padStart(2, '0')}</span>
      </div>
      <div style={{ marginTop: 18, fontSize: 24, color: '#93a093', fontWeight: 700, letterSpacing: 2 }}>MASA 5 · YENİ</div>
      {lines.map((line) => <div key={line} style={{ marginTop: 14, fontSize: 38, fontWeight: 700 }}>{line}</div>)}
      {readyAt !== undefined && (
        <div style={{ marginTop: 24, height: 78, display: 'grid', placeItems: 'center', backgroundColor: ready ? '#2a3a26' : C.lime, color: ready ? C.lime : C.forest, fontSize: 32, fontWeight: 800, transform: `scale(${press})` }}>
          {ready ? '✓ Hazır' : 'Hazırdır'}
        </div>
      )}
    </div>
  )
}

const Stations = () => {
  const frame = useCurrentFrame()
  const readyAt = START[5] - START[4] + 10
  // Sifariş telefondan iki ekrana uçur: yemək mətbəxə, içki bara.
  const fly = (delay: number, targetY: number) => {
    const progress = interpolate(frame, [delay, delay + 18], [0, 1], { ...clamp, easing: ease })
    return { left: 330 + progress * 330, top: 600 + (targetY - 600) * progress, opacity: progress > 0 && progress < 1 ? 1 : 0 }
  }
  return (
    <>
      {[fly(2, 260), fly(8, 820)].map((style, index) => (
        <div key={index} style={{ position: 'absolute', width: 34, height: 34, borderRadius: 17, backgroundColor: index ? C.coral : C.lime, boxShadow: '0 0 30px rgba(219,108,73,0.6)', ...style }} />
      ))}
      <StationCard title="MƏTBƏX" dot={C.lime} lines={['2× Plov', '1× Lülə kabab']} top={140} frame={frame} enterAt={14} />
      <StationCard title="BAR" dot={C.coral} lines={['2× Ayran']} top={730} frame={frame} enterAt={20} readyAt={readyAt} />
    </>
  )
}

// Bar "Hazırdır" basan kimi ofisiantın telefonu titrəyir və ekranın üstündən bildiriş düşür.
const ReadyPing = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const show = spring({ frame: frame - 14, fps, config: { damping: 14 } })
  const shake = frame > 14 && frame < 54 ? Math.sin(frame * 2.6) * 3 * (1 - (frame - 14) / 40) : 0
  const glow = frame > 14 ? (Math.sin(frame / 3) + 1) / 2 : 0

  return (
    <Phone style={{ left: 90, top: 150, transform: `scale(0.68) rotate(${shake}deg)`, transformOrigin: 'top left', boxShadow: `0 40px 90px rgba(29,42,36,0.28), 0 0 ${60 * glow}px rgba(219,108,73,${0.55 * glow})` }}>
      <div style={{ padding: '80px 34px 0', opacity: 0.35 }}>
        <span style={{ fontFamily: SERIF, fontWeight: 700, fontSize: 48, color: C.forest }}>mesa<span style={{ color: C.coral }}>.</span></span>
        {MENU.slice(0, 3).map((item) => <div key={item.name} style={{ marginTop: 18, height: 110, border: `2px solid ${C.line}`, backgroundColor: '#fff' }} />)}
      </div>
      <div style={{ position: 'absolute', left: 20, right: 20, top: 80, padding: 28, backgroundColor: C.forest, borderLeft: `10px solid ${C.coral}`, boxShadow: '0 20px 40px rgba(0,0,0,0.3)', transform: `translateY(${(1 - show) * -260}px)` }}>
        <div style={{ fontSize: 26, fontWeight: 800, color: '#e9a58e', letterSpacing: 1.5 }}>BARDAN GÖTÜR · MASA 5</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 14 }}>
          <div style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.lime, display: 'grid', placeItems: 'center', fontSize: 34, fontWeight: 800, color: C.forest }}>✓</div>
          <div style={{ fontFamily: SERIF, fontSize: 42, color: '#f7f5ed' }}>2× Ayran hazırdır</div>
        </div>
      </div>
    </Phone>
  )
}

const BILL = [['2× Plov', '28.00'], ['1× Lülə kabab', '12.00'], ['2× Ayran', '4.00']]

const BillAndRevenue = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const enter = spring({ frame, fps, config: { damping: 16 } })
  const tap = 40
  const closed = frame >= tap + 4
  const swap = interpolate(frame, [tap + 14, tap + 30], [0, 1], { ...clamp, easing: ease })
  const revenue = interpolate(frame, [tap + 26, tap + 70], [0, 2480], { ...clamp, easing: Easing.out(Easing.cubic) })
  const bars = [0.42, 0.58, 0.5, 0.74, 0.66, 0.88, 1]

  return (
    <>
      {/* Çek: ara cəm, servis, cəmi — bir toxunuşla bağlanır */}
      <div style={{ position: 'absolute', left: 140, top: 230, width: 800, padding: 46, backgroundColor: '#fffefa', boxShadow: '0 40px 80px rgba(29,42,36,0.18)', opacity: enter * (1 - swap), transform: `translateY(${(1 - enter) * 400 - swap * 200}px) scale(${1 - swap * 0.1})` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, paddingBottom: 26, borderBottom: '3px dashed #d6d8cd' }}>
          <div style={{ width: 110, height: 110, backgroundColor: C.forest, color: '#fff', display: 'grid', placeItems: 'center', fontFamily: SERIF, fontSize: 58 }}>5</div>
          <div><div style={{ fontSize: 24, fontWeight: 800, color: C.muted, letterSpacing: 2 }}>HESAB</div><div style={{ fontFamily: SERIF, fontSize: 46, color: C.forest }}>Masa 5</div></div>
        </div>
        {BILL.map(([name, price]) => (
          <div key={name} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, fontSize: 36, color: C.forest }}><span>{name}</span><b>{price} ₼</b></div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22, fontSize: 32, color: C.green }}><span>Servis 10%</span><b>+4.40 ₼</b></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 26, paddingTop: 22, borderTop: `4px solid ${C.forest}` }}>
          <span style={{ fontSize: 28, fontWeight: 800, color: C.muted, letterSpacing: 2 }}>CƏMİ</span>
          <span style={{ fontFamily: SERIF, fontSize: 72, color: C.forest }}>48.40 ₼</span>
        </div>
        <div style={{ marginTop: 34, height: 120, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 40px', backgroundColor: closed ? C.forest : C.green, color: '#fff', transform: `scale(${interpolate(frame, [tap - 4, tap, tap + 6], [1, 0.95, 1], clamp)})` }}>
          <span style={{ fontSize: 40, fontWeight: 800 }}>{closed ? '✓ Hesab bağlandı' : 'Hesabı bağla'}</span>
          <span style={{ fontFamily: SERIF, fontSize: 46 }}>48.40 ₼</span>
        </div>
      </div>

      {/* Günün dövriyyəsi */}
      <div style={{ position: 'absolute', left: 90, top: 260, width: 900, padding: 56, backgroundColor: C.forest, color: '#f7f5ed', opacity: swap, transform: `translateY(${(1 - swap) * 160}px)`, boxShadow: '0 40px 80px rgba(0,0,0,0.25)' }}>
        <div style={{ fontSize: 28, fontWeight: 800, color: '#b7c0ae', letterSpacing: 3 }}>BU GÜN · DÖVRİYYƏ</div>
        <div style={{ marginTop: 16, fontSize: 132, fontWeight: 800, letterSpacing: -4, fontVariantNumeric: 'tabular-nums' }}>
          {Math.round(revenue).toLocaleString('en-US').replace(/,/g, ' ')}<span style={{ fontSize: 80 }}> ₼</span>
        </div>
        <div style={{ marginTop: 8, fontSize: 36, fontWeight: 700, color: '#b9dd8f' }}>▲ 12% dünənə görə</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 22, height: 300, marginTop: 50 }}>
          {bars.map((value, index) => {
            const grow = interpolate(frame, [tap + 30 + index * 4, tap + 50 + index * 4], [0, value], { ...clamp, easing: ease })
            return <div key={index} style={{ flex: 1, height: `${grow * 100}%`, borderRadius: '10px 10px 0 0', backgroundColor: index === bars.length - 1 ? C.lime : '#4f7a2f' }} />
          })}
        </div>
        <div style={{ display: 'flex', gap: 22, marginTop: 12, fontSize: 24, color: '#93a093' }}>
          {['B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'Bu gün'].map((day) => <span key={day} style={{ flex: 1, textAlign: 'center' }}>{day}</span>)}
        </div>
      </div>
    </>
  )
}

// ---------------- Son kart: mesa. ----------------

const EndCard = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const bg = fade(frame, 0, 12)
  const logo = spring({ frame: frame - 6, fps, config: { damping: 14 } })
  const line1 = fade(frame, 24, 38)
  const line2 = fade(frame, 34, 48)
  const cta = spring({ frame: frame - 56, fps, config: { damping: 12 } })

  return (
    <AbsoluteFill style={{ backgroundColor: C.forest, opacity: bg, alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ position: 'absolute', width: 1300, height: 1300, borderRadius: 650, border: '2px solid #2f3f35', top: -420, right: -520 }} />
      <div style={{ position: 'absolute', width: 900, height: 900, borderRadius: 450, border: '2px solid #2a3a30', bottom: -380, left: -420 }} />
      <div style={{ fontFamily: SERIF, fontWeight: 700, fontSize: 230, color: '#f7f5ed', letterSpacing: -10, transform: `scale(${0.7 + logo * 0.3})`, opacity: logo }}>
        mesa<span style={{ color: C.coral }}>.</span>
      </div>
      <div style={{ marginTop: 40, fontSize: 70, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1.15 }}>
        <div style={{ color: '#f7f5ed', opacity: line1, transform: `translateY(${(1 - line1) * 24}px)` }}>Sifariş telefondan.</div>
        <div style={{ color: C.coral, opacity: line2, transform: `translateY(${(1 - line2) * 24}px)` }}>Hesab bir toxunuşla.</div>
      </div>
      <div style={{ marginTop: 50, fontSize: 36, color: '#b4bdb0', opacity: line2 }}>Restoranınız üçün idarəetmə sistemi</div>
      <div style={{ marginTop: 56, padding: '30px 64px', borderRadius: 60, backgroundColor: C.coral, color: '#fff', fontSize: 44, fontWeight: 800, transform: `scale(${cta})` }}>
        Tezliklə  →
      </div>
      <div style={{ marginTop: 34, fontSize: 34, fontWeight: 700, color: C.lime, opacity: fade(frame, 70, 84) }}>Pilot üçün DM yazın</div>
    </AbsoluteFill>
  )
}
