import type { SongSummary } from '../types/media';
import { songCatalog } from './catalog';
import { shuffleSongs } from './shuffle';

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
