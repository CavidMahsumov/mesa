// Hər cümlənin kadr sayı = səsin bitdiyi an (sondakı boşluq kəsilib) + qısa fasilə, 30 fps.
export const FPS = 30

export type VoiceLine = { id: string; frames: number; caption: [string, string] }

export const VOICE: VoiceLine[] = [
  { id: '01', frames: 95, caption: ['Müştəri ofisiantı çağırır,', 'amma ofisiant görmür.'] },
  { id: '02', frames: 91, caption: ['Sifarişi kağıza yazıb', 'mətbəxə qaçır.'] },
  { id: '03', frames: 91, caption: ['Yemək hazırdır, amma', 'masaya gəlmir, soyuyur.'] },
  { id: '04', frames: 92, caption: ['mesa ilə sifariş', 'telefondan bir toxunuşla!'] },
  { id: '05', frames: 88, caption: ['Mətbəx və bar sifarişi', 'dərhal ekranda görür.'] },
  { id: '06', frames: 95, caption: ['Yemək hazır olan kimi', 'telefon titrəyir.'] },
  { id: '07', frames: 114, caption: ['Hesab bir toxunuşla,', 'satış gözünüzün önündə.'] },
  { id: '08', frames: 181, caption: ['', ''] },
]

// Hər cümlənin başladığı kadr.
export const START: number[] = VOICE.reduce<number[]>((acc, line, index) => {
  acc.push(index === 0 ? 0 : acc[index - 1] + VOICE[index - 1].frames)
  return acc
}, [])

export const TAIL = 12
export const TOTAL_FRAMES = START[START.length - 1] + VOICE[VOICE.length - 1].frames + TAIL

// "mesa olmadan" 1–3-cü cümlələr, "mesa ilə" 4–7, sonda brend kartı.
export const SWITCH_AT = START[3]
export const END_CARD_AT = START[7]

export const C = {
  forest: '#1d2a24',
  forestSoft: '#293a30',
  paper: '#f5f5f1',
  card: '#fbfbf8',
  lime: '#d9e2bf',
  coral: '#db6c49',
  muted: '#858b80',
  line: '#e3e4dc',
  floor: '#eceae3',
  tile: '#e3e0d6',
  wood: '#c8a57a',
  woodDark: '#a9845a',
  green: '#4f6a36',
}
