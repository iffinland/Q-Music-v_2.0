import { ArtworkThumb } from '../src/components/common/ArtworkThumb';
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchSongByIdentifier,
  mapSongResource,
  resolveSongStreamUrl,
} from '../src/services/songs';
import {
  fetchPlaylistDetail,
  mapPlaylistSummary,
  resolvePlaylistSongCount,
} from '../src/services/playlists';
import { invalidateQdnCache } from '../src/services/qdn';
import type { QdnSearchResource } from '../src/types/media';
import {
  SONG_PREFIXES,
  PLAYLIST_PREFIXES,
  isEarBumpIdentifier,
  safeEarBumpImage,
} from '../src/utils/mediaOrigin';
import { SectionCard } from '../src/components/common/SectionCard';
import { songQueue } from '../src/utils/songQueue';
import { createCatalog } from '../src/services/catalog';
import { useMediaPublish } from '../src/hooks/useMediaPublish';
import { renderHook } from '@testing-library/react';

vi.mock('../src/qortal', () => ({
  useGlobal: () => ({ auth: { name: 'Owner', address: 'Wallet' } }),
}));
const native = vi.fn();
let resources: QdnSearchResource[];
const row = (
  prefix: string,
  suffix: string,
  created: number,
  name = 'Artist'
) => ({
  identifier: prefix + suffix,
  name,
  created,
  size: 5000,
  metadata: {
    title: suffix,
    description: `title=${suffix};author=Original artist`,
  },
});
const loadSongs = async () =>
  (await createCatalog('AUDIO', SONG_PREFIXES, mapSongResource).settled())
    .items;
const loadPlaylists = async () =>
  (
    await createCatalog(
      'PLAYLIST',
      PLAYLIST_PREFIXES,
      mapPlaylistSummary
    ).settled()
  ).items;
