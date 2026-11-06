import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

// QR-ın içindəki ünvan. Mobil tətbiq "mesa://table/..." linkini tanıyır və masanı seçir.
const tableQrUrl = (qrToken: string) => `mesa://table/${qrToken}`

// QR kodu SVG kimi çəkir — çapda da kəskin qalır.
export function TableQr({ qrToken, size, label }: { qrToken: string; size: number; label: string }) {
  const [svg, setSvg] = useState<{ token: string; markup: string } | null>(null)

  useEffect(() => {
    let active = true
    QRCode.toString(tableQrUrl(qrToken), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#15231e', light: '#ffffff' } })
      .then((markup) => { if (active) setSvg({ token: qrToken, markup }) })
      .catch(() => undefined)
    return () => { active = false }
  }, [qrToken])

  return (
    <span
      className="table-qr"
      role="img"
      aria-label={label}
      style={{ width: size, height: size }}
      // SVG-ni qrcode kitabxanası özü yaradır, istifadəçi mətni içində yoxdur.
      dangerouslySetInnerHTML={svg?.token === qrToken ? { __html: svg.markup } : undefined}
    />
  )
}
