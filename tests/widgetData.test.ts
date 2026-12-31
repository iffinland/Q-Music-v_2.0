import { beforeEach, describe, expect, it, vi } from 'vitest';
import { libraryAccount } from '../src/services/library/model';
import {
  changeLibrary,
  libraryStorageKey,
  rememberActiveLibrary,
} from '../src/services/library/store';
import type { SongSummary } from '../src/types/media';
import { readFavorites } from '../widget/favorites';

const song = (identifier: string) =>
  ({
    id: identifier,
    identifier,
    publisher: 'Pub',
    title: identifier,
    artist: 'Artist',
    service: 'AUDIO',
    mediaType: 'SONG',
  }) as SongSummary;
const first = libraryAccount({ address: 'QFirst', name: 'One' });
const second = libraryAccount({ address: 'QSecond', name: 'Two' });
const titles = () => readFavorites()?.map((item) => item.title);

describe('favorites in the Home widget', () => {
  beforeEach(() => localStorage.clear());

  it('is empty before Q-Music has saved anything', () => {
    expect(titles()).toEqual([]);
  });
  it('reads the only account of this device', () => {
    changeLibrary(first, 'song', song('kept'));
    changeLibrary(first, 'song', song('dropped'));
    changeLibrary(first, 'song', song('dropped'), true);
    expect(titles()).toEqual(['kept']);
  });
  it('never guesses between accounts, and follows the one Q-Music uses', () => {
    changeLibrary(first, 'song', song('mine'));
    changeLibrary(second, 'song', song('other'));
    expect(readFavorites()).toBeNull();
    rememberActiveLibrary(second);
    expect(titles()).toContain('other');
    expect(titles()).not.toContain('mine');
    rememberActiveLibrary(libraryAccount(null));
    expect(titles()).toContain('other');
  });
  it('explains an unreadable Library and leaves it as it is', () => {
    localStorage.setItem(libraryStorageKey(first), '{broken');
    expect(() => readFavorites()).toThrow(/could not be read/);
    expect(localStorage.getItem(libraryStorageKey(first))).toBe('{broken');
  });
});

describe('playback focus', () => {
  it('tells the other page, not the one that started playing', async () => {
    class Channel {
      static open: Channel[] = [];
      onmessage: ((event: { data: unknown }) => void) | null = null;
      constructor() {
        Channel.open.push(this);
      }
      postMessage(data: unknown) {
        for (const other of Channel.open)
          if (other !== this) other.onmessage?.({ data });
      }
    }
    vi.stubGlobal('BroadcastChannel', Channel);
    vi.resetModules();
    const app = await import('../src/services/playbackFocus');
    vi.resetModules();
    const widget = await import('../src/services/playbackFocus');
    const pauseApp = vi.fn(),
      pauseWidget = vi.fn();
    app.onPlaybackClaimed(pauseApp);
    const stop = widget.onPlaybackClaimed(pauseWidget);
    widget.claimPlayback();
    expect(pauseApp).toHaveBeenCalledTimes(1);
    expect(pauseWidget).not.toHaveBeenCalled();
    app.claimPlayback();
    expect(pauseWidget).toHaveBeenCalledTimes(1);
    stop();
    app.claimPlayback();
    expect(pauseWidget).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
