import type { QdnSearchResource } from '../types/media';
import { isNodeFmIdentifier } from '../utils/mediaOrigin';
import { fetchQdnResource, getQdnResourceMetadata } from './qdn';
import { throwIfAborted, type ReadOptions } from './qdnRequests';

// Nodes list many publications without their title and artist, although the node
// can return them one by one. They come from three places, cheapest first: the
// file shipped with the app, this device's storage, and a read from the node.
export interface ResourceDetails {
  /** title */ t?: string;
  /** description */ d?: string;
  /** tags */ g?: string[];
  /** filename (NodeFM only) */ f?: string;
  /** artist from a NodeFM submission record */ a?: string;
  /** album from a NodeFM submission record */ l?: string;
}
type DetailsTable = Record<string, ResourceDetails>;

const STORAGE_KEY = 'qmusic-details-v1';
const MAX_STORED = 2_000;
const READ_TIMEOUT_MS = 8_000;
const RETRY_AFTER_MS = 6 * 60 * 60_000;
const SUBMISSION_PREFIX = 'nodefm-submission-audio-';

const text = (value: unknown, max = 600) =>
  typeof value === 'string'
    ? value.trim().slice(0, max) || undefined
    : undefined;

/** A changed publication has another signature, so old details never apply to it. */
const detailsKey = (resource: QdnSearchResource) =>
  resource.latestSignature?.slice(0, 12) ||
  `${resource.name?.toLowerCase()}:${resource.identifier}:${resource.updated || resource.created || 0}`;

let shipped: DetailsTable = {};
let shippedLoad: Promise<void> | undefined;
export const loadShippedDetails = () =>
  (shippedLoad ??= import('../data/music-details.json')
    .then((module) => {
      shipped = module.default as DetailsTable;
    })
    .catch(() => undefined));

let stored: Map<string, ResourceDetails> | undefined;
let failures = new Map<string, number>();
const storedDetails = () => {
  if (stored) return stored;
  stored = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    for (const [key, value] of Object.entries(saved.details ?? {}))
      if (value && typeof value === 'object')
        stored.set(key, value as ResourceDetails);
    failures = new Map(
      Object.entries(saved.failures ?? {}).filter(
        (row): row is [string, number] => typeof row[1] === 'number'
      )
    );
  } catch {
    /* Details are read again when storage is unavailable. */
  }
  return stored;
};
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const save = () => {
  saveTimer ??= setTimeout(() => {
    saveTimer = undefined;
    try {
      // The app and its Home widget share this; keep what the other one learned.
      const other = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      const details = storedDetails();
      for (const [key, value] of Object.entries(other.details ?? {}))
        if (value && typeof value === 'object' && !details.has(key))
          details.set(key, value as ResourceDetails);
    } catch {
      /* An unreadable cache is replaced. */
    }
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          details: Object.fromEntries([...storedDetails()].slice(-MAX_STORED)),
          failures: Object.fromEntries([...failures].slice(-MAX_STORED)),
        })
      );
    } catch {
      /* Keep them in memory. */
    }
  }, 2_000);
};

export const knownDetails = (
  resource: QdnSearchResource
): ResourceDetails | undefined => {
  const key = detailsKey(resource);
  return storedDetails().get(key) ?? shipped[key];
};
export const needsDetails = (resource: QdnSearchResource) =>
  !text(resource.metadata?.title) && !knownDetails(resource);
export const mayReadDetails = (resource: QdnSearchResource) => {
  if (!needsDetails(resource)) return false;
  return (
    Date.now() - (failures.get(detailsKey(resource)) ?? 0) > RETRY_AFTER_MS
  );
};

/** The resource with its known title, description and tags filled in. */
export const describeResource = (
  resource: QdnSearchResource
): QdnSearchResource => {
  if (text(resource.metadata?.title)) return resource;
  const known = knownDetails(resource);
  return known
    ? {
        ...resource,
        metadata: {
          ...resource.metadata,
          title: known.t,
          description: known.d,
          tags: known.g,
        },
      }
    : resource;
};

const read = async (
  service: string,
  resource: { name: string; identifier: string },
  options: ReadOptions
): Promise<ResourceDetails | null> => {
  const { name, identifier } = resource;
  const submission = identifier.startsWith(SUBMISSION_PREFIX)
    ? fetchQdnResource<Record<string, unknown>>(
        {
          service: 'JSON',
          name,
          identifier: identifier.replace(
            SUBMISSION_PREFIX,
            'nodefm-track-submission-'
          ),
        },
        options
      ).catch(() => null)
    : null;
  const metadata = await getQdnResourceMetadata(
    { service, name, identifier },
    options
  );
  const record = await submission;
  const own =
    (record?.audio as { identifier?: unknown } | undefined)?.identifier ===
    identifier;
  const tags = Array.isArray(metadata?.tags)
    ? metadata.tags.filter((tag): tag is string => typeof tag === 'string')
    : [];
  const details: ResourceDetails = {
    t: (own && text(record?.title)) || text(metadata?.title),
    d: text(metadata?.description),
    g: tags.length ? tags : undefined,
    f:
      isNodeFmIdentifier(identifier) && Array.isArray(metadata?.files)
        ? text(metadata.files[0])
        : undefined,
    a: own ? text(record?.artist, 200) : undefined,
    l: own ? text(record?.album, 200) : undefined,
  };
  return details.t || details.f ? details : null;
};

/** Reads one publication's details. Unreadable details are not an error. */
export const loadDetails = async (
  service: string,
  resource: QdnSearchResource,
  options: ReadOptions = {}
): Promise<boolean> => {
  const { name, identifier } = resource;
  if (!name || !identifier || !needsDetails(resource)) return false;
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  if (options.signal?.aborted) abort();
  const timer = setTimeout(abort, READ_TIMEOUT_MS);
  const key = detailsKey(resource);
  try {
    const details = await read(
      service,
      { name, identifier },
      { priority: options.priority, signal: controller.signal }
    );
    if (details) {
      storedDetails().set(key, details);
      failures.delete(key);
      save();
      return true;
    }
  } catch {
    throwIfAborted(options.signal);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
  failures.set(key, Date.now());
  save();
  return false;
};

/** Tests start without remembered details. */
export const forgetDetails = () => {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  stored = undefined;
  failures = new Map();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Nothing was stored. */
  }
};
