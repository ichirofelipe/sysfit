import { useLayoutEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import type { Rank } from '../domain/types';
import { Hub } from '../components/Hub/Hub';
import { FloatingChat } from '../components';
import { getRankTheme } from '../lib/rankColors';
import { readProgression } from '../services/sessionPersistence';

const HIDDEN_EXACT_PATHS = ['/arena/dungeon','/social/share','/exam/active', '/exam/pass', '/exam/cinematic', '/level-up', '/achievement'];

function isActiveSessionPath(pathname: string): boolean {
  return pathname.startsWith('/session/') && pathname !== '/session/focus' && pathname !== '/session/complete';
}

function shouldHideFloatingChat(pathname: string): boolean {
  return HIDDEN_EXACT_PATHS.includes(pathname) || isActiveSessionPath(pathname) || /^\/rooms\/(public|clan)\/?$/.test(pathname);
}

export function MainAppLayout() {
  const location = useLocation();
  const assessmentView=location.pathname==='/recalibration'?location.search:'';
  useLayoutEffect(() => {
    // Each screen starts at its header, even after following the last link on a long page.
    const page = document.scrollingElement ?? document.documentElement;
    page.scrollTop = 0;
  }, [location.pathname,assessmentView]);
  const progression = readProgression();
  const rank = (progression.rank ?? 'E') as Rank;
  const theme = getRankTheme(rank);
  const path = location.pathname;
  const chatVisible = !shouldHideFloatingChat(path);
  const secondary = /^\/(social|stats|fatigue|premium|level|trust-badge|empty|error)(\/|$)/.test(path)
    && path !== '/premium/store' && path !== '/social/share';
  const toolbar = secondary || !['/social/share','/session/complete'].includes(path);

  return (
    <>
      {secondary ? <Hub><div data-secondary=""><Outlet /></div></Hub> : <Outlet />}
      {chatVisible && rank !== 'E' && <FloatingChat toolbar={toolbar} rankColor={theme.c} rankKey={rank} visible />}
    </>
  );
}
