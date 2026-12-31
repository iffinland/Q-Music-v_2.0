import { playlistCatalog, songCatalog } from '../services/catalog';
import { usePlaylistCatalog, useSongCatalog } from './useCatalog';

const reload = () => {
  void songCatalog.reload();
  void playlistCatalog.reload();
};
/** Every song and playlist known to the node, for all result categories. */
export const useSearchIndex = () => {
  const songs = useSongCatalog();
  const playlists = usePlaylistCatalog();
  return {
    songs: songs.items,
    playlists: playlists.items,
    isLoading: songs.isLoading || playlists.isLoading,
    complete: songs.complete && playlists.complete,
    errors: [
      songs.error && `Songs: ${songs.error}`,
      playlists.error && `Playlists: ${playlists.error}`,
    ].filter((value): value is string => Boolean(value)),
    refresh: reload,
  };
};
