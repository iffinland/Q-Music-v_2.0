import type { AudioUpdate } from '../src/services/audioSession';
import { requestError } from '../src/services/qdnRequests';
import type { SongSummary } from '../src/types/media';
import type { Source } from './sources';

export interface Session {
  start(): Promise<void>;
  setPlaying(value: boolean): void;
  setVolume(value: number): void;
  seek(seconds: number): boolean;
  dispose(): void;
}
export interface PlayerServices {
  load(source: Source): Promise<SongSummary[]>;
  open(song: SongSummary, update: (value: AudioUpdate) => void): Session;
  /** Full details; null when the song is not there any more. */
  describe(song: SongSummary): Promise<SongSummary | null>;
  /** Called when sound starts, to pause other Q-Music players. */
  claim(): void;
}
export interface PlayerState {
  source: Source;
  loading: Source | null;
  queue: SongSummary[];
  index: number;
  /** The user wants to hear music; `sounding` tells that it can be heard. */
  playing: boolean;
  sounding: boolean;
  status: string;
  error: string;
  time: number;
  duration: number;
  volume: number;
}
const SKIP_AFTER_MS = 4_000;
const MAX_FAILURES = 3;

export class WidgetPlayer {
  state: PlayerState;
  private session: Session | null = null;
  private loadRun = 0;
  private failures = 0;
  private skipTimer: ReturnType<typeof setTimeout> | undefined;
  private described = new Set<string>();

  constructor(
    private services: PlayerServices,
    private changed: (state: PlayerState) => void,
    saved: Partial<Pick<PlayerState, 'source' | 'queue' | 'volume'>> = {}
  ) {
    this.state = {
      source: 'latest',
      loading: null,
      queue: [],
      index: 0,
      playing: false,
      sounding: false,
      status: '',
      error: '',
      time: 0,
      duration: 0,
      volume: 0.9,
      ...saved,
    };
  }
  get song(): SongSummary | undefined {
    return this.state.queue[this.state.index];
  }
  private set(changes: Partial<PlayerState>) {
    this.state = { ...this.state, ...changes };
    this.changed(this.state);
  }

  /**
   * Loads a list. Music that is playing goes on until the new list is there,
   * and past that when it is only a newer copy of the same list.
   */
  async select(source: Source, play = false) {
    const run = ++this.loadRun;
    this.set({
      loading: source,
      error: '',
      playing: play || this.state.playing,
    });
    let queue: SongSummary[];
    try {
      queue = await this.services.load(source);
    } catch (error) {
      if (run !== this.loadRun) return;
      this.set({
        loading: null,
        playing: this.state.playing && Boolean(this.session),
        error: requestError(error, 'Songs could not be loaded. Please retry.'),
      });
      return;
    }
    if (run !== this.loadRun) return;
    const song = this.song;
    if (
      song &&
      this.session &&
      source === this.state.source &&
      source !== 'shuffle'
    ) {
      const index = queue.findIndex((item) => item.id === song.id);
      this.set({
        loading: null,
        queue: index < 0 ? [song, ...queue] : queue,
        index: Math.max(0, index),
      });
      return;
    }
    this.close();
    this.failures = 0;
    this.set({
      source,
      loading: null,
      queue,
      index: 0,
      playing: this.state.playing && queue.length > 0,
    });
    if (this.state.playing) this.open();
    else if (this.song) void this.describe(this.song);
  }
  async refresh() {
    if (this.state.loading) return;
    await this.select(this.state.source);
  }

  play() {
    if (!this.song) return void this.select(this.state.source, true);
    this.failures = 0;
    const retry = Boolean(this.state.error) || !this.session;
    this.set({ playing: true, error: '' });
    if (retry) this.open();
    else {
      this.services.claim();
      this.session?.setPlaying(true);
    }
  }
  pause() {
    clearTimeout(this.skipTimer);
    this.session?.setPlaying(false);
    this.set({ playing: false, sounding: false, status: '' });
  }
  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }
  playAt(index: number) {
    if (!this.state.queue[index]) return;
    this.failures = 0;
    this.set({ index, playing: true });
    this.open();
  }
  next() {
    this.failures = 0;
    this.step(1);
  }
  previous() {
    if (this.state.time > 3 && this.seek(0)) return;
    this.failures = 0;
    this.step(-1);
  }
  private step(by: number) {
    const { queue, index, playing } = this.state;
    if (!queue.length) return;
    this.close();
    this.set({ index: (index + by + queue.length) % queue.length, error: '' });
    if (playing) this.open();
    else if (this.song) void this.describe(this.song);
  }
  seek(seconds: number) {
    return this.session?.seek(seconds) ?? false;
  }
  setVolume(volume: number) {
    this.session?.setVolume(volume);
    this.set({ volume });
  }

  private close() {
    clearTimeout(this.skipTimer);
    this.session?.dispose();
    this.session = null;
    this.state = {
      ...this.state,
      time: 0,
      duration: 0,
      sounding: false,
      status: '',
    };
  }
  private open() {
    this.close();
    const song = this.song;
    if (!song) return;
    this.services.claim();
    const session: Session = this.services.open(song, (value) => {
      if (this.session === session) this.receive(value);
    });
    this.session = session;
    session.setVolume(this.state.volume);
    session.setPlaying(true);
    this.set({ error: '', status: 'Connecting to audio…' });
    void session.start();
    void this.describe(song);
    const { queue, index } = this.state;
    for (const following of queue.slice(index + 1, index + 6))
      void this.describe(following);
  }
  private receive(value: AudioUpdate) {
    if (value.ended) {
      if (this.state.queue.length > 1) this.step(1);
      else this.open();
      return;
    }
    const changes: Partial<PlayerState> = {};
    if (value.time !== undefined) changes.time = value.time;
    if (value.duration !== undefined) changes.duration = value.duration;
    if (value.buffering !== undefined)
      changes.status = value.buffering
        ? (value.label ?? this.state.status)
        : '';
    else if (value.label && this.state.status) changes.status = value.label;
    if (value.playing) {
      this.failures = 0;
      changes.sounding = true;
    }
    if (value.error) {
      changes.sounding = false;
      changes.status = '';
      changes.error = value.error;
      // The browser waits for a tap; another song would not help.
      const needsTap = value.error.startsWith('Press Play');
      if (needsTap || ++this.failures >= MAX_FAILURES) changes.playing = false;
      else if (this.state.queue.length > 1)
        this.skipTimer = setTimeout(() => this.step(1), SKIP_AFTER_MS);
      else changes.playing = false;
    }
    this.set(changes);
  }

  /** Fills in a title that the list did not have, and drops removed songs. */
  private async describe(song: SongSummary) {
    if (this.described.has(song.id)) return;
    this.described.add(song.id);
    let full: SongSummary | null;
    try {
      full = await this.services.describe(song);
    } catch {
      this.described.delete(song.id);
      return;
    }
    const { queue, index, source } = this.state;
    const at = queue.findIndex((item) => item.id === song.id);
    if (at < 0) return;
    if (full) {
      const details = full;
      this.set({ queue: queue.map((item, i) => (i === at ? details : item)) });
      return;
    }
    if (source === 'favorites') return;
    const rest = queue.filter((_, i) => i !== at);
    if (at !== index) {
      this.set({ queue: rest, index: at < index ? index - 1 : index });
      return;
    }
    this.close();
    this.set({ queue: rest, index: rest.length ? index % rest.length : 0 });
    if (this.state.playing && rest.length) this.open();
  }
}
