import { authorizedRequest } from '../auth/authApi'

// Backend enum-ları rəqəm kimi göndərir.
export const Unit = { Piece: 1, Gram: 2, Kilogram: 3, Milliliter: 4, Liter: 5 } as const
export type UnitValue = (typeof Unit)[keyof typeof Unit]

export const UNIT_LABELS: Record<UnitValue, { short: string; long: string }> = {
  1: { short: 'ədəd', long: 'Ədəd' },
  2: { short: 'q', long: 'Qram' },
  3: { short: 'kq', long: 'Kiloqram' },
  4: { short: 'ml', long: 'Millilitr' },
  5: { short: 'l', long: 'Litr' },
}

export const MovementType = { Restock: 1, Adjustment: 2, Consumed: 3, Waste: 4, Returned: 5 } as const
export type MovementTypeValue = (typeof MovementType)[keyof typeof MovementType]

export const MOVEMENT_LABELS: Record<MovementTypeValue, string> = {
  1: 'Mədaxil',
  2: 'Sayım düzəlişi',
  3: 'Sifarişə sərf',
  4: 'Silinmə / itki',
  5: 'Ləğvdən qayıdış',
}

export type Ingredient = {
  id: string
  name: string
  unit: UnitValue
  currentQuantity: number
  minimumQuantity: number
  isActive: boolean
}

export type IngredientWrite = { name: string; unit: UnitValue; minimumQuantity: number }

export type StockMovement = {
  id: string
  type: MovementTypeValue
  quantityChange: number
  note: string | null
  createdByName: string | null
  createdAt: string
}

export type RecipeRow = { menuItemId: string; ingredientId: string; quantityRequired: number }

export const getIngredients = (token: string) =>
  authorizedRequest<Ingredient[]>(token, '/api/ingredients')

export const createIngredient = (token: string, request: IngredientWrite) =>
  authorizedRequest<Ingredient>(token, '/api/ingredients', 'POST', request)

export const updateIngredient = (token: string, id: string, request: IngredientWrite) =>
  authorizedRequest<Ingredient>(token, `/api/ingredients/${id}`, 'PUT', request)

export const setIngredientActive = (token: string, id: string, isActive: boolean) =>
  authorizedRequest<Ingredient>(token, `/api/ingredients/${id}/active`, 'PUT', { isActive })

export const restockIngredient = (token: string, id: string, quantity: number, note: string | null) =>
  authorizedRequest<Ingredient>(token, `/api/ingredients/${id}/restock`, 'POST', { quantity, note })

export const countIngredient = (token: string, id: string, actualQuantity: number, note: string | null) =>
  authorizedRequest<Ingredient>(token, `/api/ingredients/${id}/count`, 'POST', { actualQuantity, note })

export const wasteIngredient = (token: string, id: string, quantity: number, note: string | null) =>
  authorizedRequest<Ingredient>(token, `/api/ingredients/${id}/waste`, 'POST', { quantity, note })

export const getMovements = (token: string, id: string) =>
  authorizedRequest<StockMovement[]>(token, `/api/ingredients/${id}/movements?take=60`)

export const getStockControl = async (token: string) =>
  (await authorizedRequest<{ enabled: boolean }>(token, '/api/stock-control/setting')).enabled

export const setStockControl = async (token: string, enabled: boolean) =>
  (await authorizedRequest<{ enabled: boolean }>(token, '/api/stock-control/setting', 'PATCH', { enabled })).enabled

export const getRecipes = (token: string) =>
  authorizedRequest<RecipeRow[]>(token, '/api/stock-control/recipes')

export const saveRecipe = (token: string, menuItemId: string, ingredients: { ingredientId: string; quantityRequired: number }[]) =>
  authorizedRequest<void>(token, `/api/stock-control/menu-items/${menuItemId}/recipe`, 'PUT', { ingredients })

export const clearRecipe = (token: string, menuItemId: string) =>
  authorizedRequest<void>(token, `/api/stock-control/menu-items/${menuItemId}/recipe`, 'DELETE')

// Domen mesajlarını admin üçün Azərbaycan dilinə çeviririk.
const KNOWN: [string, string][] = [
  ['already exists', 'Bu adda inqrediyent artıq var.'],
  ['only be changed when the stock is empty', 'Ölçü vahidini yalnız anbar boş olanda dəyişmək olar — əvvəl sayımla 0 et.'],
  ['cannot be negative', 'Anbarda bu qədər məhsul yoxdur — miqdar mənfiyə düşə bilməz.'],
  ['must be greater than zero', 'Miqdar 0-dan böyük olmalıdır.'],
  ['unique ingredients with positive quantities', 'Reseptdə hər inqrediyent bir dəfə olmalı və miqdar müsbət olmalıdır.'],
  ['missing or inactive', 'Reseptdəki inqrediyentlərdən biri deaktivdir və ya silinib.'],
]

export function stockErrorMessage(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  return KNOWN.find(([fragment]) => message.includes(fragment))?.[1] ?? fallback
}
