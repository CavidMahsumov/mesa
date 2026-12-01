import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { useEffect, useRef, useState } from 'react'
import { apiBaseUrl, currentAccessToken } from '../auth/authApi'
import type { ReservationDue } from '../reservations/reservationsApi'

// Mətbəx qrupuna qoşulur və "OrdersChanged" siqnalı gələndə onOrdersChanged çağırılır.
// onReservationDue — rezervin yeməkləri elə indi mətbəxə düşdü.
export function useOrdersHub(token: string | undefined, onOrdersChanged: () => void, onReservationDue?: (due: ReservationDue) => void) {
  const [liveToken, setLiveToken] = useState<string | null>(null)
  const callbackRef = useRef(onOrdersChanged)
  const dueRef = useRef(onReservationDue)

  useEffect(() => { callbackRef.current = onOrdersChanged }, [onOrdersChanged])
  useEffect(() => { dueRef.current = onReservationDue }, [onReservationDue])

  useEffect(() => {
    if (!token) return
    let disposed = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    const connection = new HubConnectionBuilder()
      .withUrl(`${apiBaseUrl}/hubs/orders`, { accessTokenFactory: () => currentAccessToken(token) })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.None)
      .build()

    connection.on('OrdersChanged', () => callbackRef.current())
    connection.on('ReservationDue', (due: ReservationDue) => dueRef.current?.(due))
    connection.onreconnecting(() => setLiveToken(null))
    connection.onreconnected(() => { setLiveToken(token); callbackRef.current() })
    connection.onclose(() => setLiveToken(null))

    const start = async () => {
      try {
        await connection.start()
        if (disposed) return
        setLiveToken(token)
        callbackRef.current()
      } catch {
        if (!disposed) retryTimer = setTimeout(() => void start(), 5000)
      }
    }
    void start()

    return () => {
      disposed = true
      if (retryTimer) clearTimeout(retryTimer)
      void connection.stop()
    }
  }, [token])

  return Boolean(token) && liveToken === token
}
