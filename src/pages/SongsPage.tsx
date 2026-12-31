import { LetterFilter } from '../components/common/LetterFilter';
import { compareText, letterGroup, searchMusic } from '../utils/musicSearch';
import { Link } from 'react-router-dom';
import { MediaCard } from '../components/common/MediaCard';
import {
  CardSkeletons,
  MediaGrid,
  MediaPagination,
} from '../components/common/MediaCollection';
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useDeferredValue, useMemo, useState } from 'react';
import { useLibrary } from '../hooks/useLibrary';
import { useMiniPlayer } from '../hooks/useMiniPlayer';
import { useSongCatalog } from '../hooks/useCatalog';
import { songCatalog } from '../services/catalog';
import { emitMediaRefresh } from '../utils/mediaEvents';
import { songQueue } from '../utils/songQueue';
import type { SongSummary } from '../types/media';

type FilterField = 'publisher' | 'genre' | 'language';

/** "Rock" and "rock" are one choice. */
const sameValue = (value?: string) => (value || '').trim().toLowerCase();
const getUniqueValues = (songs: SongSummary[], key: FilterField) => {
  const values = new Map<string, string>();
  for (const song of songs) {
    const id = sameValue(song[key]);
    if (id && !values.has(id)) values.set(id, song[key]!.trim());
  }
  return [...values.values()].sort(compareText);
};

