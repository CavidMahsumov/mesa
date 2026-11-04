import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { useEffect, useRef, useState } from 'react'
import { apiBaseUrl, currentAccessToken } from '../auth/authApi'

// Mətbəx qrupuna qoşulur və "OrdersChanged" siqnalı gələndə onOrdersChanged çağırılır.
export function useOrdersHub(token: string | undefined, onOrdersChanged: () => void) {
  const [liveToken, setLiveToken] = useState<string | null>(null)
  const callbackRef = useRef(onOrdersChanged)

  useEffect(() => { callbackRef.current = onOrdersChanged }, [onOrdersChanged])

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
