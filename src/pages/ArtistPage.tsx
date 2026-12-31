import { CatalogMirrorButton } from '../components/mirroring/CatalogMirrorButton';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { MediaSection } from '../components/common/MediaSection';
import { useSongCatalog } from '../hooks/useCatalog';
import { useMiniPlayer } from '../hooks/useMiniPlayer';
import { useLibrary } from '../hooks/useLibrary';
import { songCatalog } from '../services/catalog';
import { artistNameKey } from '../utils/creators';
import { songQueue } from '../utils/songQueue';

const ArtistCatalog = ({ name }: { name: string }) => {
  const { items, isLoading, complete, error } = useSongCatalog();
  const songs = useMemo(() => {
    const key = artistNameKey(name);
    return items.filter((song) => artistNameKey(song.artist) === key);
  }, [items, name]);
  const { playQueue } = useMiniPlayer();
  const { addRecentSong } = useLibrary();
  return (
    <Stack spacing={3}>
      <Typography
        component="h1"
        variant="h2"
        sx={{ fontWeight: 800, overflowWrap: 'anywhere' }}
      >
        {name}
      </Typography>
      <Typography color="text.secondary">
        Songs credited to this artist name, across publishers. Names come from
        publication metadata; this is not a verified artist account.
      </Typography>
      <CatalogMirrorButton
        kind="artist"
        name={name}
        publishers={songs.map((song) => song.publisher)}
        incomplete={!complete}
      />
      {error ? <Alert severity="warning">{error}</Alert> : null}
      <Typography role="status" variant="body2" color="text.secondary">
        {isLoading
          ? `Loading the song list… ${songs.length} found so far.`
          : `${songs.length} found among ${items.length} songs.`}
      </Typography>
      <MediaSection
        title="Artist Songs"
        kind="song"
        items={songs}
        isLoading={isLoading}
        emptyText="No indexed songs found with this artist name."
        onPlay={(song, visible) => {
          addRecentSong(song);
          playQueue(
            songQueue(visible),
            visible.findIndex((item) => item.id === song.id)
          );
        }}
      />
      <Button
        disabled={isLoading}
        onClick={() => void songCatalog.reload()}
        sx={{ alignSelf: 'flex-start' }}
      >
        Refresh artist
      </Button>
    </Stack>
  );
};
export const ArtistPage = () => {
  const name = useParams().artist?.trim() || '';
  return name ? (
    <ArtistCatalog key={artistNameKey(name)} name={name} />
  ) : (
    <Alert severity="warning">An artist name is required.</Alert>
  );
};
