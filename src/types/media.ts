export interface QdnSearchResource {
  service?: string;
  latestSignature?: string;
  identifier?: string;
  name?: string;
  created?: number;
  updated?: number;
  status?: string;
  size?: number;
  title?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface SongSummary {
  tags?: string[];
  id: string;
  identifier: string;
  publisher: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  mood?: string;
  language?: string;
  notes?: string;
  publishedDate?: string;
  description?: string;
  created?: number;
  updated?: number;
  status?: string;
  service: 'AUDIO';
  mediaType: 'SONG';
  metadataRevision?: string;
}

export interface PlaylistSongReference {
  identifier: string;
  publisher: string;
  title?: string;
  artist?: string;
}

export interface PlaylistSummary {
  tags?: string[];
  id: string;
  identifier: string;
  publisher: string;
  title: string;
  description?: string;
  publishedDate?: string;
  created?: number;
  updated?: number;
  status?: string;
  songCount: number | null;
}

export interface PlaylistDetail extends PlaylistSummary {
  image?: string;
  songs: PlaylistSongReference[];
}
