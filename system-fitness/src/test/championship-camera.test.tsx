import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChampionshipCamera } from '../screens/arena/ChampionshipCamera';
import { championship, type Stage } from '../services/championship';
import {multiplayer} from '../services/multiplayer';
vi.mock('../services/multiplayer',()=>({multiplayer:vi.fn()}));
import type { Frame } from '../lib/trials';

let send:(frame:Frame|null)=>void;
const capture=vi.hoisted(()=>vi.fn());
vi.mock('../screens/arena/camera',()=>({capture}));
vi.mock('../services/championship',async importOriginal=>({
  ...await importOriginal<typeof import('../services/championship')>(),championship:vi.fn(),
}));
const rpc=vi.mocked(championship);
afterEach(()=>vi.restoreAllMocks());
beforeEach(()=>{
  capture.mockReset().mockImplementation((_,_signal,receive)=>{send=receive;});
  rpc.mockReset().mockImplementation(async(_owner,action)=>({nonce:action==='begin'?'initial':'next'}));
});
async function setup(kind:Stage['kind']){
  const done=vi.fn();
  const move=kind==='strength'?'push':'plank';
  render(<ChampionshipCamera done={done} owner="hunter" stage={{kind,move,season:'2027-01'}}/>);
  await waitFor(()=>expect(capture).toHaveBeenCalled());
  return done;
}
async function align(elbow:number){
  // The synthetic setup ends at 3000ms. Keep the attempt start on the
  // same clock as the first live frame even when this suite runs alone.
  vi.spyOn(performance,'now').mockReturnValue(3000);
  await act(async()=>{
    for(let i=0;i<=15;i++)send([i*200,170,elbow,170,10]);
  });
}
it('routes a Fitness Duel to its own room with one live checkpoint and no championship attempt',async()=>{
  const done=vi.fn();
  const duel=vi.mocked(multiplayer);
  duel.mockResolvedValue({nonce:'room-nonce'});
  render(<ChampionshipCamera done={done} owner="hunter" duelId="room" stage={{kind:'strength',move:'push',season:''}}/>);
  await waitFor(()=>expect(capture).toHaveBeenCalled());
  await align(170);
  await act(async()=>{
    for(let i=0;i<=300;i++)send([3200+i*200,170,i%5===2?90:170,170,10]);
  });
  expect(duel.mock.calls.map(([,action])=>action)).toEqual(['begin','checkpoint','submit']);
  expect(duel.mock.calls[2][2]).toMatchObject({id:'room',nonce:'room-nonce'});
  expect(duel.mock.calls[1][2]?.frames).toEqual((duel.mock.calls[2][2]?.frames as Frame[]).slice(0,151));
  expect(rpc).not.toHaveBeenCalled();
  expect(done).toHaveBeenCalledOnce();
});
it('does not consume a try during camera framing',async()=>{
  const done=await setup('speed');
  fireEvent.click(screen.getByRole('button',{name:'Cancel camera'}));
  expect(done).toHaveBeenCalledOnce();
  expect(rpc).not.toHaveBeenCalled();
});
it('resets for a second person and never charges twice on rapid valid frames',async()=>{
  await setup('strength');
  const receive=capture.mock.calls[0][2];
  await act(async()=>{
    for(let i=0;i<15;i++)send([i*200,175,160,170,10]);
    receive(null,undefined,'Keep only one person in view',3000);
    send([3200,175,160,170,10]);
  });
  expect(rpc).not.toHaveBeenCalled();
  await act(async()=>{
    for(let i=1;i<=22;i++)send([3200+i*200,175,i%5===0?148:160,170,10]);
  });
  expect(rpc).toHaveBeenCalledTimes(1);
});
it('sends the same live prefix and only the first minute of observed frames',async()=>{
  const done=await setup('strength');
  await align(170);
  await act(async()=>{
    for(let i=0;i<=300;i++)send([3200+i*200,170,i%5===2?90:170,170,10]);
  });
  expect(rpc.mock.calls.map(([,a])=>a)).toEqual(['begin','checkpoint','submit']);
  const prefix=rpc.mock.calls[1][2]?.frames as Frame[];
  const frames=rpc.mock.calls[2][2]?.frames as Frame[];
  expect(prefix).toEqual(frames.slice(0,151));
  expect(frames.at(-1)?.[0]).toBe(60000);
  expect(done).toHaveBeenCalledOnce();
});
it('continues a single hold across segment boundaries and stops on the first break',async()=>{
  const done=await setup('endurance');
  await align(90);
  expect(screen.queryByRole('timer')).toBeNull();
  expect(screen.getByRole('button',{name:'Finish hold'})).toBeEnabled();
  await act(async()=>{
    for(let i=0;i<=166;i++)send([3200+i*200,170,90,170,10]);
    send([36600,90,90,170,10]);
  });
  expect(rpc.mock.calls.map(([,a])=>a)).toEqual(['begin','checkpoint','submit','submit']);
  expect(rpc.mock.calls[2][2]).toMatchObject({nonce:'initial',more:true});
  expect(rpc.mock.calls[3][2]).toMatchObject({nonce:'next'});
  expect((rpc.mock.calls[3][2]?.frames as Frame[]).at(-1)?.[0]).toBe(3200);
  expect(done).toHaveBeenCalledOnce();
});
