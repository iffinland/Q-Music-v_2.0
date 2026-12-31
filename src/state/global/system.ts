import { atom } from 'jotai';

export enum EnumTheme {
  LIGHT = 1,
  DARK = 2,
}

// Only the theme button writes this. The older `qmusic20-theme` key was written on
// every start, so it cannot tell a choice from a default and is not read.
const STORAGE_KEY = 'qmusic-theme-choice';

const getInitialTheme = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'dark'
      ? EnumTheme.DARK
      : EnumTheme.LIGHT;
  } catch {
    return EnumTheme.LIGHT;
  }
};

export const themeAtom = atom<EnumTheme>(getInitialTheme());

export const persistThemePreference = (theme: EnumTheme) => {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      theme === EnumTheme.LIGHT ? 'light' : 'dark'
    );
  } catch {
    /* Theme still works in memory when storage is unavailable. */
  }
};
