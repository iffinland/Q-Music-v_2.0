import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getDefaultStore } from 'jotai';
import { skinAtom } from '../src/state/appearance';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SongsPage } from '../src/pages/SongsPage';
import { songQueue } from '../src/utils/songQueue';
import type { SongSummary } from '../src/types/media';
import { songCatalog } from './helpers/fakeCatalog';

const mocks = vi.hoisted(() => {
  const base = {
    publisher: 'Alice',
    artist: 'Artist',
    service: 'AUDIO' as const,
    mediaType: 'SONG' as const,
  };
  const first = {
    ...base,
    id: 'first',
    identifier: 'first',
    title: 'First page song',
  };
  const target = {
    ...base,
    id: 'target',
    identifier: 'target',
    title: 'Search target',
  };
  return {
    first,
    target,
    play: vi.fn(),
    recent: vi.fn(),
  };
});
vi.mock('../src/services/catalog', () => import('./helpers/fakeCatalog'));
vi.mock('../src/hooks/useLibrary', () => ({
  useLibrary: () => ({ addRecentSong: mocks.recent }),
}));
vi.mock('../src/hooks/useMiniPlayer', () => ({
  useMiniPlayer: () => ({ playQueue: mocks.play }),
}));
vi.mock('../src/components/common/ArtworkThumb', () => ({
  ArtworkThumb: () => null,
}));
// Load the card design once, outside the time limit of a single test.
beforeAll(async () => {
  await import('../src/components/skins/modern/ModernMediaCard');
}, 60_000);
beforeEach(() => {
  getDefaultStore().set(skinAtom, 'modern');
  songCatalog.set([mocks.first, mocks.target]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const open = async () => {
  render(
    <MemoryRouter>
      <SongsPage />
    </MemoryRouter>
  );
  await screen.findAllByRole('link', { name: /^Details: / }, { timeout: 5000 });
  return userEvent.setup();
};
const titles = () =>
  screen
    .queryAllByRole('link', { name: /^Details: / })
    .map((link) => link.getAttribute('aria-label')?.slice(9));
const letter = (name: string) =>
  screen.getByRole('button', { name, exact: true }) as HTMLButtonElement;

describe('browsing the whole song list', () => {
  it('plays the clicked search result, without falling back to another song', async () => {
    const user = await open();
    await user.type(screen.getByLabelText('Search songs'), 'search TARGET');
    await waitFor(() => expect(titles()).toEqual(['Search target']));
    await user.click(screen.getByRole('button', { name: 'Play', exact: true }));
    const [queue, index] = mocks.play.mock.calls[0];
    expect(queue[index].identifier).toBe('target');
    expect(mocks.recent).toHaveBeenCalledWith(mocks.target);
  });
  it('puts every song under one letter, by artist or by title', async () => {
    const make = (title: string, artist: string): SongSummary => ({
      ...mocks.first,
      id: title,
      identifier: title,
      title,
      artist,
    });
    songCatalog.set([
      make('Zebra', 'Élan'),
      make("'Heroes'", 'édith'),
      make('99 Luftballons', 'Nena'),
      make('Сердце', 'Света'),
    ]);
    const user = await open();
    expect(letter('A').disabled).toBe(true);
    await user.click(letter('E'));
    expect(titles()).toEqual(['Zebra', "'Heroes'"]);
    expect(screen.getByRole('status').textContent).toBe('2 of 4 songs');
    await user.click(letter('Other'));
    expect(titles()).toEqual(['Сердце']);
    await user.click(screen.getByRole('button', { name: 'Song title' }));
    expect(titles()).toHaveLength(4);
    await user.click(letter('H'));
    expect(titles()).toEqual(["'Heroes'"]);
    await user.click(letter('0–9'));
    expect(titles()).toEqual(['99 Luftballons']);
  });
  it('says when the list is still loading or incomplete', async () => {
    songCatalog.set([mocks.first], { isLoading: true, complete: false });
    const user = await open();
    expect(screen.getByRole('status').textContent).toContain('loading more');
    act(() =>
      songCatalog.set([mocks.first], { complete: false, error: 'Offline' })
    );
    expect(screen.getByRole('status').textContent).toContain('incomplete');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(songCatalog.reload).toHaveBeenCalledOnce();
  });
  it('keeps the displayed order when building a queue', () => {
    expect(
      songQueue([mocks.target, mocks.first]).map((item) => item.identifier)
    ).toEqual(['target', 'first']);
  });
});
