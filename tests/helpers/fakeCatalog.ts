import { vi } from 'vitest';
import type { PlaylistSummary, SongSummary } from '../../src/types/media';

const fake = <T extends { publisher: string; identifier: string }>() => {
  const empty = {
    items: [] as T[],
    isLoading: false,
    complete: true,
    error: null as string | null,
  };
  let snapshot = empty;
  const listeners = new Set<() => void>();
  return {
    set: (items: T[], changes: Partial<typeof empty> = {}) => {
      snapshot = { ...empty, ...changes, items };
      listeners.forEach((listener) => listener());
    },
    getSnapshot: () => snapshot,
    subscribe: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    reload: vi.fn(async () => undefined),
    settled: vi.fn(async (signal?: AbortSignal) => {
      signal?.throwIfAborted();
      return snapshot;
    }),
    find: (publisher: string, identifier: string) =>
      snapshot.items.find(
        (item) => item.publisher === publisher && item.identifier === identifier
      ) ?? null,
  };
};
/** Stands in for src/services/catalog: the lists are set by the test. */
export const songCatalog = fake<SongSummary>();
export const playlistCatalog = fake<PlaylistSummary>();
