export const NODEFM_SONG_PREFIXES = [
  'nodefm-audio-',
  'nodefm-submission-audio-',
] as const;
export const SONG_PREFIXES = [
  'enjoymusic_song_',
  'earbump_song_',
  ...NODEFM_SONG_PREFIXES,
] as const;
export const PLAYLIST_PREFIXES = [
  'enjoymusic_playlist_',
  'earbump_playlist_',
] as const;
export const isEarBumpIdentifier = (identifier?: string) =>
  Boolean(
    identifier &&
      ['earbump_song_', 'earbump_playlist_'].some(
        (prefix) =>
          identifier.startsWith(prefix) && identifier.length > prefix.length
      )
  );
export const isNodeFmIdentifier = (identifier?: string) =>
  NODEFM_SONG_PREFIXES.some(
    (prefix) =>
      identifier?.startsWith(prefix) && identifier.length > prefix.length
  );
/** The app that owns this publication when it is not Q-Music; edit it there. */
export const externalOrigin = (
  identifier?: string
): 'Ear-Bump' | 'NodeFM' | undefined =>
  isEarBumpIdentifier(identifier)
    ? 'Ear-Bump'
    : isNodeFmIdentifier(identifier)
      ? 'NodeFM'
      : undefined;
/** Where the cover of a song or playlist is published. */
export const coverResource = (identifier?: string) =>
  identifier && isNodeFmIdentifier(identifier)
    ? { service: 'IMAGE', identifier: identifier.replace('audio-', 'cover-') }
    : { service: 'THUMBNAIL', identifier };
export const publicationOrigin = (
  identifier?: string
): 'Ear-Bump' | 'NodeFM' | 'Q-Music' | undefined => {
  const external = externalOrigin(identifier);
  if (external) return external;
  if (
    identifier &&
    ['enjoymusic_song_', 'enjoymusic_playlist_'].some(
      (prefix) =>
        identifier.startsWith(prefix) && identifier.length > prefix.length
    )
  )
    return 'Q-Music';
  return undefined;
};
export const matchingMediaPrefix = (
  identifier: string,
  kind: 'song' | 'playlist'
) =>
  (kind === 'song' ? SONG_PREFIXES : PLAYLIST_PREFIXES).find((prefix) =>
    identifier.startsWith(prefix)
  ) || '';
// Ear-Bump embeds raster covers in playlist JSON. Never load arbitrary remote
// URLs or SVG/HTML from that field; keep list cards independent of payload reads.
export const safeEarBumpImage = (value: unknown): string | undefined =>
  typeof value === 'string' &&
  value.length <= 2 * 1024 * 1024 &&
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/i.test(value)
    ? value
    : undefined;
