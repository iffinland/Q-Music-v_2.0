import type { SongSummary } from '../types/media';
import { songCatalog } from './catalog';

export const shuffleSongs = <T>(
  items: readonly T[],
  random = Math.random
): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.max(0, Math.floor(random() * (i + 1))));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

/** Up to 20 songs, each with the same chance, from the whole song list. */
export const discoverMix = async (
  options: { signal?: AbortSignal; exclude?: string[] } = {},
  random = Math.random
): Promise<{ items: SongSummary[]; partial: boolean }> => {
  const { items, error } = await songCatalog.settled(options.signal);
  if (error && !items.length) throw new Error(error);
  const excluded = new Set(options.exclude || []);
  return {
    items: shuffleSongs(
      items.filter((item) => !excluded.has(item.id)),
      random
    ).slice(0, 20),
    partial: Boolean(error),
  };
};
