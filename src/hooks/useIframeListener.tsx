import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { EnumTheme, themeAtom } from '../state/global/system';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { supportedLanguages } from '../i18n/i18n';
import {
  internalNavigationPath,
  isTrustedHubMessage,
} from '../utils/hubMessages';
export const useIframe = () => {
  const setTheme = useSetAtom(themeAtom),
    { i18n } = useTranslation(),
    navigate = useNavigate();
  // Q-Music starts in its own theme. Hub reports its theme when the app opens;
  // follow Hub only when that theme changes later.
  const hubTheme = useRef<unknown>(
    (window as unknown as { _qdnTheme?: string })._qdnTheme
  );
  useEffect(() => {
    const initial = window as unknown as {
      _qdnLang?: string;
    };
    if (initial._qdnLang && supportedLanguages.includes(initial._qdnLang))
      void i18n.changeLanguage(initial._qdnLang);
    const receive = (event: MessageEvent) => {
      if (!isTrustedHubMessage(event)) return;
      const data = event.data;
      if (data.action === 'NAVIGATE_TO_PATH') {
        const path = internalNavigationPath(data.path);
        if (!path) return;
        navigate(path);
        window.parent.postMessage(
          { action: 'NAVIGATION_SUCCESS', path },
          event.origin === 'null' ? '*' : event.origin
        );
      } else if (
        data.action === 'THEME_CHANGED' &&
        (data.theme === 'dark' || data.theme === 'light')
      ) {
        const known = hubTheme.current;
        hubTheme.current = data.theme;
        const changed = known !== undefined && known !== data.theme;
        if (changed)
          setTheme(data.theme === 'dark' ? EnumTheme.DARK : EnumTheme.LIGHT);
      } else if (
        data.action === 'LANGUAGE_CHANGED' &&
        typeof data.language === 'string' &&
        supportedLanguages.includes(data.language)
      )
        void i18n.changeLanguage(data.language);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [navigate, setTheme, i18n]);
  return { navigate };
};