beforeEach(() => {
  invalidateQdnCache(() => true);
  resources = [];
  native.mockReset();
  native.mockImplementation(async (p) => {
    if (p.action === 'SEARCH_QDN_RESOURCES')
      return resources
        .filter(
          (r) =>
            r.identifier?.startsWith(p.identifier) &&
            (!p.name || r.name?.toLowerCase() === p.name.toLowerCase()) &&
            (!p.before || (r.created || 0) < p.before)
        )
        .sort(
          (a, b) =>
            (p.reverse === false ? 1 : -1) *
            ((a.created || 0) - (b.created || 0))
        )
        .slice(p.offset || 0, (p.offset || 0) + p.limit);
    if (p.action === 'GET_QDN_RESOURCE_STATUS') return { status: 'READY' };
    if (p.action === 'GET_QDN_RESOURCE_URL')
      return `https://node/arbitrary/${p.service}/${p.name}/${p.identifier}`;
    throw new Error('Unexpected native action: ' + p.action);
  });
  vi.stubGlobal('qortalRequest', native);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Ear-Bump resource compatibility', () => {
  it('loads AUDIO metadata and plays the original resource identity without a copy or a conversion', async () => {
    resources = [row(SONG_PREFIXES[1], 'original_abcdefgh', 1)];
    const song = await fetchSongByIdentifier(
      'Artist',
      resources[0].identifier!
    );
    expect(song?.artist).toBe('Original artist');
    const track = songQueue([song!])[0];
    expect(track.identifier).toBe(resources[0].identifier);
    expect(
      await resolveSongStreamUrl(track.publisher, track.identifier)
    ).toContain('/AUDIO/Artist/earbump_song_original_abcdefgh');
    expect(
      native.mock.calls.every(([p]) => !p.action.startsWith('PUBLISH'))
    ).toBe(true);
  });
  it('reads mixed-source playlist references and its embedded WebP without N+1 track lookups', async () => {
    resources = [row(PLAYLIST_PREFIXES[1], 'mix_abcdefgh', 1)];
    const image = 'data:image/webp;base64,AA==';
    const base = native.getMockImplementation()!;
    native.mockImplementation(async (p) =>
      p.action === 'FETCH_QDN_RESOURCE'
        ? {
            title: 'Original playlist',
            description: 'From Ear-Bump',
            image,
            songs: [
              {
                name: 'Alice',
                service: 'AUDIO',
                identifier: 'earbump_song_one_abcdefgh',
                title: 'One',
                author: 'Alice artist',
              },
              {
                name: 'Bob',
                service: 'AUDIO',
                identifier: 'enjoymusic_song_two_abcdefgh',
                title: 'Two',
                artist: 'Bob artist',
              },
              {
                name: 'Bob',
                service: 'VIDEO',
                identifier: 'not-audio',
                title: 'Ignore',
              },
            ],
          }
        : base(p)
    );
    const list = await loadPlaylists();
    expect(list[0].songCount).toBeNull();
    expect(
      native.mock.calls.every(([p]) => p.action === 'SEARCH_QDN_RESOURCES')
    ).toBe(true);
    native.mockClear();
    const playlist = await fetchPlaylistDetail(
      'Artist',
      resources[0].identifier!
    );
    expect(playlist?.image).toBe(image);
    expect(
      playlist?.songs.map((s) => [s.publisher, s.identifier, s.artist])
    ).toEqual([
      ['Alice', 'earbump_song_one_abcdefgh', 'Alice artist'],
      ['Bob', 'enjoymusic_song_two_abcdefgh', 'Bob artist'],
    ]);
    expect(playlist?.songCount).toBe(2);
    expect(native.mock.calls.map(([p]) => p.action)).toEqual([
      'SEARCH_QDN_RESOURCES',
      'GET_QDN_RESOURCE_STATUS',
      'FETCH_QDN_RESOURCE',
    ]);
    expect(
      await resolvePlaylistSongCount('Artist', resources[0].identifier!)
    ).toBe(2);
  });
  it('builds readable fallback titles for old Ear-Bump references without titles', async () => {
    resources = [
      { ...row(SONG_PREFIXES[1], 'old_song_abcdefgh', 1), metadata: {} },
    ];
    expect((await loadSongs())[0].title).toBe('old song');
  });
  it.each([
    'https://external/image.png',
    'data:image/svg+xml;base64,AA==',
    'javascript:alert(1)',
    'data:image/png;base64,' + 'A'.repeat(2 * 1024 * 1024),
  ])('rejects unsafe or oversized embedded artwork', (image) => {
    expect(safeEarBumpImage(image)).toBeUndefined();
  });
  it('does not download Ear-Bump playlist payloads or request a nonexistent thumbnail just to show a card', async () => {
    const { container } = render(
      <ArtworkThumb
        kind="playlist"
        publisher="Artist"
        identifier="earbump_playlist_original"
        title="Original"
      />
    );
    await waitFor(() =>
      expect(container.querySelector('[data-default-cover]')).toBeTruthy()
    );
    expect(native).not.toHaveBeenCalled();
  });
  it('shows explicit publication source on both apps cards without guessing unknown sources', () => {
    const { rerender } = render(
      <SectionCard
        title="Song"
        body="Artist"
        originIdentifier="earbump_song_one_abcdefgh"
      />
    );
    expect(screen.getByText('Published @ Ear-Bump')).toBeTruthy();
    rerender(
      <SectionCard
        title="Playlist"
        body="Artist"
        originIdentifier="earbump_playlist_one_abcdefgh"
      />
    );
    expect(screen.getByText('Published @ Ear-Bump')).toBeTruthy();
    rerender(
      <SectionCard
        title="Song"
        body="Artist"
        originIdentifier="enjoymusic_song_one_abcdefgh"
      />
    );
    expect(screen.getByText('Published @ Q-Music')).toBeTruthy();
    rerender(
      <SectionCard
        title="Playlist"
        body="Artist"
        originIdentifier="enjoymusic_playlist_one_abcdefgh"
      />
    );
    expect(screen.getByText('Published @ Q-Music')).toBeTruthy();
    rerender(
      <SectionCard
        title="Unknown"
        body="Artist"
        originIdentifier="other_song_one"
      />
    );
    expect(screen.queryByText(/Published @/)).toBeNull();
    expect(isEarBumpIdentifier('xearbump_song_one')).toBe(false);
  });
  it('does not allow existing Ear-Bump resources to be rewritten in Q-Music format', async () => {
    const { result } = renderHook(() => useMediaPublish());
    await expect(
      result.current.buildPlaylistPublish({
        title: 'Keep',
        songs: [{ publisher: 'Artist', identifier: 'earbump_song_one' }],
        existingIdentifier: 'earbump_playlist_original',
      })
    ).rejects.toThrow('Ear-Bump');
    await expect(
      result.current.buildSongPublish({
        title: 'Keep',
        artist: 'Artist',
        audioFile: new File(['audio'], 'a.mp3'),
        existingIdentifier: 'earbump_song_original',
      })
    ).rejects.toThrow('Ear-Bump');
    expect(native).not.toHaveBeenCalled();
  });
});

describe('searchable index tags', () => {
  it('retains valid tags in song/playlist summaries without requesting payloads', async () => {
    const audio = row(SONG_PREFIXES[0], 'tagged', 10);
    const list = row(PLAYLIST_PREFIXES[0], 'tagged', 9);
    resources = [
      {
        ...audio,
        metadata: { ...audio.metadata, tags: [' acoustic ', 4, '', null] },
      },
      { ...list, metadata: { ...list.metadata, tags: ['collection'] } },
    ];
    const songs = await loadSongs();
    const playlists = await loadPlaylists();
    expect(songs[0].tags).toEqual(['acoustic']);
    expect(playlists[0].tags).toEqual(['collection']);
    expect(
      native.mock.calls.every(
        ([request]) => request.action === 'SEARCH_QDN_RESOURCES'
      )
    ).toBe(true);
  });
});
