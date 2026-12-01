import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CssBaseline } from '@mui/material'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import App from './App.tsx'
import AppZoom from './AppZoom.tsx'
import QrCodesPage from './features/tables/QrCodesPage.tsx'
import RegisterPage from './features/restaurant/RegisterPage.tsx'
import RestaurantPage from './features/restaurant/RestaurantPage.tsx'
import LoginPage from './features/auth/LoginPage.tsx'
import ProtectedRoute from './features/auth/ProtectedRoute.tsx'
import DashboardPage from './features/auth/DashboardPage.tsx'
import MenuManagementRoute from './features/menu/MenuManagementRoute.tsx'
import KitchenRoute from './features/kitchen/KitchenRoute.tsx'
import OrdersRoute from './features/orders/OrdersRoute.tsx'
import StockRoute from './features/stock/StockRoute.tsx'
import TeamRoute from './features/team/TeamRoute.tsx'
import ReservationsRoute from './features/reservations/ReservationsRoute.tsx'
import ReportsRoute from './features/reports/ReportsRoute.tsx'
import './index.css'

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <CssBaseline />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<App />} />
          <Route element={<AppZoom />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/menu" element={<MenuManagementRoute />} />
              <Route path="/kitchen" element={<KitchenRoute />} />
              <Route path="/orders" element={<OrdersRoute />} />
              <Route path="/reservations" element={<ReservationsRoute />} />
              <Route path="/restaurant" element={<RestaurantPage />} />
              <Route path="/stock" element={<StockRoute />} />
              <Route path="/team" element={<TeamRoute />} />
              <Route path="/reports" element={<ReportsRoute />} />
              <Route path="/qr-codes" element={<QrCodesPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
