import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { SearchPage } from '../src/pages/SearchPage';
import { playlistCatalog, songCatalog } from './helpers/fakeCatalog';
import {
  buildSongSearchText,
  letterGroup,
  matchesMusicText,
  indexTags,
  searchCreators,
  searchMusic,
} from '../src/utils/musicSearch';
import type { SongSummary, PlaylistSummary } from '../src/types/media';
const m = vi.hoisted(() => ({
  play: vi.fn(),
}));
vi.mock('../src/services/catalog', () => import('./helpers/fakeCatalog'));
vi.mock('../src/hooks/useMiniPlayer', () => ({
  useMiniPlayer: () => ({ playQueue: m.play }),
}));
vi.mock('../src/hooks/useLibrary', () => ({
  useLibrary: () => ({ addRecentSong: vi.fn() }),
}));
vi.mock('../src/hooks/usePlaylistPlayback', () => ({
  usePlaylistPlayback: () => ({ play: vi.fn(), error: null }),
}));
vi.mock('../src/components/common/ArtworkThumb', () => ({
  ArtworkThumb: () => null,
}));
const song = (id: string, artist = 'Alice'): SongSummary => ({
  id,
  identifier: `enjoymusic_song_${id}`,
  title: id,
  artist,
  publisher: 'Alice',
  service: 'AUDIO',
  mediaType: 'SONG',
});
const playlist: PlaylistSummary = {
  id: 'list',
  identifier: 'enjoymusic_playlist_list',
  title: 'Alice collection',
  publisher: 'Alice',
  songCount: null,
};
// Load the card design once, outside the time limit of a single test.
beforeAll(async () => {
  await import('../src/components/skins/modern/ModernMediaCard');
}, 60_000);
beforeEach(() => {
  vi.clearAllMocks();
  songCatalog.set([song('Alice song')]);
  playlistCatalog.set([playlist]);
});
afterEach(() => {
  cleanup();
});
describe('music search', () => {
  it('matches all words across deep indexed details, ignores accents and sanitizes tags', () => {
    const item = {
      ...song('Beyoncé'),
      tags: ['night'],
      notes: 'acoustic recording',
    };
    expect(matchesMusicText(buildSongSearchText(item), 'NIGHT acoustic')).toBe(
      true
    );
    expect(matchesMusicText(buildSongSearchText(item), 'Beyonce\u0301')).toBe(
      true
    );
    expect(matchesMusicText(buildSongSearchText(item), 'beyonce')).toBe(true);
    expect(indexTags([' tag ', 7, '', null])).toEqual(['tag']);
    expect(indexTags('wrong')).toBeUndefined();
    expect(searchCreators([item], [playlist], 'recording', 'artist')).toEqual(
      []
    );
    expect(
      searchCreators(
        [item, song('two', ' ALICE ')],
        [playlist],
        'alice',
        'artist'
      )
    ).toEqual([{ name: 'Alice', songs: 2, playlists: 0 }]);
    expect(
      searchCreators([item], [playlist], 'alice', 'publisher')[0]
    ).toMatchObject({ songs: 1, playlists: 1 });
  });
  it('needs neither capital letters, accents, punctuation nor whole names', () => {
    const finds = (text: string, query: string) =>
      expect(matchesMusicText(text, query), `${query} in ${text}`).toBe(true);
    finds('AC/DC Thunderstruck', 'acdc');
    finds('AC/DC Thunderstruck', 'ac dc THUNDER');
    finds("Don't Stop", 'dont stop');
    finds('Don’t Stop', "don't");
    finds('Sigur Rós', 'ros');
    finds('Юлия Савичева', 'савич');
    finds('Юлия Савичева', 'Savicheva');
    expect(matchesMusicText('Alice', 'Bob')).toBe(false);
  });
  it('finds publications by source app, but not every song by the word song', () => {
    const items = [
      { ...song('One'), identifier: 'nodefm-audio-1' },
      { ...song('Two'), identifier: 'earbump_song_2' },
      song('Three'),
    ];
    const found = (query: string) =>
      searchMusic(items, query).map((item) => item.title);
    expect(found('NodeFM')).toEqual(['One']);
    expect(found('node fm')).toEqual(['One']);
    expect(found('ear-bump')).toEqual(['Two']);
    expect(found('Q-Music')).toEqual(['Three']);
    expect(found('nodefm one')).toEqual(['One']);
    expect(found('song')).toEqual([]);
    expect(found('enjoymusic_song_Three')).toEqual(['Three']);
    expect(found('!!!')).toEqual([]);
    expect(found('')).toHaveLength(3);
  });
  it('lists the best title and artist matches first and otherwise keeps the order', () => {
    const items = [
      { ...song('Other'), notes: 'moon' },
      song('Blue Moon'),
      song('Moonlight'),
      song('Moon'),
      song('Fly', 'Moon'),
    ];
    expect(
      searchMusic(items, 'moon', 'relevance').map((item) => item.title)
    ).toEqual(['Moon', 'Fly', 'Moonlight', 'Blue Moon', 'Other']);
    expect(searchMusic(items, 'moon')[0].title).toBe('Other');
  });
  it('sorts names of any spelling under a letter', () => {
    expect(
      ['Élan', '"Heroes"', '50 Cent', 'Света', '', 'õhtu'].map(letterGroup)
    ).toEqual(['E', 'H', '0–9', 'Other', 'Other', 'O']);
  });
  it('loads nothing before a search, then finds every category in one list', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/search']}>
        <SearchPage />
      </MemoryRouter>
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Search all music' }),
      'alice'
    );
    expect(songCatalog.subscribe).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Search music' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Searched 1 songs and 1 playlists.'
      )
    );
    await user.click(screen.getByRole('tab', { name: 'Artists (1)' }));
    expect(
      screen.getByRole('link', { name: 'Artist: Alice' }).getAttribute('href')
    ).toBe('/artists/Alice');
    const input = screen.getByRole('textbox', { name: 'Search all music' });
    await user.clear(input);
    await user.type(input, 'COLLECTION');
    await user.click(screen.getByRole('button', { name: 'Search music' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Playlists (1)' })).toBeTruthy()
    );
  });
  it('plays the selected matching result with the displayed result order', async () => {
    songCatalog.set([
      song('Alice first'),
      song('unrelated', 'Other'),
      song('Alice second'),
    ]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/search?q=second&type=songs']}>
        <SearchPage />
      </MemoryRouter>
    );
    await screen.findByRole(
      'link',
      { name: 'Details: Alice second' },
      { timeout: 5000 }
    );
    await user.click(screen.getByRole('button', { name: 'Play', exact: true }));
    const [queue, selected] = m.play.mock.calls[0];
    expect(
      queue.map((item: { identifier: string }) => item.identifier)
    ).toEqual(['enjoymusic_song_Alice second']);
    expect(selected).toBe(0);
  });
  it('keeps found results when one list failed, and can retry', async () => {
    songCatalog.set([], { error: 'Offline', complete: false });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/search?q=alice']}>
        <SearchPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Offline/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Playlists (1)' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('incomplete');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(songCatalog.reload).toHaveBeenCalledOnce();
  });
});
