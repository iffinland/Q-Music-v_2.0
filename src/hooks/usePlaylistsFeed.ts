import { playlistCatalog } from '../services/catalog';
import { useCatalogFeed, usePlaylistCatalog } from './useCatalog';
const reload = () => void playlistCatalog.reload();
export const usePlaylistsFeed = (limit = 24, publisher?: string) => {
  const { items, ...rest } = useCatalogFeed(
    usePlaylistCatalog(),
    limit,
    publisher
  );
  return { playlists: items, ...rest, retry: reload, refresh: reload };
};
