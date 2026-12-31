import defaultCover from '../src/assets/default-cover.webp';
import { AudioPlaybackSession } from '../src/services/audioPlaybackSession';
import { prepareAudioRecovery } from '../src/services/audioRecovery';
import {
  ACTIVE_LIBRARY_KEY,
  LIBRARY_PREFIX,
} from '../src/services/library/store';
import {
  claimPlayback,
  onPlaybackClaimed,
} from '../src/services/playbackFocus';
import { getQdnResourceUrl } from '../src/services/qdn';
import {
  fetchSongByIdentifier,
  resolveSongStreamUrl,
} from '../src/services/songs';
import type { SongSummary } from '../src/types/media';
import { isTrustedHubMessage } from '../src/utils/hubMessages';
import { coverResource, publicationOrigin } from '../src/utils/mediaOrigin';
import { WidgetPlayer, type PlayerState } from './player';
import { SOURCES, loadSource, type Source } from './sources';
import './widget.css';

const STORAGE_KEY = 'qmusic-widget-v1';
const REFRESH_AFTER_MS = 10 * 60_000;
const params = new URLSearchParams(location.search);

/* ---------- Page. Fixed markup; names from QDN are only set as text. ---------- */
const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const PLAY = icon('M8 5v14l11-7z');
const PAUSE = icon('M6 5h4v14H6zm8 0h4v14h-4z');
document.body.innerHTML = `
<main>
  <div class="top">
    <button class="cover" type="button"><img alt="" /></button>
    <div class="names">
      <div class="title"></div>
      <div class="artist"></div>
      <div class="status" role="status"></div>
    </div>
    <button class="open icon" type="button" aria-label="Open Q-Music" title="Open Q-Music">${icon('M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3z')}</button>
  </div>
  <div class="progress">
    <span class="time">0:00</span>
    <input class="seek" type="range" min="0" max="0" value="0" step="1" aria-label="Position" />
    <span class="length">0:00</span>
  </div>
  <div class="controls">
    <button class="previous icon" type="button" aria-label="Previous">${icon('M6 6h2v12H6zm3.5 6 8.5 6V6z')}</button>
    <button class="play icon" type="button"></button>
    <button class="next icon" type="button" aria-label="Next">${icon('m6 18 8.5-6L6 6zM16 6v12h2V6z')}</button>
    <label class="volume">${icon('M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12')}
      <input type="range" min="0" max="1" step="0.05" aria-label="Volume" /></label>
  </div>
  <div class="sources" role="group" aria-label="Music to play">
    <button type="button" data-source="latest">Latest</button>
    <button type="button" data-source="shuffle">Shuffle</button>
    <button type="button" data-source="favorites">Favorites</button>
  </div>
  <div class="list"></div>
</main>`;
const find = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const cover = find<HTMLImageElement>('.cover img');
const seek = find<HTMLInputElement>('.seek');
const volume = find<HTMLInputElement>('.volume input');
const list = find('.list');
const playButton = find<HTMLButtonElement>('.play');
const sourceButtons = [
  ...document.querySelectorAll<HTMLButtonElement>('[data-source]'),
];

/* ---------- Saved list and choices ---------- */
interface Saved {
  source?: Source;
  volume?: number;
  latest?: SongSummary[];
}
const readSaved = (): Saved => {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      source: SOURCES.includes(value.source) ? value.source : undefined,
      volume:
        typeof value.volume === 'number' && value.volume >= 0
          ? Math.min(1, value.volume)
          : undefined,
      latest: Array.isArray(value.latest)
        ? value.latest.filter(
            (song: SongSummary) =>
              [song?.id, song?.identifier, song?.publisher].every(Boolean) &&
              [song.title, song.artist].every((x) => typeof x === 'string')
          )
        : undefined,
    };
  } catch {
    return {};
  }
};
const saved = readSaved();
let savedText = '';
const save = (state: PlayerState) => {
  if (state.source === 'latest' && state.queue.length)
    saved.latest = state.queue;
  const text = JSON.stringify({
    source: state.source,
    volume: state.volume,
    latest: saved.latest,
  });
  if (text === savedText) return;
  savedText = text;
  try {
    localStorage.setItem(STORAGE_KEY, text);
  } catch {
    /* The widget works without storage. */
  }
};

