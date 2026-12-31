import { normalizeLibrary } from '../src/services/library/model';
import {
  ACTIVE_LIBRARY_KEY,
  LIBRARY_PREFIX,
} from '../src/services/library/store';
import type { SongSummary } from '../src/types/media';

/**
 * Favorite songs saved by Q-Music on this device; the widget only reads them.
 * Null when several accounts have a library here and Q-Music has not said yet
 * which one is in use.
 */
export const readFavorites = (): SongSummary[] | null => {
  const read = (key: string) => {
    const saved = localStorage.getItem(LIBRARY_PREFIX + key);
    if (!saved) return [];
    try {
      return normalizeLibrary(JSON.parse(saved).data).favoriteSongs;
    } catch {
      throw new Error('Your saved Library could not be read on this device.');
    }
  };
  const active = localStorage.getItem(ACTIVE_LIBRARY_KEY);
  if (active) return read(active);
  const accounts = Object.keys(localStorage)
    .filter((key) => key.startsWith(`${LIBRARY_PREFIX}account:`))
    .map((key) => key.slice(LIBRARY_PREFIX.length));
  if (accounts.length > 1) return null;
  return read(accounts[0] ?? 'guest');
};
