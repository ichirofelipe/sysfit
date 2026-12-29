import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { it, expect, vi } from 'vitest';
import { RuneRecall } from '../screens/arena/RuneRecall';

const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../lib/supabase',()=>({getSupabaseBrowserClient:()=>({rpc})}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:(pick:(s:unknown)=>unknown)=>pick({currentUser:{id:'player'}})}));
vi.mock('../components/Hub/Hub',()=>({Subpage:({children}:{children:React.ReactNode})=><main>{children}</main>}));

it('waits for playback, accepts repeated glyphs and completes all six rounds',async()=>{
  const names=['Flame','Frost','Storm','Moon'];
  const sequence=[0,0,2,1,3,0,3,2];
  const state=(length:number)=>({ticket:length>0&&length<=8?'turn-'+length:null,
    pattern:length>0&&length<=8?sequence.slice(0,length):null,best:length>3?length-1:0,
    prize:length>3?5:0,success:length>3?true:null,earned:Math.max(0,(length-3)*5)});
  rpc.mockResolvedValueOnce({data:state(0)}).mockResolvedValueOnce({data:state(3)});
  render(<MemoryRouter><RuneRecall/></MemoryRouter>);
  const play=await screen.findByRole('button',{name:'Play'});
  vi.useFakeTimers();
  try{
    await act(async()=>{fireEvent.click(play);});
    for(let n=3;n<=8;n++){
      expect(screen.getByRole('button',{name:'Flame'})).toBeDisabled();
      for(let beat=0;beat<=n*2;beat++){
        await act(async()=>{await vi.advanceTimersToNextTimerAsync();});
      }
      expect(screen.getByText('Your turn')).toBeInTheDocument();
      rpc.mockResolvedValueOnce({data:state(n+1)});
      for(const index of sequence.slice(0,n)){
        await act(async()=>{fireEvent.click(screen.getByRole('button',{name:names[index]}));});
      }
      expect(rpc).toHaveBeenLastCalledWith('rune_recall',{payload:{action:'check',owner:'player',
        ticket:'turn-'+n,answer:sequence.slice(0,n)}});
      if(n<8)fireEvent.click(screen.getByRole('button',{name:'Next round'}));
    }
    expect(screen.getByText('All six cleared!')).toBeInTheDocument();
    expect(screen.getByText('30 / 30 Gold today')).toBeInTheDocument();
  }finally{vi.useRealTimers();}
});
