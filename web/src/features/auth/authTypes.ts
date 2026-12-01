export type LoginRequest = {
  restaurantCode: string
  email: string
  password: string
}

export type LoginResponse = {
  accessToken: string
  expiresAt: string
  userId: string
  fullName: string
  email: string
  roles: string[]
  // Köhnə sessiyalarda olmaya bilər — onda 401-də yenidən giriş tələb olunur.
  refreshToken?: string
  refreshTokenExpiresAt?: string
}

export type CurrentUser = {
  userId: string
  tenantId: string
  // Köhnə backend göndərməyə bilər.
  restaurantName?: string | null
  fullName: string | null
  email: string | null
  roles: string[]
  // Hazırlanma yeri: null — əsas Mətbəx. Köhnə backend bu sahələri göndərməyə bilər.
  stationId?: string | null
  stationName?: string | null
  stationIcon?: string | null
}

export type RestaurantTable = {
  id: string
  number: number
  capacity: number
  positionX: number
  positionY: number
  isActive: boolean
  // Masada açıq hesab varsa doldurulur; boş masada null / 0.
  currentWaiterId?: string | null
  currentWaiterName?: string | null
  openOrderTotal?: number | null
  openedAt?: string | null
  cookingItemCount?: number
  // Müştərinin özü QR ilə sifariş etdiyi yeməklər.
  customerItemCount?: number
  // Masadakı QR kodun açarı; köhnə backend göndərməyə bilər.
  qrToken?: string | null
}

export type TableWriteRequest = Pick<RestaurantTable, 'number' | 'capacity' | 'positionX' | 'positionY'>

export type MenuCategory = {
  id: string
  name: string
  description: string | null
  sortOrder: number
  isActive: boolean
  // null — sifarişlər əsas Mətbəxə gedir.
  stationId?: string | null
}

export type MenuItem = {
  id: string
  menuCategoryId: string
  name: string
  description: string | null
  price: number
  imageUrl: string | null
  isAvailable: boolean
  // Balla alınan yemək: neçə bal; null — yalnız pulla.
  rewardPoints?: number | null
  // null — kateqoriyanın hazırlanma yeri götürülür.
  stationId?: string | null
}

export type MenuCategoryWriteRequest = {
  name: string
  sortOrder: number
  description: string | null
  stationId: string | null
}

export type MenuItemWriteRequest = {
  menuCategoryId: string
  name: string
  price: number
  description: string | null
  imageUrl: string | null
  stationId: string | null
}
