import { Button, Stack } from '@mui/material';
import { LETTER_GROUPS } from '../../utils/musicSearch';

/** Letters without any item are disabled, so an empty page is never a surprise. */
export const LetterFilter = ({
  value,
  available,
  onChange,
}: {
  value: string;
  available: ReadonlySet<string>;
  onChange: (letter: string) => void;
}) => (
  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
    {['ALL', ...LETTER_GROUPS].map((letter) => (
      <Button
        key={letter}
        size="small"
        variant={value === letter ? 'contained' : 'outlined'}
        aria-pressed={value === letter}
        disabled={
          letter !== 'ALL' && value !== letter && !available.has(letter)
        }
        title={
          letter === 'Other' ? 'Other alphabets, such as Cyrillic' : undefined
        }
        onClick={() => onChange(letter)}
        sx={{ minWidth: 40, px: 0.75 }}
      >
        {letter === 'ALL' ? 'All' : letter}
      </Button>
    ))}
  </Stack>
);
