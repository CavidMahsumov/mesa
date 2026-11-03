import { apiRequest } from '@/lib/api';

export type MenuCategory = {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type MenuItem = {
  id: string;
  menuCategoryId: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
};

export async function getMenu(token: string) {
  const [categories, items] = await Promise.all([
    apiRequest<MenuCategory[]>('/api/menu-categories', token),
    apiRequest<MenuItem[]>('/api/menu-items', token),
  ]);

  return {
    categories: categories.filter((category) => category.isActive),
    items,
  };
}