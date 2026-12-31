import type { PlaylistSummary, SongSummary } from '../types/media';
import { artistNameKey } from './creators';
import { publicationOrigin } from './mediaOrigin';
import { parseSongMetadata } from './songMetadata';

const spaced = (value: string) => value.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * Letter case, accents and punctuation do not matter: "beyonce" finds "Beyoncé",
 * "acdc" and "ac dc" find "AC/DC", "dont" finds "Don't".
 */
export const normalizeSearch = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\p{M}'’‘`´]/gu, '')
    .toLowerCase()
    .replace(/\bnode[\s_-]*fm\b/g, 'nodefm')
    .replace(/\bear[\s_-]*bump\b/g, 'earbump')
    .replace(/\bq[\s_-]*music\b/g, 'qmusic');
// Cyrillic titles are also found by their usual Latin spelling.
const LATIN: Record<string, string> = Object.fromEntries(
  'а a б b в v г g д d е e ж zh з z и i к k л l м m н n о o п p р r с s т t у u ф f х h ц ts ч ch ш sh щ sch ъ - ы y ь - э e ю yu я ya і i є e ґ g'
    .split(' ')
    .reduce<[string, string][]>((pairs, part, i, all) => {
      if (i % 2 === 0) pairs.push([part, all[i + 1].replace('-', '')]);
      return pairs;
    }, [])
);
const inLatin = (text: string) =>
  /[а-яєіґ]/.test(text)
    ? text.replace(/[а-яєіґ]/g, (letter) => LATIN[letter] ?? letter)
    : '';
const searchableText = (value: string) => {
  const text = normalizeSearch(value);
  const joined = text
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}][^\p{L}\p{N}]+[\p{L}\p{N}]/u.test(word))
    .map((word) => word.replace(/[^\p{L}\p{N}]+/gu, ''));
  return [spaced(text), ...joined, inLatin(spaced(text))].join(' ').trim();
};
const searchTerms = (query: string) =>
  spaced(normalizeSearch(query)).split(' ').filter(Boolean);
export const matchesMusicText = (text: string, query: string) => {
  const haystack = searchableText(text);
  return searchTerms(query).every((word) => haystack.includes(word));
};

const joinFields = (values: (string | undefined)[]) =>
  values.filter(Boolean).join(' ');
/** Song descriptions hold encoded fields that are searched separately. */
const plainDescription = (description?: string) =>
  description &&
  !/(?:^|;)\s*(?:v|rev)=/.test(description) &&
  !Object.keys(parseSongMetadata(description)).length
    ? description
    : undefined;
export const buildSongSearchText = (song: SongSummary) =>
  joinFields([
    song.title,
    song.artist,
    song.publisher,
    song.album,
    song.genre,
    song.mood,
    song.language,
    song.notes,
    song.publishedDate,
    plainDescription(song.description),
    ...(song.tags || []),
  ]);
export const buildPlaylistSearchText = (playlist: PlaylistSummary) =>
  joinFields([
    playlist.title,
    playlist.publisher,
    playlist.description,
    playlist.publishedDate,
    ...(playlist.tags || []),
  ]);

interface Indexed {
  text: string;
  title: string;
  artist: string;
  origin: string;
}
const index = new WeakMap<object, Indexed>();
const indexed = (item: SongSummary | PlaylistSummary): Indexed => {
  let entry = index.get(item);
  if (!entry) {
    entry = {
      text: searchableText(
        'artist' in item
          ? buildSongSearchText(item)
          : buildPlaylistSearchText(item)
      ),
      title: spaced(normalizeSearch(item.title)),
      artist: 'artist' in item ? spaced(normalizeSearch(item.artist)) : '',
      // The app's name finds its publications, but only as a whole word.
      origin: normalizeSearch(publicationOrigin(item.identifier) || ''),
    };
    index.set(item, entry);
  }
  return entry;
};
/** Matching items in their given order, or the best title matches first. */
export const searchMusic = <T extends SongSummary | PlaylistSummary>(
  items: T[],
  query: string,
  order: 'given' | 'relevance' = 'given'
): T[] => {
  const terms = searchTerms(query);
  if (!terms.length) return query.trim() ? [] : items;
  const exact = query.trim();
  const found = items.filter((item) => {
    const entry = indexed(item);
    return (
      item.identifier === exact ||
      terms.every((term) => entry.text.includes(term) || entry.origin === term)
    );
  });
  if (order === 'given') return found;
  const phrase = terms.join(' ');
  const rank = (item: T) => {
    const { title, artist } = indexed(item);
    if (title === phrase || artist === phrase) return 0;
    if (title.startsWith(phrase) || artist.startsWith(phrase)) return 1;
    if (title.includes(phrase) || artist.includes(phrase)) return 2;
    if (terms.every((term) => `${title} ${artist}`.includes(term))) return 3;
    return 4;
  };
  return found
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .map((row) => row.item);
};

export const DIGITS = '0–9';
export const OTHER_LETTERS = 'Other';
export const LETTER_GROUPS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  DIGITS,
  OTHER_LETTERS,
];
/** "Élan" is under E, "'Heroes'" under H, "50 Cent" under 0–9, "Света" under Other. */
export const letterGroup = (value: string) => {
  const first = spaced(normalizeSearch(value)).charAt(0).toUpperCase();
  if (/[A-Z]/.test(first)) return first;
  return /\p{N}/u.test(first) ? DIGITS : OTHER_LETTERS;
};
const collator = new Intl.Collator(undefined, {
  sensitivity: 'base',
  numeric: true,
});
export const compareText = (a: string, b: string) => collator.compare(a, b);

export const indexTags = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? value
        .filter(
          (tag): tag is string => typeof tag === 'string' && Boolean(tag.trim())
        )
        .map((tag) => tag.trim())
    : undefined;
export interface CreatorResult {
  name: string;
  songs: number;
  playlists: number;
}
export const searchCreators = (
  songs: SongSummary[],
  playlists: PlaylistSummary[],
  query: string,
  kind: 'artist' | 'publisher'
): CreatorResult[] => {
  const groups = new Map<string, CreatorResult | null>();
  const add = (name: string, type: 'songs' | 'playlists') => {
    const key = artistNameKey(name);
    if (!key) return;
    let value = groups.get(key);
    if (value === undefined) {
      value = matchesMusicText(name, query)
        ? { name: name.trim(), songs: 0, playlists: 0 }
        : null;
      groups.set(key, value);
    }
    if (value) value[type]++;
  };
  songs.forEach((song) =>
    add(kind === 'artist' ? song.artist : song.publisher, 'songs')
  );
  if (kind === 'publisher')
    playlists.forEach((playlist) => add(playlist.publisher, 'playlists'));
  return [...groups.values()]
    .filter((value): value is CreatorResult => Boolean(value))
    .sort((a, b) => compareText(a.name, b.name));
};
