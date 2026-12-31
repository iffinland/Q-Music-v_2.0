import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCatalogFeed } from '../src/hooks/useCatalog';
import { createCatalog } from '../src/services/catalog';
import { mapPlaylistSummary } from '../src/services/playlists';
import { getQdnResourceUrl, invalidateQdnCache } from '../src/services/qdn';
import { ReadQueue } from '../src/services/qdnRequests';
import { forgetDetails } from '../src/services/resourceDetails';
import { mapSongResource } from '../src/services/songs';
import type { QdnSearchResource } from '../src/types/media';
import { emitMediaRefresh } from '../src/utils/mediaEvents';
import { PLAYLIST_PREFIXES, SONG_PREFIXES } from '../src/utils/mediaOrigin';

const native = vi.fn();
let resources: QdnSearchResource[];
let metadata: Record<string, unknown>;
const row = (
  identifier: string,
  created: number,
  name = 'Artist',
  title: string | null = identifier
): QdnSearchResource => ({
  identifier,
  name,
  created,
  size: 5000,
  metadata: title ? { title, description: `title=${title};author=Singer` } : {},
});
const searches = () =>
  native.mock.calls
    .map(([p]) => p)
    .filter((p) => p.action === 'SEARCH_QDN_RESOURCES');
const closing: (() => void)[] = [];
const openSongs = () => {
  const catalog = createCatalog('AUDIO', SONG_PREFIXES, mapSongResource);
  closing.push(catalog.subscribe(() => {}));
  return catalog;
};
const openPlaylists = () => {
  const catalog = createCatalog(
    'PLAYLIST',
    PLAYLIST_PREFIXES,
    mapPlaylistSummary
  );
  closing.push(catalog.subscribe(() => {}));
  return catalog;
};
beforeEach(() => {
  invalidateQdnCache(() => true);
  forgetDetails();
  resources = [];
  metadata = {};
  native.mockReset().mockImplementation(async (p) => {
    if (p.action === 'SEARCH_QDN_RESOURCES')
      return resources
        .filter((r) => r.identifier?.startsWith(p.identifier))
        .sort((a, b) => (b.created || 0) - (a.created || 0))
        .slice(p.offset, p.offset + p.limit);
    if (p.action === 'GET_QDN_RESOURCE_METADATA' && metadata[p.identifier])
      return metadata[p.identifier];
    throw { error: 'Resource does not exist' };
  });
  vi.stubGlobal('qortalRequest', native);
  vi.stubGlobal('qortalRequestWithTimeout', native);
});
afterEach(() => {
  closing.splice(0).forEach((close) => close());
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('one shared music list', () => {
  it('reads every source to its end, newest first, whatever is hidden on a page', async () => {
    resources = [
      ...Array.from({ length: 1150 }, (_, i) =>
        row(`${SONG_PREFIXES[0]}${i}`, 10_000 - i)
      ),
      row(`${SONG_PREFIXES[0]}gone`, 10_001, 'Artist', 'deleted'),
      row(`${SONG_PREFIXES[1]}new`, 20_000),
      row(`${SONG_PREFIXES[1]}old`, 1),
    ];
    const { items, complete, error } = await openSongs().settled();
    expect(items).toHaveLength(1152);
    expect(items[0].identifier).toBe('earbump_song_new');
    expect(items.at(-1)?.identifier).toBe('earbump_song_old');
    expect([complete, error]).toEqual([true, null]);
    expect(
      searches()
        .filter((p) => p.identifier === SONG_PREFIXES[0])
        .map((p) => [p.offset, p.limit])
    ).toEqual([
      [0, 100],
      [100, 1000],
      [1100, 1000],
    ]);
  });
  it('keeps equal identifiers of two publishers and refuses foreign rows', async () => {
    const same = `${SONG_PREFIXES[1]}same`;
    native.mockImplementation(async (p) =>
      p.identifier === SONG_PREFIXES[1]
        ? [
            row(same, 3, 'A'),
            row(same, 2, 'B'),
            row('other_song_x', 9),
            row(SONG_PREFIXES[1], 8),
            { ...row(`${SONG_PREFIXES[1]}video`, 7), service: 'VIDEO' },
          ]
        : []
    );
    const { items } = await openSongs().settled();
    expect(items.map((item) => item.publisher)).toEqual(['A', 'B']);
    expect(new Set(items.map((item) => item.id)).size).toBe(2);
  });
  it('is read once for all views, and again after a publish', async () => {
    resources = [row(`${SONG_PREFIXES[0]}one`, 1)];
    const catalog = openSongs();
    await catalog.settled();
    const count = searches().length;
    closing.push(catalog.subscribe(() => {}));
    await catalog.settled();
    expect(searches()).toHaveLength(count);
    resources.push(row(`${SONG_PREFIXES[0]}two`, 2));
    act(() => emitMediaRefresh());
    expect(catalog.getSnapshot().items).toHaveLength(1);
    expect((await catalog.settled()).items).toHaveLength(2);
  });
  it('shows the sources that work, reports the other and recovers on retry', async () => {
    resources = [
      row(`${SONG_PREFIXES[0]}one`, 2),
      row(`${SONG_PREFIXES[1]}two`, 1),
    ];
    const answer = native.getMockImplementation()!;
    native.mockImplementation(async (p) => {
      if (p.identifier === SONG_PREFIXES[1]) throw new Error('Offline');
      return answer(p);
    });
    const catalog = openSongs();
    expect(await catalog.settled()).toMatchObject({
      items: [{ identifier: 'enjoymusic_song_one' }],
      complete: false,
      isLoading: false,
      error: 'Offline',
    });
    native.mockImplementation(answer);
    await catalog.reload();
    expect(catalog.getSnapshot()).toMatchObject({
      complete: true,
      error: null,
    });
    expect(catalog.getSnapshot().items).toHaveLength(2);
    // A later failure does not empty the list.
    native.mockRejectedValue(new Error('Offline'));
    await catalog.reload();
    expect(catalog.getSnapshot().items).toHaveLength(2);
    expect(catalog.getSnapshot().error).toBe('Offline');
  });
  it('stops waiting for a node that does not answer in time', async () => {
    vi.useFakeTimers();
    let finish: (() => void)[] = [];
    native.mockImplementation(
      () => new Promise((resolve) => finish.push(() => resolve([])))
    );
    const catalog = openSongs();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(catalog.getSnapshot().isLoading).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(catalog.getSnapshot().isLoading).toBe(false);
    expect(catalog.getSnapshot().error).toContain('taking too long');
    // Free the shared request queue for the next test.
    const waiting = finish;
    finish = [];
    waiting.forEach((done) => done());
    await vi.advanceTimersByTimeAsync(10);
  });
});

describe('titles that the node does not list', () => {
  it('fills in title and artist after the list is shown', async () => {
    const identifier = `${SONG_PREFIXES[0]}untitled`;
    resources = [row(identifier, 1, 'Uploader', null)];
    metadata[identifier] = {
      title: 'Real title',
      description: 'title=Real title;author=Real Artist',
    };
    const catalog = openSongs();
    expect((await catalog.settled()).items[0]).toMatchObject({
      artist: 'Uploader',
    });
    await waitFor(
      () =>
        expect(catalog.getSnapshot().items[0]).toMatchObject({
          title: 'Real title',
          artist: 'Real Artist',
        }),
      { timeout: 4000 }
    );
  });
  it('shows a small playlist only when its title proves that it was not removed', async () => {
    const kept = `${PLAYLIST_PREFIXES[0]}kept`;
    const removed = `${PLAYLIST_PREFIXES[0]}removed`;
    resources = [
      { ...row(kept, 2, 'A', null), size: 400 },
      { ...row(removed, 1, 'A', null), size: 32 },
    ];
    metadata[kept] = { title: 'Small list' };
    metadata[removed] = { title: 'deleted' };
    const catalog = openPlaylists();
    expect((await catalog.settled()).items).toEqual([]);
    await waitFor(
      () =>
        expect(catalog.getSnapshot().items.map((item) => item.title)).toEqual([
          'Small list',
        ]),
      { timeout: 4000 }
    );
  });
  it('restores a long title that the index has cut', () => {
    const full = 'A very long title that the index cuts at some point, sadly';
    expect(
      mapSongResource({
        ...row(`${SONG_PREFIXES[0]}long`, 1),
        metadata: {
          title: full.slice(0, 40),
          description: `title=${full};author=Singer`,
        },
      })?.title
    ).toBe(full);
  });
});

describe('feeds and reads built on the list', () => {
  const items = ['A', 'B', 'a'].map((publisher, id) => ({ id, publisher }));
  const source = { items, isLoading: false, complete: true, error: null };
  it('limits items and matches a publisher in any letter case', () => {
    const feed = (limit: number, publisher?: string) =>
      renderHook(() => useCatalogFeed(source, limit, publisher)).result.current;
    expect(feed(2)).toMatchObject({ hasMore: true, items: items.slice(0, 2) });
    expect(feed(9, 'A').items.map((item) => item.id)).toEqual([0, 2]);
    expect(feed(9, 'A').hasMore).toBe(false);
  });
  it('shows nothing, not everything, when nobody is signed in', () => {
    const { result } = renderHook(() =>
      useCatalogFeed({ ...source, isLoading: true, error: 'x' }, 9, '')
    );
    expect(result.current).toEqual({
      items: [],
      isLoading: false,
      error: null,
      hasMore: false,
    });
  });
  it('does not let slow title reads hold back anything else', async () => {
    const queue = new ReadQueue();
    const started: string[] = [];
    const never = (name: string) => () => {
      started.push(name);
      return new Promise<void>(() => {});
    };
    for (let i = 0; i < 5; i++)
      void queue.run(never('idle'), { priority: 'idle' });
    for (let i = 0; i < 3; i++) void queue.run(never('normal'));
    void queue.run(never('playback'), { priority: 'playback' });
    await Promise.resolve();
    expect(started.filter((name) => name === 'idle')).toHaveLength(2);
    expect(started.filter((name) => name === 'normal')).toHaveLength(3);
    expect(started).toContain('playback');
  });
  it('asks only once for a cover that does not exist', async () => {
    const read = () => getQdnResourceUrl('THUMBNAIL', 'A', 'enjoymusic_song_x');
    await expect(read()).rejects.toThrow();
    const count = native.mock.calls.length;
    await expect(read()).rejects.toThrow('does not exist');
    expect(native).toHaveBeenCalledTimes(count);
    invalidateQdnCache(() => true);
    await expect(read()).rejects.toThrow();
    expect(native.mock.calls.length).toBeGreaterThan(count);
  });
});
