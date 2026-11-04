import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'

// Giriş və admin səhifələrini (dialoqlar daxil) bütövlükdə böyüdür; ölçünü index.css-dəki --app-zoom təyin edir.
// Landing səhifəsi bu marşrutdan kənardadır və öz ölçüsündə qalır.
export default function AppZoom() {
  useEffect(() => {
    document.documentElement.classList.add('app-zoom')
    return () => document.documentElement.classList.remove('app-zoom')
  }, [])

  return <Outlet />
}
