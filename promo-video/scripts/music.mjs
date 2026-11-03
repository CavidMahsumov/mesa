// Fon musiqisi: kodla sintez olunur (müəllif hüququ problemi yoxdur) → public/music.wav
// Vaxtlar src/promo/timeline.ts-dən oxunur: "mesa ilə" anında tam ritm başlayır, sonda brend kartında final akkord.
// İşə salmaq: node scripts/music.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SR = 44100
const FPS = 30

const timeline = readFileSync(join(process.cwd(), 'src', 'promo', 'timeline.ts'), 'utf8')
const frames = [...timeline.matchAll(/frames: (\d+)/g)].map((m) => Number(m[1]))
const tail = Number(timeline.match(/TAIL = (\d+)/)[1])
const start = frames.map((_, i) => frames.slice(0, i).reduce((a, b) => a + b, 0))
const SWITCH = start[3] / FPS
const END_CARD = start[7] / FPS
const TOTAL = (start[7] + frames[7] + tail) / FPS

// "mesa ilə" düz 5-ci taktın başına düşsün deyə temp ondan hesablanır (~130 BPM).
const BEAT = SWITCH / 20
const BAR = BEAT * 4

const out = new Float32Array(Math.ceil((TOTAL + 1) * SR))

let seed = 7
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const noise = () => rand() * 2 - 1

const place = (time, samples, gain = 1) => {
  const at = Math.round(time * SR)
  for (let i = 0; i < samples.length && at + i < out.length; i++) if (at + i >= 0) out[at + i] += samples[i] * gain
}
const render = (dur, fn) => {
  const n = Math.floor(dur * SR)
  const s = new Float32Array(n)
  for (let i = 0; i < n; i++) s[i] = fn(i / SR, i)
  return s
}

// ---- Alətlər ----
const kick = () => {
  let phase = 0
  return render(0.4, (t) => {
    const f = 48 + 110 * Math.exp(-t * 32)
    phase += (2 * Math.PI * f) / SR
    return Math.sin(phase) * Math.exp(-t * 7) + (t < 0.004 ? noise() * 0.3 : 0)
  })
}
const highpass = (s, a = 0.92) => {
  let prevIn = 0, prevOut = 0
  return s.map((x) => (prevOut = a * (prevOut + x - prevIn), prevIn = x, prevOut))
}
const clap = () => highpass(render(0.25, (t) => {
  const burst = [0, 0.011, 0.022].reduce((sum, o) => sum + (t >= o ? Math.exp(-(t - o) * 90) : 0), 0)
  return noise() * (burst * 0.5 + Math.exp(-t * 18) * 0.6)
}), 0.85)
const hat = (open) => highpass(render(open ? 0.3 : 0.07, (t) => noise() * Math.exp(-t * (open ? 14 : 70))), 0.6)
const crash = () => highpass(render(1.6, (t) => noise() * Math.exp(-t * 2.6)), 0.7)

const pluck = (freq, dur = 0.5, bright = 0.5) => {
  const p = Math.max(2, Math.round(SR / freq))
  const ring = new Float32Array(p)
  let lp = 0
  for (let i = 0; i < p; i++) ring[i] = lp = lp * (1 - bright) + noise() * bright
  return render(dur, (t, i) => {
    const j = i % p
    const v = ring[j]
    ring[j] = 0.5 * (v + ring[(j + 1) % p]) * 0.997
    return v * Math.min(1, t * 400)
  })
}
const bass = (freq, dur) => render(dur, (t) => {
  let s = 0
  for (let k = 1; k <= 5; k++) s += Math.sin(2 * Math.PI * freq * k * t) / (k * k)
  return s * Math.min(1, t * 300) * Math.exp(-t * 3.5)
})
const pad = (freqs, dur) => render(dur, (t) => {
  const env = Math.min(1, t / 0.6) * Math.min(1, (dur - t) / 0.5)
  return freqs.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2.003 * t), 0) * env / freqs.length
})
const riser = (dur) => {
  let phase = 0
  return render(dur, (t) => {
    const k = t / dur
    phase += (2 * Math.PI * (300 + 1500 * k * k)) / SR
    return (noise() * 0.6 * k * k + Math.sin(phase) * 0.25 * k) * k
  })
}

