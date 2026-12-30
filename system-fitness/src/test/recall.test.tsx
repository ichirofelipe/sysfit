import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, it, expect, vi } from 'vitest';
import { RuneRecall } from '../screens/arena/RuneRecall';

const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../lib/supabase',()=>({getSupabaseBrowserClient:()=>({rpc})}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:(pick:(s:unknown)=>unknown)=>pick({currentUser:{id:'player'}})}));
vi.mock('../components/Hub/Hub',()=>({Hub:({children}:{children:React.ReactNode})=><main>{children}</main>}));

afterEach(()=>{cleanup();vi.useRealTimers();rpc.mockReset();});

const pending={earned:5,best:3,pattern:[0,0,2],ticket:'saved',prize:0,success:null};

it('explains rewards, resumes slowly and separates consecutive cues for the same rune',async()=>{
  rpc.mockResolvedValueOnce({data:pending});
  render(<MemoryRouter><RuneRecall/></MemoryRouter>);
  const resume=await screen.findByRole('button',{name:'Resume round'});
  expect(screen.getByText(/Gold already earned/)).toBeVisible();
  expect(screen.getByRole('link',{name:'Back'})).toHaveAttribute('href','/arena?group=dungeons');
  fireEvent.click(screen.getByRole('button',{name:'How to play'}));
  expect(screen.getByRole('dialog')).toHaveTextContent('up to 30 Gold');
  fireEvent.click(screen.getByRole('button',{name:'Close dialog'}));
  fireEvent.click(screen.getByRole('checkbox',{name:'Slow playback'}));
  vi.useFakeTimers();
  fireEvent.click(resume);
  const flame=screen.getByRole('button',{name:'Flame'});
  const tick=async(ms:number)=>act(async()=>{await vi.advanceTimersByTimeAsync(ms);});
  await tick(550);
  expect(flame).toHaveAttribute('data-lit','true');
  expect(screen.getByRole('checkbox')).toBeDisabled();
  await tick(1149);
  expect(flame).toHaveAttribute('data-lit','true');
  await tick(1);
  expect(flame).toHaveAttribute('data-lit','false');
  await tick(260);
  expect(flame).toHaveAttribute('data-lit','true');
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('accepts number keys only during recall and identifies the first incorrect step',async()=>{
  rpc.mockResolvedValueOnce({data:pending}).mockResolvedValueOnce({data:{...pending,success:false,pattern:null,ticket:null}});
  render(<MemoryRouter><RuneRecall/></MemoryRouter>);
  const play=await screen.findByRole('button',{name:'Resume round'});
  vi.useFakeTimers();
  fireEvent.click(play);
  fireEvent.keyDown(document,{key:'4'});
  for(let i=0;i<7;i++)await act(async()=>{await vi.advanceTimersToNextTimerAsync();});
  fireEvent.keyDown(document,{key:'3',repeat:true});
  fireEvent.keyDown(document,{key:'1'});
  fireEvent.keyDown(document,{key:'2'});
  expect(screen.getByRole('group',{name:'2 of 3 entered'})).toHaveTextContent('FlameFrost');
  await act(async()=>{fireEvent.keyDown(document,{key:'4'});});
  expect(screen.getByText('Sequence missed')).toBeVisible();
  expect(screen.getByText('Step 2 needed Flame. You tapped Frost.')).toBeVisible();
  expect(screen.getByRole('button',{name:'Play again'})).toBeEnabled();
  expect(screen.getByText('5 / 30 Gold today')).toBeVisible();
  expect(rpc).toHaveBeenCalledTimes(2);
});

it('refreshes an expired round without resubmitting the answer',async()=>{
  rpc.mockResolvedValueOnce({data:pending})
    .mockResolvedValueOnce({error:{message:'Round expired. Refresh to play again.'}})
    .mockResolvedValueOnce({data:{...pending,pattern:null,ticket:null}});
  render(<MemoryRouter><RuneRecall/></MemoryRouter>);
  const play=await screen.findByRole('button',{name:'Resume round'});
  vi.useFakeTimers();
  fireEvent.click(play);
  for(let i=0;i<7;i++)await act(async()=>{await vi.advanceTimersToNextTimerAsync();});
  for(const key of ['1','1','3'])await act(async()=>{fireEvent.keyDown(document,{key});});
  expect(screen.getByRole('alert')).toHaveTextContent('Round expired');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Refresh'}));});
  expect(screen.getByRole('button',{name:'Play'})).toBeEnabled();
  expect(rpc.mock.calls.map(([,args])=>args.payload.action)).toEqual(['view','check','view']);
});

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
