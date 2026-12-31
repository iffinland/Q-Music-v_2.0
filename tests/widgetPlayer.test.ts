import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioUpdate } from '../src/services/audioSession';
import type { SongSummary } from '../src/types/media';
import {
  WidgetPlayer,
  type PlayerServices,
  type Session,
} from '../widget/player';

const song = (id: string, title = id): SongSummary => ({
  id,
  identifier: id,
  publisher: 'Pub',
  title,
  artist: 'Artist',
  service: 'AUDIO',
  mediaType: 'SONG',
});
interface Opened {
  song: SongSummary;
  update: (value: AudioUpdate) => void;
  session: { [K in keyof Session]: ReturnType<typeof vi.fn> };
}
const setup = (saved?: ConstructorParameters<typeof WidgetPlayer>[2]) => {
  const opened: Opened[] = [];
  const services = {
    load: vi.fn<PlayerServices['load']>(async () => [
      song('a'),
      song('b'),
      song('c'),
    ]),
    describe: vi.fn<PlayerServices['describe']>(async (item) => item),
    claim: vi.fn(),
    open: (item: SongSummary, update: Opened['update']) => {
      const session = {
        start: vi.fn(async () => undefined),
        setPlaying: vi.fn(),
        setVolume: vi.fn(),
        seek: vi.fn(() => true),
        dispose: vi.fn(),
      };
      opened.push({ song: item, update, session });
      return session as unknown as Session;
    },
  };
  const player = new WidgetPlayer(services, () => undefined, saved);
  return { player, services, opened, last: () => opened.at(-1)! };
};
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('Home widget player', () => {
  beforeEach(() => vi.useRealTimers());

  it('shows a list without starting it, and plays on demand', async () => {
    const { player, services, opened, last } = setup();
    await player.select('latest');
    expect(opened).toHaveLength(0);
    expect(services.claim).not.toHaveBeenCalled();
    player.play();
    expect(last().song.id).toBe('a');
    expect(last().session.setPlaying).toHaveBeenCalledWith(true);
    expect(services.claim).toHaveBeenCalledTimes(1);
    player.pause();
    expect(last().session.setPlaying).toHaveBeenLastCalledWith(false);
    player.play();
    expect(opened).toHaveLength(1);
    expect(services.claim).toHaveBeenCalledTimes(2);
  });

  it('goes on to the next song and around the list', async () => {
    const { player, opened, last } = setup();
    await player.select('latest', true);
    last().update({ time: 100, duration: 200, playing: true });
    last().update({ ended: true });
    expect(last().song.id).toBe('b');
    expect(player.state).toMatchObject({ index: 1, time: 0, duration: 0 });
    expect(opened[0].session.dispose).toHaveBeenCalled();
    opened[0].update({ time: 55 });
    expect(player.state.time).toBe(0);
    player.playAt(2);
    last().update({ ended: true });
    expect(last().song.id).toBe('a');
  });

  it('goes back to the start first, then to the previous song', async () => {
    const { player, opened, last } = setup();
    await player.select('latest', true);
    player.next();
    last().update({ time: 10 });
    player.previous();
    expect(last().session.seek).toHaveBeenCalledWith(0);
    expect(opened).toHaveLength(2);
    last().update({ time: 0 });
    player.previous();
    expect(last().song.id).toBe('a');
  });

  it('keeps the playing song when a newer copy of its list arrives', async () => {
    const { player, services, opened, last } = setup({
      queue: [song('b'), song('c')],
    });
    const loading = player.select('latest');
    player.play();
    expect(last().song.id).toBe('b');
    await loading;
    expect(opened).toHaveLength(1);
    expect(player.state).toMatchObject({ index: 1, playing: true });
    services.load.mockResolvedValue([song('x'), song('y')]);
    await player.refresh();
    expect(player.state.queue.map((item) => item.id)).toEqual(['b', 'x', 'y']);
    expect(opened).toHaveLength(1);
    await player.select('favorites');
    expect(last().song.id).toBe('x');
  });

  it('ignores a list that arrives after another one was chosen', async () => {
    const { player, services } = setup();
    let finish: (songs: SongSummary[]) => void = () => undefined;
    services.load.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve))
    );
    const slow = player.select('shuffle', true);
    await player.select('favorites');
    finish([song('late')]);
    await slow;
    expect(player.state.source).toBe('favorites');
    expect(player.song?.id).toBe('a');
  });

  it('reports a failed list and keeps the old one', async () => {
    const { player, services } = setup();
    await player.select('latest');
    services.load.mockRejectedValueOnce(new Error('Node is busy.'));
    await player.select('favorites');
    expect(player.state).toMatchObject({
      source: 'latest',
      loading: null,
      error: 'Node is busy.',
      playing: false,
    });
    expect(player.state.queue).toHaveLength(3);
  });

  it('skips broken songs, but stops after three in a row', async () => {
    const { player, opened, last } = setup();
    await player.select('latest', true);
    vi.useFakeTimers();
    for (const expected of ['a', 'b', 'c']) {
      expect(last().song.id).toBe(expected);
      last().update({ error: 'Broken', playing: false });
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(opened).toHaveLength(3);
    expect(player.state).toMatchObject({ playing: false, error: 'Broken' });
    player.play();
    expect(opened).toHaveLength(4);
    expect(player.state.error).toBe('');
  });

  it('waits for a tap when the browser blocks sound, and does not skip', async () => {
    const { player, opened, last } = setup();
    await player.select('latest', true);
    vi.useFakeTimers();
    last().update({ error: 'Press Play to allow audio in this browser.' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(opened).toHaveLength(1);
    expect(player.state.playing).toBe(false);
  });

  it('pausing cancels the skip after an error', async () => {
    const { player, opened, last } = setup();
    await player.select('latest', true);
    vi.useFakeTimers();
    last().update({ error: 'Broken' });
    player.pause();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(opened).toHaveLength(1);
  });

  it('fills in missing titles and drops removed songs', async () => {
    const { player, services, last } = setup();
    services.describe.mockImplementation(async (item) =>
      item.id === 'a' ? null : { ...item, title: `Full ${item.id}` }
    );
    await player.select('latest', true);
    await settle();
    expect(last().song.id).toBe('b');
    expect(player.state.queue.map((item) => item.title)).toEqual([
      'Full b',
      'Full c',
    ]);
    expect(player.state.index).toBe(0);
  });
});
