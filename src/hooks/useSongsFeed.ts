import { songCatalog } from '../services/catalog';
import { useCatalogFeed, useSongCatalog } from './useCatalog';
const reload = () => void songCatalog.reload();
export const useSongsFeed = (limit = 24, publisher?: string) => {
  const { items, ...rest } = useCatalogFeed(useSongCatalog(), limit, publisher);
  return { songs: items, ...rest, retry: reload, refresh: reload };
};
