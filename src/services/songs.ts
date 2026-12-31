import { indexTags } from '../utils/musicSearch';
import {
  coverResource,
  isNodeFmIdentifier,
  matchingMediaPrefix,
} from '../utils/mediaOrigin';
import {
  MAX_AUTOMATIC_AUDIO_REUSE_BYTES,
  readBoundedAudio,
} from './boundedFile';
import { detailsFromFilename, isStationJingle } from './nodeFm';
import { describeResource, knownDetails, loadDetails } from './resourceDetails';
import { enrichKnownSong, metadataRevision } from './songDescriptors';
import {
  findExactQdnResource,
  getQdnResourceProperties,
  getQdnResourceUrl,
  shouldHideQdnResource,
} from './qdn';
import type { QdnSearchResource, SongSummary } from '../types/media';
import { buildTitleFromIdentifier } from '../utils/mediaTitles';
import { parseSongMetadata } from '../utils/songMetadata';
import { mediaKey } from '../utils/mediaIdentity';
import { throwIfAborted, type ReadOptions } from './qdnRequests';

const inferAudioExtension = (contentType?: string) => {
  if (!contentType) return 'mp3';
  if (contentType.includes('mpeg')) return 'mp3';
  if (contentType.includes('wav')) return 'wav';
  if (contentType.includes('ogg')) return 'ogg';
  if (contentType.includes('flac')) return 'flac';
  if (contentType.includes('aac')) return 'aac';
  return 'audio';
};

const inferAudioMimeType = (filename?: string, fallbackType?: string) => {
  if (fallbackType?.startsWith('audio/')) {
    return fallbackType;
  }

  const extension = filename?.split('.').pop()?.trim().toLowerCase();
  switch (extension) {
    case 'aac':
      return 'audio/aac';
    case 'flac':
      return 'audio/flac';
    case 'm4a':
      return 'audio/mp4';
    case 'mp3':
      return 'audio/mpeg';
    case 'ogg':
      return 'audio/ogg';
    case 'wav':
      return 'audio/wav';
    case 'webm':
      return 'audio/webm';
    default:
      return fallbackType || 'audio/mpeg';
  }
};

const resolveAudioFilename = (
  identifier: string,
  resourceFilename?: string,
  mimeType?: string
) => {
  const normalizedFilename = resourceFilename?.trim();
  if (normalizedFilename) {
    return normalizedFilename;
  }

  return `${identifier}.${inferAudioExtension(mimeType)}`;
};

export const mapSongResource = (
  listed: QdnSearchResource
): SongSummary | null => {
  const resource = describeResource(listed);
  if (shouldHideQdnResource(resource)) return null;
  const identifier =
    typeof resource.identifier === 'string' ? resource.identifier : '';
  const publisher = typeof resource.name === 'string' ? resource.name : '';
  if (!identifier || !publisher) return null;

  const parsedDescription = parseSongMetadata(
    typeof resource.metadata?.description === 'string'
      ? resource.metadata.description
      : resource.description
  );

  const metadataTitle =
    typeof resource.metadata?.title === 'string'
      ? resource.metadata.title.trim()
      : '';
  const resourceTitle =
    typeof resource.title === 'string' ? resource.title.trim() : '';

  const details = isNodeFmIdentifier(identifier)
    ? knownDetails(listed)
    : undefined;
  const fromFile = detailsFromFilename(details?.f, metadataTitle || undefined);
  // The index keeps only the start of a long title.
  const fullTitle = parsedDescription.title?.startsWith(metadataTitle)
    ? parsedDescription.title
    : undefined;
  const song = enrichKnownSong({
    id: mediaKey('AUDIO', publisher, identifier),
    identifier,
    publisher,
    title:
      fullTitle ||
      metadataTitle ||
      resourceTitle ||
      fromFile.title ||
      parsedDescription.title ||
      buildTitleFromIdentifier(
        identifier,
        matchingMediaPrefix(identifier, 'song')
      ),
    artist:
      parsedDescription.author || details?.a || fromFile.artist || publisher,
    album: parsedDescription.album || details?.l,
    genre: parsedDescription.genre,
    mood: parsedDescription.mood,
    language: parsedDescription.language,
    notes: parsedDescription.notes,
    description:
      typeof resource.metadata?.description === 'string'
        ? resource.metadata.description
        : undefined,
    publishedDate: parsedDescription.publishedDate,
    created: resource.created,
    updated: resource.updated,
    status: resource.status,
    service: 'AUDIO',
    mediaType: 'SONG',
    ...(indexTags(resource.metadata?.tags)?.length
      ? { tags: indexTags(resource.metadata?.tags) }
      : {}),
    metadataRevision: metadataRevision(
      typeof resource.metadata?.description === 'string'
        ? resource.metadata.description
        : resource.description
    ),
  });
  return isStationJingle(song) ? null : song;
};

