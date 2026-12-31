import { isNodeFmIdentifier } from '../utils/mediaOrigin';

const comparable = (value: string) =>
  value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** NodeFM keeps the uploaded filename, usually "Artist - Title [id].mp3". */
export const detailsFromFilename = (
  filename?: string,
  title?: string
): { title?: string; artist?: string } => {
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
