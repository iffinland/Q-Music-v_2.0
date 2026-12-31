import { createCatalog } from '../src/services/catalog';
import { shuffleSongs } from '../src/services/shuffle';
import { searchQdnResources } from '../src/services/qdn';
import { delay } from '../src/services/qdnRequests';
import { loadDetails } from '../src/services/resourceDetails';
import { mapSongResource } from '../src/services/songs';
import type { SongSummary } from '../src/types/media';
import { SONG_PREFIXES } from '../src/utils/mediaOrigin';
import { readFavorites } from './favorites';

export const SOURCES = ['latest', 'shuffle', 'favorites'] as const;
export type Source = (typeof SOURCES)[number];
const LATEST = 30;
const SHUFFLED = 100;

const latestSongs = async (): Promise<SongSummary[]> => {
  const pages = await Promise.allSettled(
    SONG_PREFIXES.map((identifier) =>
      searchQdnResources(
        {
          mode: 'ALL',
          service: 'AUDIO',
          identifier,
          prefix: true,
          limit: LATEST,
          reverse: true,
          includeMetadata: true,
          includeStatus: false,
          excludeBlocked: true,
        },
        { fresh: true }
      )
    )
  );
  if (pages.every((page) => page.status === 'rejected'))
    throw (pages[0] as PromiseRejectedResult).reason;
  const rows = pages
    .flatMap((page) => (page.status === 'fulfilled' ? page.value : []))
    .filter((row) => mapSongResource(row))
    .sort((a, b) => (b.created || 0) - (a.created || 0))
    .slice(0, LATEST);
  // Titles missing from the index: use those that arrive soon. The others are
  // read again when their turn to play comes.
  await Promise.race([
    Promise.all(
      rows.map((row) => loadDetails('AUDIO', row, { priority: 'background' }))
    ),
    delay(2_500),
  ]);
  return rows
    .map(mapSongResource)
    .filter((song): song is SongSummary => Boolean(song));
};

const allSongs = createCatalog('AUDIO', SONG_PREFIXES, mapSongResource, {
  readDetails: false,
});

export const loadSource = async (source: Source): Promise<SongSummary[]> => {
  if (source === 'latest') return latestSongs();
  if (source === 'shuffle') {
    const { items, error } = await allSongs.settled();
    if (!items.length && error) throw new Error(error);
    return shuffleSongs(items).slice(0, SHUFFLED);
  }
  const favorites = readFavorites();
  if (!favorites)
    throw new Error('Open Q-Music once to choose your Library, then retry.');
  return favorites;
};
