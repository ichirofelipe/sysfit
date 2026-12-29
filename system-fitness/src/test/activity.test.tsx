import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActivityCalendar, WeeklyChart } from '../screens/home/ActivityPanels';
import { setLog, type Workout } from '../screens/home/activity';

const rpc=vi.hoisted(()=>vi.fn());
vi.mock('../lib/supabase',()=>({getSupabaseBrowserClient:()=>({rpc})}));
const days={'2024-02-29':{sessions:1,completed:1,xp:45,seconds:600}};

const workout: Workout = {
  id: 'first', created_at: '2024-02-29T15:59:59Z', mission_title: 'Strength training',
  awarded_xp: 45, elapsed_seconds: 600, blocks_done: 2, total_blocks: 2,blocks:[{name:'Plank',target:'30s',sets:2,amounts:[30,30],done:true}],
};
const today = '2024-03-01';

describe('Workout activity', () => {
  it('shows measured sets in their own units and keeps missing measurements distinct',()=>{
    expect(setLog(workout.blocks[0])).toBe('30s · 30s');
    expect(setLog({...workout.blocks[0],target:'12',amounts:[12,1]})).toBe('12 reps · 1 rep');
    expect(setLog({...workout.blocks[0],amounts:null})).toBe('Set measurements unavailable');
  });

  it('shows empty totals and opens the calendar', () => {
    const onOpen = vi.fn();
    render(<WeeklyChart days={{}} today={today} onOpen={onOpen} />);
    expect(screen.getByText('0 XP')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /0 of 7 days active/i }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('opens on minutes when camera activity has no training XP',()=>{
    render(<WeeklyChart days={{[today]:{sessions:1,completed:1,xp:0,seconds:120}}} today={today} onOpen={vi.fn()}/>)
    expect(screen.getByText('2 min')).toBeInTheDocument()
  })

  it('shows weekly and selected day totals in minutes', () => {
    render(<WeeklyChart days={days} today={today} onOpen={vi.fn()} />);
    expect(screen.getByText('45 XP')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Minutes' }));
    expect(screen.getByText('10 min')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /2024-03-01/ }));
    expect(screen.getByText('0 min')).toBeInTheDocument();
  });

  it('shows Arena stages and preserves a banked Survival clear after overtime',async()=>{
    rpc.mockResolvedValueOnce({data:[{
      ...workout,arena_mode:'survival',mission_title:'Survival',completed:true,blocks_done:9,total_blocks:10,
      awarded_xp:0,blocks:[{name:'Forearm plank',target:'25s',amounts:[25],done:true,sets:1}],
    }]})
    render(<ActivityCalendar current={{first:today,days:{[today]:{sessions:1,completed:1,xp:0,seconds:600}}}} today={today}/>)
    fireEvent.click(await screen.findByText('Survival'))
    expect(screen.getByText('Cleared · View stages')).toBeVisible()
    expect(screen.getByText('25s')).toBeVisible()
    expect(screen.queryByText('+0 XP')).not.toBeInTheDocument()
  })

  it('opens leap day from March and prevents navigation to future months', async () => {
    rpc.mockResolvedValueOnce({data:{first:'2024-02-29',days}}).mockResolvedValueOnce({data:[workout]});
    render(<ActivityCalendar current={{first:'2024-02-29',days}} today={today} />);
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByRole('button', { name: /2024-02-29/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(await screen.findByText('Strength training'));
    expect(screen.getByText('30s · 30s')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('training_month',{period:'2024-02-01'});
    expect(rpc).toHaveBeenCalledWith('training_day',{payload:{day:'2024-02-29'}});
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('No workouts recorded on this day.')).toBeInTheDocument();
  });
});
