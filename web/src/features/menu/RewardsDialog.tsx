import { useState, type FormEvent } from 'react'
import { Button } from '@mui/material'
import type { MenuCategory, MenuItem } from '../auth/authTypes'

const MAX_POINTS = 100000

type RewardsDialogProps = {
  items: MenuItem[]
  categories: MenuCategory[]
  busy: boolean
  onSave: (changes: { menuItemId: string; points: number | null }[]) => void
  onClose: () => void
}

// Bütün yeməklərin bal qiyməti bir pəncərədə. Boş xana — yemək balla alınmır.
export default function RewardsDialog({ items, categories, busy, onSave, onClose }: RewardsDialogProps) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((item) => [item.id, item.rewardPoints ? String(item.rewardPoints) : ''])))
  const [search, setSearch] = useState('')
  const [rawRate, setRawRate] = useState('10')

  const pointsOf = (id: string) => (values[id] ?? '') === '' ? null : Number(values[id])
  const isBad = (id: string) => { const points = pointsOf(id); return points !== null && (points < 1 || points > MAX_POINTS) }
  const changed = items.filter((item) => pointsOf(item.id) !== (item.rewardPoints ?? null))
  const badCount = items.filter((item) => isBad(item.id)).length

  const query = search.trim().toLocaleLowerCase('az')
  const visible = items.filter((item) => !query || item.name.toLocaleLowerCase('az').includes(query))
  const groups = [...categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({ id: category.id, name: category.name, items: visible.filter((item) => item.menuCategoryId === category.id) }))
    .filter((group) => group.items.length > 0)

  const rate = Number(rawRate.replace(',', '.'))
  // Görünən bütün xanalar qiymətə görə dolur; sonra istədiyini əl ilə dəyişmək olar.
  const fillByPrice = () => setValues((current) => ({
    ...current,
    ...Object.fromEntries(visible.filter((item) => item.price > 0).map((item) => [item.id, String(Math.max(1, Math.round(item.price * rate)))])),
  }))
  const clearVisible = () => setValues((current) => ({ ...current, ...Object.fromEntries(visible.map((item) => [item.id, ''])) }))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || badCount > 0 || changed.length === 0) return
    onSave(changed.map((item) => ({ menuItemId: item.id, points: pointsOf(item.id) })))
  }

  return (
    <form className="rwd" onSubmit={submit}>
      <header>
        <h2>Yeməklərin balları</h2>
        <p>Müştəri yeməyi neçə bala pulsuz ala bilər? Xananı boş saxlasan, yemək yalnız pulla satılır.</p>
        <div className="rwd-tools">
          <input className="rwd-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Yemək axtar" aria-label="Yemək axtar" />
          <span>1 ₼ =</span>
          <input className="rwd-rate" inputMode="decimal" value={rawRate} onChange={(event) => setRawRate(event.target.value)} aria-label="Bir manata neçə bal" />
          <span>bal</span>
          <button type="button" onClick={fillByPrice} disabled={!(rate > 0)}>Qiymətə görə doldur</button>
          <button type="button" onClick={clearVisible}>Hamısını boşalt</button>
        </div>
      </header>

      <div className="rwd-list">
        {groups.length === 0 ? <p className="rwd-empty">Uyğun yemək tapılmadı.</p> : groups.map((group) => (
          <section key={group.id}>
            <h3>{group.name.toLocaleUpperCase('az')}</h3>
            {group.items.map((item) => (
              <div key={item.id} className={`rwd-row ${pointsOf(item.id) !== (item.rewardPoints ?? null) ? 'rwd-row-changed' : ''} ${isBad(item.id) ? 'rwd-row-bad' : ''}`}>
                <b>{item.name}</b>
                <span>{item.price.toFixed(2)} ₼</span>
                <label>
                  <input
                    inputMode="numeric"
                    value={values[item.id] ?? ''}
                    placeholder="—"
                    onChange={(event) => setValues({ ...values, [item.id]: event.target.value.replace(/\D/g, '').slice(0, 6) })}
                    aria-label={`${item.name} bal qiyməti`}
                  />
                  bal
                </label>
              </div>
            ))}
          </section>
        ))}
      </div>

      <footer>
        {badCount > 0
          ? <span className="rwd-error">Bal 1 ilə {MAX_POINTS} arasında olmalıdır.</span>
          : <span>{changed.length > 0 ? `${changed.length} yemək dəyişib` : 'Dəyişiklik yoxdur'}</span>}
        <Button onClick={onClose} disabled={busy}>Bağla</Button>
        <Button type="submit" className="menu-primary-button" variant="contained" disabled={busy || badCount > 0 || changed.length === 0}>{busy ? 'Saxlanır…' : 'Yadda saxla'}</Button>
      </footer>
    </form>
  )
}
