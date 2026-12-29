import { act,renderHook } from '@testing-library/react';
import { expect,it,vi } from 'vitest';
import { useMissionDay } from '../services/useMissionDay';

it('changes the mission date at UTC+8 midnight and catches up after sleep',()=>{
  vi.useFakeTimers();
  try{
    vi.setSystemTime(new Date('2026-12-27T15:59:59Z'));
    const {result,unmount}=renderHook(()=>useMissionDay());
    expect(result.current).toBe('2026-12-27');
    act(()=>vi.advanceTimersByTime(1100));
    expect(result.current).toBe('2026-12-28');
    vi.setSystemTime(new Date('2026-12-31T16:30:00Z'));
    act(()=>{document.dispatchEvent(new Event('visibilitychange'));});
    expect(result.current).toBe('2027-01-01');
    unmount();
  }finally{vi.useRealTimers();}
});