export const SongsPage = () => {
  const pageSize = 20;
  const [selection, setSelection] = useState({ key: '', page: 1 });
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'latest' | 'title' | 'artist'>('latest');
  const [letter, setLetter] = useState<string>('ALL');
  const [letterField, setLetterField] = useState<'artist' | 'title'>('artist');
  const [selectedGenre, setSelectedGenre] = useState<string>('ALL');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('ALL');
  const [selectedPublisher, setSelectedPublisher] = useState<string>('ALL');
  const { items: songs, isLoading, complete, error } = useSongCatalog();
  const { addRecentSong } = useLibrary();
  const { playQueue } = useMiniPlayer();
  const deferredQuery = useDeferredValue(query);

  const genreOptions = useMemo(() => getUniqueValues(songs, 'genre'), [songs]);
  const languageOptions = useMemo(
    () => getUniqueValues(songs, 'language'),
    [songs]
  );
  const publisherOptions = useMemo(
    () => getUniqueValues(songs, 'publisher'),
    [songs]
  );

  // Everything except the letter, so that the letters show where songs are.
  const matchingSongs = useMemo(() => {
    const found = searchMusic(songs, deferredQuery).filter(
      (song) =>
        (selectedGenre === 'ALL' ||
          sameValue(song.genre) === sameValue(selectedGenre)) &&
        (selectedLanguage === 'ALL' ||
          sameValue(song.language) === sameValue(selectedLanguage)) &&
        (selectedPublisher === 'ALL' ||
          sameValue(song.publisher) === sameValue(selectedPublisher))
    );
    if (sortBy === 'latest') return found;
    return [...found].sort(
      (left, right) =>
        compareText(left[sortBy], right[sortBy]) ||
        compareText(left.title, right.title)
    );
  }, [
    deferredQuery,
    selectedGenre,
    selectedLanguage,
    selectedPublisher,
    songs,
    sortBy,
  ]);
  const letters = useMemo(
    () => new Set(matchingSongs.map((song) => letterGroup(song[letterField]))),
    [matchingSongs, letterField]
  );
  const visibleSongs = useMemo(
    () =>
      letter === 'ALL'
        ? matchingSongs
        : matchingSongs.filter(
            (song) => letterGroup(song[letterField]) === letter
          ),
    [matchingSongs, letter, letterField]
  );
  const queryKey = JSON.stringify([
    deferredQuery,
    sortBy,
    letter,
    letterField,
    selectedGenre,
    selectedLanguage,
    selectedPublisher,
  ]);
  const pageCount = Math.max(1, Math.ceil(visibleSongs.length / pageSize));
  const requestedPage = selection.key === queryKey ? selection.page : 1;
  const page = isLoading ? requestedPage : Math.min(requestedPage, pageCount);
  const pageSongs = visibleSongs.slice((page - 1) * pageSize, page * pageSize);
  const changePage = (next: number) => {
    setSelection({ key: queryKey, page: next });
    document
      .getElementById('song-results')
      ?.scrollIntoView?.({ block: 'start' });
  };
  const handlePreview = (trackId: string) => {
    const index = pageSongs.findIndex((track) => track.id === trackId);
    if (index < 0) return;
    addRecentSong(pageSongs[index]);
    playQueue(songQueue(pageSongs), index);
  };

  return (
    <Stack spacing={3}>
      <Stack spacing={0.5}>
        <Typography component="h1" variant="h2" sx={{ fontWeight: 800 }}>
          Discover music
        </Typography>
        <Typography color="text.secondary">
          Browse songs, find your favorites and listen.
        </Typography>
      </Stack>
      {error ? (
        <Alert
          severity="warning"
          action={
            <Button onClick={() => void songCatalog.reload()}>Retry</Button>
          }
        >
          {error} Showing the songs loaded so far.
        </Alert>
      ) : null}
      <Button onClick={emitMediaRefresh} disabled={isLoading}>
        Refresh songs
      </Button>
      <Stack
        direction="row"
        flexWrap="wrap"
        useFlexGap
        spacing={1.5}
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 2,
          p: 2,
          backgroundColor: 'var(--qm-surface-soft)',
        }}
      >
        <TextField
          label="Search songs"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          sx={{ flex: '1 1 240px' }}
          helperText="Search by title, artist, username, genre, album, mood, language, notes and other song details"
          size="small"
        />
        <TextField
          select
          label="Sort"
          value={sortBy}
          onChange={(event) =>
            setSortBy(event.target.value as 'latest' | 'title' | 'artist')
          }
          sx={{ flex: '1 1 140px' }}
          size="small"
        >
          <MenuItem value="latest">Latest</MenuItem>
          <MenuItem value="title">Title</MenuItem>
          <MenuItem value="artist">Artist</MenuItem>
        </TextField>
        <TextField
          select
          label="Genre"
          value={selectedGenre}
          onChange={(event) => setSelectedGenre(event.target.value)}
          sx={{ flex: '1 1 140px' }}
          size="small"
        >
          <MenuItem value="ALL">All genres</MenuItem>
          {genreOptions.map((genre) => (
            <MenuItem key={genre} value={genre}>
              {genre}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Language"
          value={selectedLanguage}
          onChange={(event) => setSelectedLanguage(event.target.value)}
          sx={{ flex: '1 1 140px' }}
          size="small"
        >
          <MenuItem value="ALL">All languages</MenuItem>
          {languageOptions.map((language) => (
            <MenuItem key={language} value={language}>
              {language}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Publisher"
          value={selectedPublisher}
          onChange={(event) => setSelectedPublisher(event.target.value)}
          sx={{ flex: '1 1 140px' }}
          size="small"
        >
          <MenuItem value="ALL">All publishers</MenuItem>
          {publisherOptions.map((publisher) => (
            <MenuItem key={publisher} value={publisher}>
              {publisher}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      <Button
        component={Link}
        to={`/search${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`}
        variant="outlined"
      >
        Search playlists, artists and publishers
      </Button>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            First letter of
          </Typography>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={letterField}
            onChange={(_, value: 'artist' | 'title' | null) => {
              if (!value) return;
              setLetterField(value);
              setLetter('ALL');
            }}
            aria-label="First letter of"
          >
            <ToggleButton value="artist">Artist</ToggleButton>
            <ToggleButton value="title">Song title</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <LetterFilter value={letter} available={letters} onChange={setLetter} />
      </Stack>
      <Typography role="status" variant="body2" color="text.secondary">
        {visibleSongs.length === songs.length
          ? `${songs.length} songs`
          : `${visibleSongs.length} of ${songs.length} songs`}
        {isLoading ? ' · loading more…' : ''}
        {!isLoading && !complete ? ' · the list is incomplete' : ''}
      </Typography>
      <Box id="song-results" sx={{ scrollMarginTop: 90 }}>
        <MediaGrid>
          {isLoading && !pageSongs.length ? (
            <CardSkeletons />
          ) : (
            pageSongs.map((track) => (
              <MediaCard
                key={track.id}
                kind="song"
                item={track}
                onPlay={() => handlePreview(track.id)}
              />
            ))
          )}
        </MediaGrid>
      </Box>
      {!isLoading && !pageSongs.length ? (
        <Typography color="text.secondary">No matching songs.</Typography>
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
