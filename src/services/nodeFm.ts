import type { SongSummary } from '../types/media';
import { isNodeFmIdentifier } from '../utils/mediaOrigin';
import { fetchQdnResource, getQdnResourceMetadata } from './qdn';
import { isAbortError, throwIfAborted, type ReadOptions } from './qdnRequests';

// NodeFM publishes audio without a description, and the node's search index does
// not list its title. The title is in the resource metadata; a listener's
// submission also has a JSON record with the artist and album.
interface Details {
  title?: string;
  artist?: string;
  album?: string;
}
const STORAGE_KEY = 'qmusic-nodefm-details-v1';
const MAX_DETAILS = 600;
const READ_TIMEOUT_MS = 8_000;
const SUBMISSION_PREFIX = 'nodefm-submission-audio-';

const text = (value: unknown) =>
  typeof value === 'string'
    ? value.trim().slice(0, 200) || undefined
    : undefined;

let details: Map<string, Details> | undefined;
const knownDetails = () => {
  if (details) return details;
  details = new Map();
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || '[]'
    );
    if (Array.isArray(saved))
      for (const row of saved) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        details.set(row[0], {
          title: text(row[1]),
          artist: text(row[2]),
          album: text(row[3]),
        });
      }
  } catch {
    /* Titles are read again when storage is unavailable. */
  }
  return details;
};
const saveDetails = () => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        [...knownDetails()].map(([id, item]) => [
          id,
          item.title,
          item.artist,
          item.album,
        ])
      )
    );
  } catch {
    /* Keep them in memory. */
  }
};

const comparable = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** NodeFM keeps the uploaded filename, usually "Artist - Title [id].mp3". */
export const detailsFromFilename = (
  filename?: string,
  title?: string
): Details => {
  const name = filename
    ?.replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/\s*\[[\w-]{11}\]$/, '')
    .replace(/_/g, ' ')
    .trim();
  if (!name) return { title };
  const split = name.indexOf(' - ');
  const left = split > 0 ? name.slice(0, split).trim() : '';
  const right = split > 0 ? name.slice(split + 3).trim() : '';
  if (!title)
    return left && right ? { title: right, artist: left } : { title: name };
  const wanted = comparable(title);
  return left && wanted && comparable(right).startsWith(wanted)
    ? { title, artist: left }
    : { title };
};

/** Station announcements are numbered jingles, not songs. */
export const isStationJingle = (song: { identifier: string; title: string }) =>
  isNodeFmIdentifier(song.identifier) &&
  /\bjingle\s*[-–#]?\s*\d+\s*$/i.test(song.title);

const readDetails = async (
  song: SongSummary,
  options: ReadOptions
): Promise<Details> => {
  const submission = song.identifier.startsWith(SUBMISSION_PREFIX)
    ? fetchQdnResource<Record<string, unknown>>(
        {
          service: 'JSON',
          name: song.publisher,
          identifier: song.identifier.replace(
            SUBMISSION_PREFIX,
            'nodefm-track-submission-'
          ),
        },
        options
      ).catch(() => null)
    : Promise.resolve(null);
  const metadata = await getQdnResourceMetadata(
    { service: 'AUDIO', name: song.publisher, identifier: song.identifier },
    options
  );
  const files = metadata?.files;
  const basic = detailsFromFilename(
    Array.isArray(files) ? text(files[0]) : undefined,
    text(metadata?.title)
  );
  const record = await submission;
  const audio = record?.audio as { identifier?: unknown } | undefined;
  if (!record || audio?.identifier !== song.identifier) return basic;
  return {
    title: text(record.title) || basic.title,
    artist: text(record.artist) || basic.artist,
    album: text(record.album),
  };
};

const describe = async (
  song: SongSummary,
  options: ReadOptions
): Promise<{ song: SongSummary; learned: boolean }> => {
  if (!isNodeFmIdentifier(song.identifier)) return { song, learned: false };
  const id = `${song.id}:${song.updated || song.created || 0}`;
  let known = knownDetails().get(id);
  let learned = false;
  if (!known) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, READ_TIMEOUT_MS);
    try {
      known = await readDetails(song, {
        priority: options.priority,
        signal: controller.signal,
      });
      if (known.title) {
        const all = knownDetails();
        if (all.size >= MAX_DETAILS) all.delete(all.keys().next().value!);
        all.set(id, known);
        learned = true;
      }
    } catch (error) {
      // One unreadable title must not hide the song or stop the whole page.
      if (isAbortError(error)) throwIfAborted(options.signal);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }
  if (!known?.title) return { song, learned };
  return {
    learned,
    song: {
      ...song,
      title: known.title,
      artist: known.artist || song.artist,
      album: known.album || song.album,
    },
  };
};

export const describeNodeFmSongs = async (
  songs: SongSummary[],
  options: ReadOptions = {}
): Promise<SongSummary[]> => {
  const results = await Promise.all(
    songs.map((song) => describe(song, options))
  );
  throwIfAborted(options.signal);
  if (results.some((result) => result.learned)) saveDetails();
  return results.map((result) => result.song);
};
