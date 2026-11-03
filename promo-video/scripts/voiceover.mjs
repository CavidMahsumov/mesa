// Azərbaycan dilində səs: Microsoft Edge neyron səsi (az-AZ). Hər cümlə ayrıca fayl — səhnələr ona görə vaxtlanır.
// İşə salmaq: node scripts/voiceover.mjs
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'
import { mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const VOICE = process.env.VOICE ?? 'az-AZ-BanuNeural'
const OUT_DIR = join(process.cwd(), 'public', 'voice')

export const LINES = [
  ['01', 'Müştəri ofisiantı çağırır, amma ofisiant görmür.'],
  ['02', 'Ofisiant sifarişi kağıza yazıb mətbəxə qaçır.'],
  ['03', 'Yemək hazırdır, amma masaya gəlmir, soyuyur.'],
  ['04', 'Mesa ilə sifariş telefondan bir toxunuşla gedir!'],
  ['05', 'Mətbəx və bar sifarişi dərhal ekranda görür.'],
  ['06', 'Yemək hazır olan kimi ofisiantın telefonu titrəyir.'],
  ['07', 'Hesab bir toxunuşla bağlanır, bütün satış gözünüzün önündədir.'],
  ['08', 'Mesa! Restoranınız üçün ağıllı sistem. Tezliklə!'],
]

mkdirSync(OUT_DIR, { recursive: true })
const tts = new MsEdgeTTS()
await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)

for (const [id, text] of LINES) {
  const tmp = join(OUT_DIR, `tmp-${id}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const { audioFilePath } = await tts.toFile(tmp, text, { rate: process.env.RATE ?? '+10%', pitch: process.env.PITCH ?? '+6%', volume: '+0%' })
  renameSync(audioFilePath, join(OUT_DIR, `${id}.mp3`))
  rmSync(tmp, { recursive: true, force: true })
  console.log(id, text)
}
tts.close()
