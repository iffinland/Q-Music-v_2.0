import { useEffect, useRef, useState } from 'react';
import type { PlaylistSummary } from '../types/media';
import { resolvePlaylistSongCount } from '../services/playlists';

export const usePlaylistCounts = (
  playlists: PlaylistSummary[],
  enabled: boolean
) => {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(false);
  const known = useRef<Record<string, number>>({});
  const latest = useRef(playlists);
  latest.current = playlists;
  // The list object is rebuilt while titles arrive; its members matter here.
  const members = playlists.map((playlist) => playlist.id).join('\n');
  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    const controller = new AbortController();
    const waiting = latest.current.filter(
      (playlist) => known.current[playlist.id] === undefined
    );
    if (!waiting.length) {
      setIsLoading(false);
      return;
    }
    let index = 0;
    setIsLoading(true);
    const worker = async () => {
      while (!controller.signal.aborted && index < waiting.length) {
        const playlist = waiting[index++];
        try {
          const count = await resolvePlaylistSongCount(
            playlist.publisher,
            playlist.identifier,
            { signal: controller.signal, priority: 'background' }
          );
          known.current = { ...known.current, [playlist.id]: count };
          if (!controller.signal.aborted) setCounts(known.current);
        } catch {
          /* An unavailable count must not hide a playable playlist. */
        }
      }
    };
    void Promise.all([worker(), worker()]).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false);
    });
    return () => controller.abort();
  }, [enabled, members]);
  return { counts, isLoading };
};
