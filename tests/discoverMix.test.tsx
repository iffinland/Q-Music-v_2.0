import React from 'react';
import { cleanup, render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discoverMix } from '../src/services/discoverMix';
import { shuffleSongs } from '../src/services/shuffle';
import { DiscoverPage } from '../src/pages/DiscoverPage';
import type { SongSummary } from '../src/types/media';
import { songCatalog } from './helpers/fakeCatalog';
const m = vi.hoisted(() => ({
  play: vi.fn(),
  recent: vi.fn(),
}));
vi.mock('../src/services/catalog', () => import('./helpers/fakeCatalog'));
vi.mock('../src/hooks/useMiniPlayer', () => ({
  useMiniPlayer: () => ({ playQueue: m.play }),
}));
vi.mock('../src/hooks/useLibrary', () => ({
  useLibrary: () => ({ addRecentSong: m.recent }),
}));
vi.mock('../src/components/common/ArtworkThumb', () => ({
  ArtworkThumb: () => null,
}));
const song = (id: string, created = 100): SongSummary => ({
  id,
  created,
  title: id,
  identifier: `enjoymusic_song_${id}`,
  artist: 'Artist',
  publisher: 'Publisher',
  service: 'AUDIO',
  mediaType: 'SONG',
});
beforeEach(() => {
  vi.clearAllMocks();
  songCatalog.set([]);
  songCatalog.settled.mockImplementation(async () => songCatalog.getSnapshot());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
describe('discovery from the whole song list', () => {
  it('picks up to 20 different songs and leaves the list unchanged', async () => {
    const all = Array.from({ length: 500 }, (_, i) => song(`s${i}`, i));
    songCatalog.set(all);
    const result = await discoverMix({}, () => 0.5);
    expect(new Set(result.items.map((item) => item.id)).size).toBe(20);
    expect(result.partial).toBe(false);
    expect(all[0].id).toBe('s0');
    expect(shuffleSongs([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
  });
  it('excludes the previous mix and handles an empty list', async () => {
    songCatalog.set([song('excluded'), song('new')]);
    const result = await discoverMix({ exclude: ['excluded'] });
    expect(result.items.map((item) => item.id)).toEqual(['new']);
    songCatalog.set([]);
    expect((await discoverMix()).items).toEqual([]);
  });
  it('uses the songs of a partly loaded list, but reports when there are none', async () => {
    songCatalog.set([song('found')], { error: 'Offline', complete: false });
    expect(await discoverMix()).toMatchObject({
      items: [{ id: 'found' }],
      partial: true,
    });
    songCatalog.set([], { error: 'Offline', complete: false });
    await expect(discoverMix()).rejects.toThrow('Offline');
  });
});
describe('Discover Mix preview and playback', () => {
  it('does no work until requested and only replaces playback after an explicit Play action', async () => {
    const user = userEvent.setup();
    songCatalog.set([song('Found song')]);
    render(
      <MemoryRouter>
        <DiscoverPage />
      </MemoryRouter>
    );
    expect(songCatalog.settled).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Find a mix' }));
    await screen.findByRole('button', { name: 'Play mix' });
    expect(m.play).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Play mix' }));
    expect(m.play.mock.calls[0][0][0]).toMatchObject({
      title: 'Found song',
      publisher: 'Publisher',
    });
    expect(m.recent).toHaveBeenCalledWith(song('Found song'));
    songCatalog.set([], { error: 'Offline', complete: false });
    await user.click(screen.getByRole('button', { name: 'Find another mix' }));
    await screen.findByText('Offline');
    expect(screen.getByRole('button', { name: 'Play mix' })).toBeTruthy();
    expect(m.play).toHaveBeenCalledOnce();
  });
  it('keeps the old preview when another mix contains only duplicates', async () => {
    const user = userEvent.setup();
    songCatalog.set([song('Same song')]);
    render(
      <MemoryRouter>
        <DiscoverPage />
      </MemoryRouter>
    );
    await user.click(screen.getByRole('button', { name: 'Find a mix' }));
    await screen.findByRole('button', { name: 'Play mix' });
    await user.click(screen.getByRole('button', { name: 'Find another mix' }));
    await screen.findByText(/No different songs found/);
    expect(screen.getByRole('button', { name: 'Play mix' })).toBeTruthy();
    expect(m.play).not.toHaveBeenCalled();
  });
  it('has a retryable deadline and cancels when leaving the page', async () => {
    vi.useFakeTimers();
    songCatalog.settled.mockImplementation(
      (signal) =>
        new Promise((_, reject) =>
          signal?.addEventListener('abort', () =>
            reject(new DOMException('Cancelled', 'AbortError'))
          )
        )
    );
    const view = render(
      <MemoryRouter>
        <DiscoverPage />
      </MemoryRouter>
    );
    await act(async () => {
      screen.getByRole('button', { name: 'Find a mix' }).click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_001);
    });
    expect(screen.getByText(/Finding music took too long/)).toBeTruthy();
    expect(m.play).not.toHaveBeenCalled();
    await act(async () => {
      screen.getByRole('button', { name: 'Find a mix' }).click();
    });
    const signal = songCatalog.settled.mock.calls[1][0]!;
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(m.play).not.toHaveBeenCalled();
  });
});
