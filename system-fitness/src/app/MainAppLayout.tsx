import { Outlet, useLocation } from 'react-router-dom';
import type { Rank } from '../domain/types';
import { FloatingChat } from '../components';
import { getRankTheme } from '../lib/rankColors';
import { readProgression } from '../services/sessionPersistence';

const HIDDEN_EXACT_PATHS = ['/exam/active', '/exam/pass', '/exam/cinematic', '/level-up', '/achievement'];

function isActiveSessionPath(pathname: string): boolean {
  return pathname.startsWith('/session/') && pathname !== '/session/focus' && pathname !== '/session/complete';
}

function shouldHideFloatingChat(pathname: string): boolean {
  return HIDDEN_EXACT_PATHS.includes(pathname) || isActiveSessionPath(pathname);
}

export function MainAppLayout() {
  const location = useLocation();
  const progression = readProgression();
  const rank = (progression.rank ?? 'E') as Rank;
  const theme = getRankTheme(rank);
  const chatVisible = !shouldHideFloatingChat(location.pathname);

  return (
    <>
      <Outlet />
      <FloatingChat rankColor={theme.c} rankKey={rank} visible={chatVisible} />
    </>
  );
}
