import type {
  PlaylistSummary,
  QdnSearchResource,
  SongSummary,
} from '../types/media';
import { subscribeToMediaRefresh } from '../utils/mediaEvents';
import { mediaKey } from '../utils/mediaIdentity';
import { PLAYLIST_PREFIXES, SONG_PREFIXES } from '../utils/mediaOrigin';
import { mapPlaylistSummary } from './playlists';
import { searchQdnResources } from './qdn';
import { requestError, withAbort } from './qdnRequests';
import {
  loadDetails,
  loadShippedDetails,
  mayReadDetails,
} from './resourceDetails';
import { mapSongResource } from './songs';

// One list of all songs and one of all playlists, shared by every view. A node
// returns 1000 rows about as fast as 100, so the whole index takes a few reads
// and searching, filtering and paging then need no more requests.
const FIRST_ROWS = 100;
const PAGE_ROWS = 1_000;
const FRESH_FOR_MS = 10 * 60_000;
const PAGE_TIMEOUT_MS = 30_000;
const DETAIL_READERS = 2;

export interface CatalogSnapshot<T> {
  /** Newest first. */
  items: T[];
  isLoading: boolean;
  /** Every known source was read to its end. */
  complete: boolean;
  error: string | null;
}
interface CatalogItem {
  id: string;
  created?: number;
  updated?: number;
}
interface Row<T> {
  resource: QdnSearchResource;
  item: T | null;
}

export const createCatalog = <T extends CatalogItem>(
  service: 'AUDIO' | 'PLAYLIST',
  prefixes: readonly string[],
  map: (resource: QdnSearchResource) => T | null,
  { readDetails = true } = {}
) => {
  let rows = new Map<string, Row<T>>();
  let snapshot: CatalogSnapshot<T> = {
    items: [],
    isLoading: true,
    complete: false,
    error: null,
  };
  let running: Promise<void> | null = null;
  let loadedAt = 0;
  let generation = 0;
  let publishTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const publish = (changes: Partial<CatalogSnapshot<T>> = {}) => {
    clearTimeout(publishTimer);
    publishTimer = undefined;
    const items: T[] = [];
    for (const row of rows.values()) if (row.item) items.push(row.item);
    items.sort((a, b) => (b.created || 0) - (a.created || 0));
    snapshot = { ...snapshot, ...changes, items };
    listeners.forEach((listener) => listener());
  };

  const readSource = async (
    prefix: string,
    add: (page: QdnSearchResource[]) => void
  ) => {
    let offset = 0;
    while (true) {
      const limit = offset ? PAGE_ROWS : FIRST_ROWS;
      // A node that never answers must not leave the views loading for ever.
      const deadline = new AbortController();
      const timer = setTimeout(() => deadline.abort(), PAGE_TIMEOUT_MS);
      const page = await searchQdnResources(
        {
          mode: 'ALL',
          service,
          identifier: prefix,
          prefix: true,
          limit,
          offset,
          reverse: true,
          includeMetadata: true,
          includeStatus: false,
          excludeBlocked: true,
        },
        { fresh: true, signal: deadline.signal }
      )
        .catch((failure) => {
          throw deadline.signal.aborted
            ? new Error('Your node is taking too long to answer. Please retry.')
            : failure;
        })
        .finally(() => clearTimeout(timer));
      add(
        page.filter(
          (row) =>
            row?.name &&
            row.identifier?.startsWith(prefix) &&
            row.identifier.length > prefix.length &&
            (!row.service || row.service === service)
        )
      );
      if (page.length < limit) return;
      offset += page.length;
    }
  };

  // Titles missing from the index are read one by one behind everything else.
  const readMissingDetails = async (run: number) => {
    const waiting = [...rows.values()].filter(
      (row) =>
        mayReadDetails(row.resource) &&
        // A tiny audio file without a title is a removed song.
        (service === 'PLAYLIST' || (row.resource.size ?? Infinity) > 1024)
    );
    const reader = async () => {
      while (run === generation) {
        const row = waiting.shift();
        if (!row) return;
        const learned = await loadDetails(service, row.resource, {
          priority: 'idle',
        });
        if (!learned || run !== generation) continue;
        row.item = map(row.resource);
        publishTimer ??= setTimeout(() => publish(), 1_000);
      }
    };
    await Promise.all(Array.from({ length: DETAIL_READERS }, reader));
  };

  const load = async (run: number) => {
    // A refresh keeps showing the previous list until the new one is complete.
    const first = !rows.size;
    const next = new Map<string, Row<T>>();
    if (first) rows = next;
    publish({ isLoading: true, error: null });
    const shipped = loadShippedDetails();
    let error: string | null = null;
    await Promise.all(
      prefixes.map(async (prefix) => {
        try {
          await readSource(prefix, (page) => {
            for (const resource of page)
              next.set(
                mediaKey(service, resource.name!, resource.identifier!),
                { resource, item: map(resource) }
              );
            if (first && run === generation) publish();
          });
        } catch (failure) {
          error = requestError(
            failure,
            'Some music could not be loaded. Please retry.'
          );
        }
      })
    );
    await shipped;
    if (run !== generation) return;
    for (const row of next.values()) row.item = map(row.resource);
    // After a partial failure the previous rows are still the better list.
    rows = error && !first ? new Map([...rows, ...next]) : next;
    loadedAt = error ? 0 : Date.now();
    publish({ isLoading: false, complete: !error, error });
    if (readDetails) void readMissingDetails(run);
  };

  const start = () => {
    const run = ++generation;
    const current = load(run).finally(() => {
      if (running === current) running = null;
    });
    running = current;
    return current;
  };
  subscribeToMediaRefresh(() => {
    loadedAt = 0;
    if (listeners.size) void start();
  });

  const catalog = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      if (!running && Date.now() - loadedAt > FRESH_FOR_MS) void start();
      return () => {
        listeners.delete(listener);
      };
    },
    reload: start,
    /** The list when loading has ended, also when a source has failed. */
    settled: async (signal?: AbortSignal) => {
      if (!running && Date.now() - loadedAt > FRESH_FOR_MS) void start();
      while (running) await withAbort(running, signal);
      return snapshot;
    },
    find: (publisher: string, identifier: string) =>
      rows.get(mediaKey(service, publisher, identifier))?.item ?? null,
  };
  return catalog;
};

export const songCatalog = createCatalog<SongSummary>(
  'AUDIO',
  SONG_PREFIXES,
  mapSongResource
);
export const playlistCatalog = createCatalog<PlaylistSummary>(
  'PLAYLIST',
  PLAYLIST_PREFIXES,
  mapPlaylistSummary
);
