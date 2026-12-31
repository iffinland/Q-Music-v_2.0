import { Link } from 'react-router-dom';
import { LetterFilter } from '../components/common/LetterFilter';
import { compareText, letterGroup, searchMusic } from '../utils/musicSearch';
import { MediaCard } from '../components/common/MediaCard';
import {
  CardSkeletons,
  MediaGrid,
  MediaPagination,
} from '../components/common/MediaCollection';
import { usePlaylistPlayback } from '../hooks/usePlaylistPlayback';
import {
  Alert,
  Button,
  Box,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useDeferredValue, useMemo, useState } from 'react';
import { usePlaylistCatalog } from '../hooks/useCatalog';
import { playlistCatalog } from '../services/catalog';
import { usePlaylistCounts } from '../hooks/usePlaylistCounts';
import { emitMediaRefresh } from '../utils/mediaEvents';

export const PlaylistsPage = () => {
  const pageSize = 20;
  const [selection, setSelection] = useState({ key: '', page: 1 });
  const [titleLetter, setTitleLetter] = useState('ALL');
  const playlistPlayer = usePlaylistPlayback();
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'latest' | 'title' | 'tracks'>('latest');
  const { items: playlists, isLoading, complete, error } = usePlaylistCatalog();
  const deferredQuery = useDeferredValue(query);

  const { counts, isLoading: countsLoading } = usePlaylistCounts(
    playlists,
    sortBy === 'tracks'
  );
  const matchingPlaylists = useMemo(() => {
    const found = searchMusic(playlists, deferredQuery);
    if (sortBy === 'latest') return found;
    if (sortBy === 'title')
      return [...found].sort((left, right) =>
        compareText(left.title, right.title)
      );
    return found
      .map((item) => ({
        ...item,
        songCount: counts[item.id] ?? item.songCount,
      }))
      .sort((left, right) => (right.songCount ?? -1) - (left.songCount ?? -1));
  }, [deferredQuery, playlists, sortBy, counts]);
  const letters = useMemo(
    () => new Set(matchingPlaylists.map((item) => letterGroup(item.title))),
    [matchingPlaylists]
  );
  const visiblePlaylists = useMemo(
    () =>
      titleLetter === 'ALL'
        ? matchingPlaylists
        : matchingPlaylists.filter(
            (item) => letterGroup(item.title) === titleLetter
          ),
    [matchingPlaylists, titleLetter]
  );

  const queryKey = JSON.stringify([deferredQuery, sortBy, titleLetter]);
  const pageCount = Math.max(1, Math.ceil(visiblePlaylists.length / pageSize));
  const requestedPage = selection.key === queryKey ? selection.page : 1;
  const page = isLoading ? requestedPage : Math.min(requestedPage, pageCount);
  const pagePlaylists = visiblePlaylists.slice(
    (page - 1) * pageSize,
    page * pageSize
  );
  const changePage = (next: number) => {
    setSelection({ key: queryKey, page: next });
    document
      .getElementById('playlist-results')
      ?.scrollIntoView?.({ block: 'start' });
  };

  return (
    <Stack spacing={3}>
      <Stack spacing={0.5}>
        <Typography component="h1" variant="h2" sx={{ fontWeight: 800 }}>
          Explore playlists
        </Typography>
        <Typography color="text.secondary">
          Playlists from Q-Music and Ear-Bump.
        </Typography>
      </Stack>
      {error ? (
        <Alert
          severity="warning"
          action={
            <Button onClick={() => void playlistCatalog.reload()}>Retry</Button>
          }
        >
          {error} Showing the playlists loaded so far.
        </Alert>
      ) : null}
      {countsLoading ? (
        <Typography>
          Loading track counts. You can open a playlist now.
        </Typography>
      ) : null}
      <Button onClick={emitMediaRefresh} disabled={isLoading}>
        Refresh playlists
      </Button>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 2,
          p: 2,
          backgroundColor: 'var(--qm-surface-soft)',
        }}
      >
        <TextField
          label="Search playlists"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          fullWidth
          helperText="Filter by title, owner or description"
          size="small"
        />
        <TextField
          select
          label="Sort"
          value={sortBy}
          onChange={(event) =>
            setSortBy(event.target.value as 'latest' | 'title' | 'tracks')
          }
          sx={{ minWidth: { md: 220 } }}
          size="small"
        >
          <MenuItem value="latest">Latest</MenuItem>
          <MenuItem value="title">Title</MenuItem>
          <MenuItem value="tracks">Track count</MenuItem>
        </TextField>
      </Stack>
      <Button
        component={Link}
        to={`/search${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`}
        variant="outlined"
      >
        Search songs, artists and publishers
      </Button>
      <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">
          Jump by playlist title
        </Typography>
        <LetterFilter
          value={titleLetter}
          available={letters}
          onChange={setTitleLetter}
        />
      </Stack>
      {playlistPlayer.error ? (
        <Alert severity="warning">{playlistPlayer.error}</Alert>
      ) : null}
      <Typography role="status" variant="body2" color="text.secondary">
        {visiblePlaylists.length === playlists.length
          ? `${playlists.length} playlists`
          : `${visiblePlaylists.length} of ${playlists.length} playlists`}
        {isLoading ? ' · loading more…' : ''}
        {!isLoading && !complete ? ' · the list is incomplete' : ''}
      </Typography>
      <Box id="playlist-results" sx={{ scrollMarginTop: 90 }}>
        <MediaGrid kind="playlist">
          {isLoading && !pagePlaylists.length ? (
            <CardSkeletons />
          ) : (
            pagePlaylists.map((playlist) => (
              <MediaCard
                key={playlist.id}
                kind="playlist"
                item={playlist}
                busy={playlistPlayer.loadingId === playlist.id}
                onPlay={() => void playlistPlayer.play(playlist)}
              />
            ))
          )}
        </MediaGrid>
      </Box>
      {!isLoading && !pagePlaylists.length ? (
        <Typography color="text.secondary">No matching playlists.</Typography>
      ) : null}
      <MediaPagination
        page={page}
        pages={pageCount}
        more={false}
        busy={false}
        onChange={changePage}
      />
    </Stack>
  );
};
