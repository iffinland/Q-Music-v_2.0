import React from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicationBadge } from '../src/components/common/PublicationBadge';
import { useMediaPublish } from '../src/hooks/useMediaPublish';
import { invalidateQdnCache } from '../src/services/qdn';
import { fetchSongByIdentifier, fetchSongsPage } from '../src/services/songs';
import { detailsFromFilename } from '../src/services/nodeFm';
import { coverResource, publicationOrigin } from '../src/utils/mediaOrigin';
import { EnumTheme, themeAtom } from '../src/state/global/system';

const native = vi.fn();
const id = (n: number) => `0000000${n}-aaaa-4bbb-8ccc-dddddddddddd`;
let resources: Record<string, unknown>[] = [];
let metadata: Record<string, unknown>;
let documents: Record<string, unknown>;
beforeEach(() => {
  invalidateQdnCache(() => true);
  localStorage.removeItem('qmusic-nodefm-details-v1');
  resources = [];
  metadata = {};
  documents = {};
  native.mockReset();
  native.mockImplementation(async (p) => {
    if (p.action === 'SEARCH_QDN_RESOURCES')
      return resources
        .filter((r) => String(r.identifier).startsWith(p.identifier))
        .slice(p.offset || 0, (p.offset || 0) + p.limit);
    if (p.action === 'GET_QDN_RESOURCE_METADATA') {
      if (!metadata[p.identifier]) throw { error: 'file not found' };
      return metadata[p.identifier];
    }
    if (p.action === 'FETCH_QDN_RESOURCE') {
      if (!documents[p.identifier]) throw { error: 'file not found' };
      return documents[p.identifier];
    }
    throw new Error('Unexpected ' + p.action);
  });
  vi.stubGlobal('qortalRequest', native);
  vi.stubGlobal('qortalRequestWithTimeout', native);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const row = (identifier: string, created: number) => ({
  identifier,
  name: 'Station',
  service: 'AUDIO',
  created,
  size: 5000,
  metadata: null,
});

describe('songs published through NodeFM', () => {
  it('lists them with their own title and artist, without station jingles', async () => {
    const upload = `nodefm-audio-${id(1)}`;
    const jingle = `nodefm-audio-${id(2)}`;
    const submission = `nodefm-submission-audio-${id(3)}`;
    const unreadable = `nodefm-audio-${id(4)}`;
    resources = [
      row(upload, 40),
      row(jingle, 30),
      row(submission, 20),
      row(unreadable, 10),
    ];
    metadata = {
      [upload]: {
        title: 'Ocean',
        files: ['Oxygene - Ocean [abcdefghijk].mp3'],
      },
      [jingle]: { title: 'NodeFM Jingle 6', files: ['j6.mp3'] },
      [submission]: { title: 'Mine', files: ['x.mp3'] },
    };
    documents = {
      [`nodefm-track-submission-${id(3)}`]: {
        title: 'My Song',
        artist: 'Listener',
        album: 'First',
        audio: { identifier: submission },
      },
    };
    const page = await fetchSongsPage({ limit: 10 });
    expect(page.items.map((s) => [s.identifier, s.title, s.artist])).toEqual([
      [upload, 'Ocean', 'Oxygene'],
      [submission, 'My Song', 'Listener'],
      [unreadable, 'NodeFM song', 'Station'],
    ]);
  });
  it('remembers titles and reads them again only after a failure', async () => {
    const known = `nodefm-audio-${id(5)}`;
    const failing = `nodefm-audio-${id(6)}`;
    resources = [row(known, 2), row(failing, 1)];
    metadata = { [known]: { title: 'Known' } };
    await fetchSongsPage({ limit: 5 });
    invalidateQdnCache(() => true);
    native.mockClear();
    metadata = { [failing]: { title: 'Found later' } };
    const page = await fetchSongsPage({ limit: 5 });
    expect(page.items.map((s) => s.title)).toEqual(['Known', 'Found later']);
    expect(
      native.mock.calls
        .filter(([p]) => p.action === 'GET_QDN_RESOURCE_METADATA')
        .map(([p]) => p.identifier)
    ).toEqual([failing]);
  });
  it('shows the same details on the song page', async () => {
    const identifier = `nodefm-audio-${id(7)}`;
    resources = [row(identifier, 1)];
    metadata = { [identifier]: { files: ['Artist Name - Song Name.aac'] } };
    expect(await fetchSongByIdentifier('Station', identifier)).toMatchObject({
      title: 'Song Name',
      artist: 'Artist Name',
    });
  });
  it('reads an artist from a filename only when the title confirms it', () => {
    expect(detailsFromFilename('A - B.mp3', 'B')).toEqual({
      title: 'B',
      artist: 'A',
    });
    expect(detailsFromFilename('One - Two.mp3', 'Another')).toEqual({
      title: 'Another',
    });
    expect(detailsFromFilename('After_Of_My_Life.aac')).toEqual({
      title: 'After Of My Life',
    });
  });
  it('marks the source and finds the cover that NodeFM published', () => {
    const { getByText } = render(
      <PublicationBadge identifier={`nodefm-audio-${id(1)}`} />
    );
    expect(getByText('Published @ NodeFM')).toBeTruthy();
    expect(publicationOrigin(`nodefm-submission-audio-${id(1)}`)).toBe(
      'NodeFM'
    );
    expect(coverResource(`nodefm-submission-audio-${id(1)}`)).toEqual({
      service: 'IMAGE',
      identifier: `nodefm-submission-cover-${id(1)}`,
    });
    expect(coverResource('enjoymusic_song_a').service).toBe('THUMBNAIL');
  });
  it('never overwrites a NodeFM publication', async () => {
    const { result } = renderHook(() => useMediaPublish(), {
      wrapper: ({ children }) => (
        <Provider store={createStore()}>{children}</Provider>
      ),
    });
    await act(async () => {
      await expect(
        result.current.publishSong({
          existingIdentifier: `nodefm-audio-${id(1)}`,
        } as never)
      ).rejects.toThrow('in NodeFM');
    });
    expect(native).not.toHaveBeenCalled();
  });
});

describe('start-up appearance', () => {
  it('starts in the light theme', () => {
    expect(createStore().get(themeAtom)).toBe(EnumTheme.LIGHT);
  });
});
