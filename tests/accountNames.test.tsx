import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '../src/components/shell/AccountMenu';
import { accountSnapshot, refreshAccount, sendQort } from '../src/qortal/store';

const native = vi.fn();
let account: Record<string, unknown>;
let names: unknown;
let counter = 0;
beforeEach(() => {
  account = { address: `Names-${++counter}`, publicKey: 'key' };
  names = [{ name: 'Alice' }, { name: 'Alice Radio' }];
  native.mockReset();
  native.mockImplementation(async (p) => {
    if (p.action === 'GET_USER_ACCOUNT') return account;
    if (p.action === 'GET_PRIMARY_NAME') return 'Alice';
    if (p.action === 'GET_ACCOUNT_NAMES') return names;
    throw new Error('Unexpected ' + p.action);
  });
  vi.stubGlobal('qortalRequest', native);
  vi.stubGlobal('qortalRequestWithTimeout', native);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('accounts with several names', () => {
  it('lets the user pick a name, remembers it for that wallet only and needs no approval', async () => {
    const user = userEvent.setup();
    await refreshAccount();
    render(<AccountMenu />);
    native.mockClear();
    await user.click(screen.getByRole('button', { name: /@Alice/ }));
    await user.click(
      await screen.findByRole('menuitemradio', { name: '@Alice Radio' })
    );
    expect(accountSnapshot().name).toBe('Alice Radio');
    expect(native).not.toHaveBeenCalled();
    await refreshAccount();
    expect(accountSnapshot().name).toBe('Alice Radio');
    account = { address: `Other-${counter}` };
    await refreshAccount();
    expect(accountSnapshot().name).toBe('Alice');
  });
  it('starts with the name chosen in Hub, not the primary name', async () => {
    account = { ...account, name: 'Alice Radio', primaryName: 'Alice' };
    await refreshAccount();
    expect(accountSnapshot().name).toBe('Alice Radio');
  });
  it('drops a remembered name that the wallet no longer owns', async () => {
    localStorage.setItem(
      'qmusic-account-names',
      JSON.stringify({ [String(account.address)]: 'Sold name' })
    );
    await refreshAccount();
    expect(accountSnapshot().name).toBe('Alice');
  });
  it('still signs in when the list of names cannot be read', async () => {
    names = { error: 'Unavailable' };
    await refreshAccount();
    expect(accountSnapshot()).toMatchObject({
      name: 'Alice',
      names: ['Alice'],
    });
  });
});

describe('payments', () => {
  it('waits longer than the Hub window and does not call a timeout a failure', async () => {
    native.mockRejectedValue({ error: 'The request timed out' });
    await expect(sendQort('Wallet', 1, 'Failed.')).rejects.toThrow(
      'may still go through'
    );
    expect(native).toHaveBeenCalledTimes(1);
    expect(native.mock.calls[0][1]).toBeGreaterThan(5 * 60_000);
  });
  it('keeps the reason that Hub gave', async () => {
    native.mockRejectedValue({ error: 'User declined request' });
    await expect(sendQort('Wallet', 1, 'Failed.')).rejects.toThrow(
      'User declined request'
    );
  });
});
