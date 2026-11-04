import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // API yalnız 5173-dən gələn sorğulara icazə verir (CORS). Port məşğuldursa, Vite səssizcə
    // 5174-ə keçməsin — xəta versin ki, girişin niyə alınmadığı dərhal bilinsin.
    port: 5173,
    strictPort: true,
  },
})