/* ---------- Drawing ---------- */
let visible = true;
let seeking = false;
let drawn: Partial<PlayerState> = {};
let drawnSong: SongSummary | undefined;
let shownId: string | undefined;
let coverRun = 0;
let loadedAt = 0;

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};
const setText = (selector: string, value: string) => {
  const element = find(selector);
  if (element.textContent !== value) element.textContent = value;
};
cover.src = defaultCover;
const drawCover = async (song?: SongSummary) => {
  const run = ++coverRun;
  cover.src = defaultCover;
  if (!song) return;
  const { service, identifier } = coverResource(song.identifier);
  const url = await getQdnResourceUrl(service, song.publisher, identifier!, {
    priority: 'background',
  }).catch(() => null);
  if (url && run === coverRun) cover.src = url;
};
cover.onerror = () => {
  if (cover.src !== defaultCover) cover.src = defaultCover;
};
let drawnIds = '';
const drawList = (state: PlayerState) => {
  const ids = state.queue.map((song) => song.id).join('\n');
  if (ids !== drawnIds) {
    drawnIds = ids;
    list.replaceChildren(
      ...state.queue.map((_, index) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.append(
          document.createElement('span'),
          document.createElement('span')
        );
        row.onclick = () => player.playAt(index);
        return row;
      })
    );
  }
  state.queue.forEach((song, index) => {
    const row = list.children[index];
    row.children[0].textContent = song.title;
    row.children[1].textContent = song.artist;
    if (index === state.index) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  });
};
const showCurrent = () => {
  // Only the list itself scrolls.
  const row = list.children[player.state.index] as HTMLElement | undefined;
  if (!row || !list.clientHeight) return;
  const top = row.offsetTop - list.offsetTop;
  const hidden =
    top < list.scrollTop ||
    top + row.offsetHeight > list.scrollTop + list.clientHeight;
  if (hidden) list.scrollTop = Math.max(0, top - 4);
};
const emptyText = (state: PlayerState) => {
  if (state.loading) return 'Loading songs…';
  if (state.source === 'shuffle') return 'All music, in random order';
  if (state.source === 'favorites') return 'No favorite songs yet';
  return 'No songs to show';
};
const draw = (state: PlayerState) => {
  const song = state.queue[state.index];
  if (state.time !== drawn.time || state.duration !== drawn.duration) {
    // Nobody sees the progress of a hidden widget.
    if (visible && !seeking) {
      seek.max = String(Math.floor(state.duration));
      seek.value = String(Math.floor(state.time));
      seek.disabled = !state.duration;
      seek.setAttribute(
        'aria-valuetext',
        `${clock(state.time)} of ${clock(state.duration)}`
      );
      setText('.time', clock(state.time));
      setText('.length', clock(state.duration));
    }
  }
  setText('.title', song?.title ?? emptyText(state));
  setText('.artist', song?.artist ?? '');
  const origin = publicationOrigin(song?.identifier);
  setText(
    '.status',
    state.error ||
      (state.loading && song ? 'Loading songs…' : '') ||
      state.status ||
      (song ? `@${song.publisher}${origin ? ` · ${origin}` : ''}` : '')
  );
  find('.status').classList.toggle('error', Boolean(state.error));
  if (state.playing !== drawn.playing) {
    playButton.innerHTML = state.playing ? PAUSE : PLAY;
    playButton.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  }
  playButton.classList.toggle(
    'busy',
    state.playing && !state.sounding && !state.error
  );
  if (state.volume !== drawn.volume) volume.value = String(state.volume);
  for (const button of sourceButtons)
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.source === (state.loading ?? state.source))
    );
  if (song !== drawnSong) {
    if (song?.id !== drawnSong?.id) void drawCover(song);
    drawnSong = song;
    drawMediaKeys(song);
  }
  if (state.queue !== drawn.queue || state.index !== drawn.index)
    drawList(state);
  if (state.queue[state.index]?.id !== shownId) {
    shownId = state.queue[state.index]?.id;
    showCurrent();
  }
  if (state.queue !== drawn.queue && !state.loading) loadedAt = Date.now();
  drawn = state;
  if (!state.loading) save(state);
};
const drawMediaKeys = (song?: SongSummary) => {
  if (!('mediaSession' in navigator) || typeof MediaMetadata !== 'function')
    return;
  navigator.mediaSession.metadata = song
    ? new MediaMetadata({ title: song.title, artist: song.artist })
    : null;
};

