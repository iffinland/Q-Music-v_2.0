import { Chip, Divider, Menu, MenuItem } from '@mui/material';
import { useState } from 'react';
import { refreshAccount, selectAccountName, useGlobal } from '../../qortal';

/** Shows the active Qortal name and lets an account with several names switch. */
export const AccountMenu = () => {
  const { auth } = useGlobal();
  const names = auth?.names ?? [];
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const hasChoice = names.length > 1;
  const close = () => setAnchor(null);
  return (
    <>
      <Chip
        label={
          auth?.isLoadingUser
            ? 'Checking account…'
            : auth?.name
              ? `@${auth.name}${hasChoice ? ' ▾' : ''}`
              : auth?.address
                ? 'Wallet connected'
                : 'Guest mode'
        }
        onClick={(event) =>
          hasChoice ? setAnchor(event.currentTarget) : void refreshAccount()
        }
        title={hasChoice ? 'Choose your Qortal name' : 'Refresh Qortal account'}
        aria-haspopup={hasChoice ? 'menu' : undefined}
        sx={{
          maxWidth: { xs: 100, sm: 180 },
          '& .MuiChip-label': {
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          },
        }}
        color="primary"
        variant="outlined"
      />
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor) && hasChoice}
        onClose={close}
        slotProps={{ list: { 'aria-label': 'Your Qortal names' } }}
      >
        {names.map((name) => (
          <MenuItem
            key={name}
            role="menuitemradio"
            aria-checked={name === auth.name}
            selected={name === auth.name}
            onClick={() => {
              selectAccountName(name);
              close();
            }}
          >
            @{name}
          </MenuItem>
        ))}
        <Divider />
        <MenuItem
          onClick={() => {
            close();
            void refreshAccount();
          }}
        >
          Refresh account
        </MenuItem>
      </Menu>
    </>
  );
};