// ---- Akkordlar: C – G – Am – F (şən, major) ----
const note = (semi) => 261.63 * 2 ** (semi / 12)
const CHORDS = [
  { root: 65.41, tones: [0, 4, 7, 12] },
  { root: 98.0, tones: [-5, -1, 2, 7] },
  { root: 110.0, tones: [-3, 0, 4, 9] },
  { root: 87.31, tones: [-7, -3, 0, 5] },
]

const kickHits = []
const bars = Math.ceil(TOTAL / BAR) + 1
for (let bar = 0; bar < bars; bar++) {
  const t0 = bar * BAR
  if (t0 > TOTAL) break
  const chord = CHORDS[bar % 4]
  const full = t0 >= SWITCH - 0.001

  if (!full) {
    // "mesa olmadan": yüngül, isti — pad, 8-lik pluck, 2-ci taktdan zərif hat.
    place(t0, pad(chord.tones.map((s) => note(s - 12)), BAR + 0.3), 0.3)
    for (let i = 0; i < 8; i++) {
      const tone = chord.tones[[0, 2, 1, 3, 2, 1, 3, 2][i]]
      place(t0 + i * BEAT / 2, pluck(note(tone), 0.45, 0.45), 0.55)
    }
    if (bar >= 1) for (let b = 0; b < 4; b++) place(t0 + b * BEAT + BEAT / 2, hat(false), 0.28)
    if (bar >= 2) for (const b of [0, 2]) place(t0 + b * BEAT, bass(chord.root, BEAT * 1.6), 0.55)
    continue
  }

  // "mesa ilə": tam ritm.
  for (let b = 0; b < 4; b++) {
    place(t0 + b * BEAT, kick(), 0.95)
    kickHits.push(t0 + b * BEAT)
    if (b % 2 === 1) place(t0 + b * BEAT, clap(), 0.4)
    place(t0 + b * BEAT + BEAT / 2, hat(true), 0.16)
    place(t0 + b * BEAT + BEAT / 4, hat(false), 0.07)
    place(t0 + b * BEAT + (3 * BEAT) / 4, hat(false), 0.07)
  }
  for (let i = 0; i < 8; i++) place(t0 + i * BEAT / 2 + (i % 2 ? 0 : 0), bass(chord.root * (i % 2 ? 2 : 1), BEAT / 2), 0.42)
  for (let i = 0; i < 16; i++) {
    const tone = chord.tones[[0, 1, 2, 3, 2, 1, 2, 3][i % 8]] + (i >= 8 ? 12 : 0)
    place(t0 + i * BEAT / 4, pluck(note(tone), 0.3, 0.6), 0.16)
  }
  place(t0, pad(chord.tones.map((s) => note(s)), BAR + 0.2), 0.07)
}

// Keçid: "mesa ilə"-dən əvvəl qalxan səs, sonra zərbə.
place(SWITCH - BAR / 2, riser(BAR / 2), 0.5)
place(SWITCH, crash(), 0.35)
// Brend kartı: final akkord + crash.
place(END_CARD, crash(), 0.3)
place(END_CARD, pad([note(0), note(4), note(7), note(12)], 2.5), 0.25)

// Sidechain: bas və akkordlar kick-lə "nəfəs alsın" deyə — sadə: kick anında ümumi səs bir az enir.
for (const t of kickHits) {
  const at = Math.round(t * SR)
  for (let i = 0; i < SR * 0.18 && at + i < out.length; i++) out[at + i] *= 1 - 0.25 * Math.exp(-i / SR * 14)
}

// Sonda yumşaq sönmə, normallaşdırma, yumşaq məhdudlaşdırma.
const fadeStart = (TOTAL - 1.4) * SR
for (let i = Math.floor(fadeStart); i < out.length; i++) out[i] *= Math.max(0, 1 - (i - fadeStart) / (1.4 * SR))
let peak = 0
for (const x of out) peak = Math.max(peak, Math.abs(x))
for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] / peak) * 1.2) * 0.85

const data = Buffer.alloc(out.length * 2)
out.forEach((x, i) => data.writeInt16LE(Math.round(x * 32767), i * 2))
const header = Buffer.alloc(44)
header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8)
header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22)
header.writeUInt32LE(SR, 24); header.writeUInt32LE(SR * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34)
header.write('data', 36); header.writeUInt32LE(data.length, 40)
writeFileSync(join(process.cwd(), 'public', 'music.wav'), Buffer.concat([header, data]))
console.log(`music.wav: ${TOTAL.toFixed(2)}s, ${(60 / BEAT).toFixed(1)} BPM, keçid ${SWITCH.toFixed(2)}s`)