/* ---------- Player ---------- */
const player = new WidgetPlayer(
  {
    load: loadSource,
    claim: claimPlayback,
    describe: (song) =>
      fetchSongByIdentifier(song.publisher, song.identifier, {
        priority: 'background',
      }),
    open: ({ publisher, identifier }, update) =>
      new AudioPlaybackSession(
        () => new Audio(),
        (signal) => resolveSongStreamUrl(publisher, identifier, { signal }),
        (options) => prepareAudioRecovery(publisher, identifier, options),
        update
      ),
  },
  draw,
  {
    source: saved.source ?? 'latest',
    volume: saved.volume ?? 0.9,
    queue: (saved.source ?? 'latest') === 'latest' ? (saved.latest ?? []) : [],
  }
);
onPlaybackClaimed(() => {
  if (player.state.playing) player.pause();
});

const ask = (request: Record<string, unknown>) => {
  if (typeof qortalRequest !== 'function') return;
  // Some hosts never answer these; nothing here waits for them.
  void Promise.resolve(qortalRequest(request as never)).catch(() => undefined);
};
const openApp = () => {
  const song = player.song;
  ask({
    action: 'OPEN_NEW_TAB',
    qortalLink: `qortal://APP/Q-Music${
      song
        ? `/songs/${encodeURIComponent(song.publisher)}/${encodeURIComponent(song.identifier)}`
        : ''
    }`,
    navigateIfAlreadyOpen: true,
  });
};
find('.cover').setAttribute('aria-label', 'Open this song in Q-Music');
find('.cover').onclick = openApp;
find('.open').onclick = openApp;
playButton.onclick = () => player.toggle();
find('.next').onclick = () => player.next();
find('.previous').onclick = () => player.previous();
seek.oninput = () => {
  seeking = true;
  setText('.time', clock(Number(seek.value)));
};
seek.onchange = () => {
  seeking = false;
  player.seek(Number(seek.value));
};
volume.oninput = () => player.setVolume(Number(volume.value));
for (const button of sourceButtons)
  button.onclick = () => {
    const source = button.dataset.source as Source;
    // Shuffle is a request for music; the lists can be looked at first.
    void player.select(source, source === 'shuffle');
  };
if ('mediaSession' in navigator)
  for (const [action, run] of [
    ['play', () => player.play()],
    ['pause', () => player.pause()],
    ['nexttrack', () => player.next()],
    ['previoustrack', () => player.previous()],
  ] as const)
    try {
      navigator.mediaSession.setActionHandler(action, run);
    } catch {
      /* This browser does not know the key. */
    }

/* ---------- Hub and GO ---------- */
const setTheme = (theme: unknown) => {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
};
setTheme(params.get('theme'));
const fromHost = (event: MessageEvent) => {
  if (isTrustedHubMessage(event)) return true;
  // GO shows the widget in a frame that may be more than one level deep.
  for (let w: Window = window; w !== w.parent; w = w.parent)
    if (event.source === w.parent) return true;
  return false;
};
const refreshOld = () => {
  if (visible && Date.now() - loadedAt > REFRESH_AFTER_MS)
    if (player.state.source !== 'shuffle') void player.refresh();
};
addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object' || !fromHost(event)) return;
  const { action, theme, payload } = event.data;
  if (action === 'THEME_CHANGED') setTheme(theme);
  if (action === 'GO_WIDGET_VISIBILITY') {
    // Music goes on when the user leaves Home; only drawing stops.
    visible = Boolean(payload?.visible);
    document.documentElement.classList.toggle('hidden', !visible);
    drawn = { ...drawn, time: undefined };
    draw(player.state);
    refreshOld();
  }
});
addEventListener('storage', (event) => {
  if (
    player.state.source === 'favorites' &&
    (event.key === ACTIVE_LIBRARY_KEY || event.key?.startsWith(LIBRARY_PREFIX))
  )
    void player.refresh();
});
addEventListener('resize', showCurrent);
setInterval(refreshOld, REFRESH_AFTER_MS);

draw(player.state);
if (player.state.source !== 'shuffle') void player.select(player.state.source);
if (params.get('goWidget') === '1')
  ask({ action: 'GO_WIDGET_SET_SIZE', width: 'full', height: 248 });
