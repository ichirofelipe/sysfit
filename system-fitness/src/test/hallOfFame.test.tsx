import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { HallOfFameScreen } from '../screens/social/HallOfFameScreen';

const query = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(),
  lte: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  returns: vi.fn(),
}));
vi.mock('../lib/supabase', () => ({ getSupabaseBrowserClient: () => ({ from: () => query }) }));
vi.mock('../components', () => ({
  AppShell: ({ children }: { children: ReactNode }) => <>{children}</>,
  RankSigil: () => null,
}));
vi.mock('../services/sessionPersistence', () => ({ readProgression: () => ({ rank: 'S' }) }));
vi.mock('../stores/useAuthStore', () => ({
  useAuthStore: (select: (state: { currentUser: { id: string } }) => string) => select({ currentUser: { id: 'me' } }),
}));

it('uses the original place for the first visible hunter and their own standing on each Hall tab', async () => {
  query.returns.mockResolvedValue({
    data: [{ id: 'me', name: 'Hunter', rank: 'S', level: 10, streak_days: 4, average_sqs: 81,
      rank_place: 3, streak_place: 5, sqs_place: 7 }],
    error: null,
  });
  render(<MemoryRouter><HallOfFameScreen /></MemoryRouter>);
  for (const [label, field, place] of [
    ['Rank Leaders', 'rank_place', 3],
    ['Current Streaks', 'streak_place', 5],
    ['Average SQS', 'sqs_place', 7],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(await screen.findByText('#' + place)).toBeInTheDocument();
    expect(screen.getByText('Your standing · #' + place)).toBeInTheDocument();
    expect(screen.queryByText('#1')).not.toBeInTheDocument();
    expect(query.lte).toHaveBeenLastCalledWith(field, 20);
    expect(query.order).toHaveBeenLastCalledWith(field);
  }
});
