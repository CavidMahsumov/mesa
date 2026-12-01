import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Müştərinin son oxutduğu masa — əsas ekranda "Sifarişim" kartı göstərmək üçün.
const KEY = 'mesa-customer-table';
// Bir restoran ziyarəti adətən bir neçə saat çəkir; köhnə masa ekranda qalmasın.
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export type CurrentTable = { qrToken: string; tableNumber: number; restaurantName: string; savedAt: number };

export async function saveCurrentTable(table: Omit<CurrentTable, 'savedAt'>) {
  const value = JSON.stringify({ ...table, savedAt: Date.now() });
  if (Platform.OS === 'web') localStorage.setItem(KEY, value);
  else await SecureStore.setItemAsync(KEY, value);
}

export async function readCurrentTable(): Promise<CurrentTable | null> {
  const value = Platform.OS === 'web' ? localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  if (!value) return null;
  try {
    const table = JSON.parse(value) as CurrentTable;
    return Date.now() - table.savedAt < MAX_AGE_MS ? table : null;
  } catch {
    return null;
  }
}

export async function clearCurrentTable() {
  if (Platform.OS === 'web') localStorage.removeItem(KEY);
  else await SecureStore.deleteItemAsync(KEY);
}