export const fetchSongByIdentifier = async (
  publisher: string,
  identifier: string,
  options: ReadOptions = {}
): Promise<SongSummary | null> => {
  const resource = await findExactQdnResource(
    'AUDIO',
    publisher,
    identifier,
    options
  );
  if (!resource) return null;
  await loadDetails('AUDIO', resource, options);
  return mapSongResource(resource);
};

export const resolveSongArtwork = async (
  publisher: string,
  identifier: string
): Promise<string | null> => {
  const cover = coverResource(identifier);
  return getQdnResourceUrl(
    cover.service,
    publisher,
    cover.identifier || identifier
  );
};

export const loadExistingSongAudioFile = async (params: {
  publisher: string;
  identifier: string;
  onStatusChange?: (status: string) => void;
  signal?: AbortSignal;
}) => {
  params.onStatusChange?.('Looking up the current QDN audio file...');

  throwIfAborted(params.signal);
  const properties = await getQdnResourceProperties(
    { name: params.publisher, service: 'AUDIO', identifier: params.identifier },
    { signal: params.signal }
  );
  if (
    typeof properties?.size === 'number' &&
    properties.size > MAX_AUTOMATIC_AUDIO_REUSE_BYTES
  )
    throw new Error(
      'For audio larger than 64 MiB, select the original file from your device to save this edit.'
    );
  const resourceFilename =
    (typeof properties?.filename === 'string' && properties.filename.trim()) ||
    (typeof properties?.fileName === 'string' && properties.fileName.trim()) ||
    (typeof properties?.name === 'string' && properties.name.trim()) ||
    undefined;

  params.onStatusChange?.(
    'Waiting for the current QDN audio file to become available...'
  );
  const streamUrl = await resolveSongStreamUrl(
    params.publisher,
    params.identifier,
    {
      signal: params.signal,
      waitUntilReady: true,
      onStatusChange: (resourceStatus, progress) => {
        params.onStatusChange?.(
          progress
            ? `Loading the current QDN audio file (${progress}%)...`
            : `Loading the current QDN audio file: ${resourceStatus}...`
        );
      },
    }
  );

  if (!streamUrl) {
    throw new Error(
      'The current audio file could not be loaded. Select a replacement audio file to save changes.'
    );
  }

  params.onStatusChange?.(
    'Downloading the current QDN audio file for reuse...'
  );
  const controller = new AbortController();
  const abort = () => controller.abort();
  params.signal?.addEventListener('abort', abort, { once: true });
  if (params.signal?.aborted) controller.abort();
  const bytes = typeof properties?.size === 'number' ? properties.size : 0;
  const timer = setTimeout(
    () => controller.abort(),
    Math.min(30 * 60_000, 60_000 + (bytes / (128 * 1024)) * 1000)
  );
  let response: Response;
  try {
    response = await fetch(streamUrl, {
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (error) {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', abort);
    throw error;
  }
  if (!response.ok) {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', abort);
    throw new Error(
      'The current audio file could not be reused for this edit. Select a replacement audio file to save changes.'
    );
  }

  let blob: Blob;
  try {
    blob = await readBoundedAudio(response, controller.signal);
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', abort);
  }
  const mimeType = inferAudioMimeType(resourceFilename, blob.type);

  return new File(
    [blob],
    resolveAudioFilename(params.identifier, resourceFilename, mimeType),
    {
      type: mimeType,
    }
  );
};

export const resolveSongStreamUrl = async (
  publisher: string,
  identifier: string,
  options: ReadOptions & {
    waitUntilReady?: boolean;
    onStatusChange?: (status: string, progress?: number) => void;
  } = {}
): Promise<string | null> => {
  // Core's URL endpoint checks existence. The media request itself starts the
  // download/build; properties/build preflight would unnecessarily block Play.
  options.onStatusChange?.('Connecting');
  return getQdnResourceUrl('AUDIO', publisher, identifier, {
    ...options,
    priority: 'playback',
    retries: 1,
  });
};
