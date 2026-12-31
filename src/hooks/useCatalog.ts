import { useMemo, useSyncExternalStore } from 'react';
import { playlistCatalog, songCatalog } from '../services/catalog';

export const useSongCatalog = () =>
  useSyncExternalStore(songCatalog.subscribe, songCatalog.getSnapshot);
export const usePlaylistCatalog = () =>
  useSyncExternalStore(playlistCatalog.subscribe, playlistCatalog.getSnapshot);

interface FeedSource<T> {
  items: T[];
  isLoading: boolean;
  complete: boolean;
  error: string | null;
}
/** The newest `limit` items, of one publisher when a name is given. */
export const useCatalogFeed = <T extends { publisher: string }>(
  { items, isLoading, complete, error }: FeedSource<T>,
  limit: number,
  publisher?: string
) => {
  const matching = useMemo(() => {
    if (publisher === undefined) return items;
    const name = publisher.trim().toLowerCase();
    return name
      ? items.filter((item) => item.publisher.toLowerCase() === name)
      : [];
  }, [items, publisher]);
  const visible = useMemo(() => matching.slice(0, limit), [matching, limit]);
  const wanted = publisher === undefined || Boolean(publisher.trim());
  return {
    items: visible,
    isLoading: wanted && isLoading && visible.length < limit,
    error: wanted ? error : null,
    hasMore: wanted && (matching.length > limit || (isLoading && !complete)),
  };
};
