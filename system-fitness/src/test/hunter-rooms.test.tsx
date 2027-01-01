import { StrictMode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HunterRooms } from '../screens/social/HunterRooms'

const api=vi.hoisted(()=>({room:vi.fn(),access:vi.fn(),rank:'D'}))
vi.mock('../services/hunterRooms',async original=>({
  ...await original<typeof import('../services/hunterRooms')>(),hunterRoom:api.room,voiceAccess:api.access,
}))
vi.mock('../services/sessionPersistence',()=>({readProgression:()=>({rank:api.rank})}))
vi.mock('../services/supabasePlayerState',()=>({syncSupabasePlayerCompatibilityState:async()=>{}}))
vi.mock('../stores/useAuthStore',()=>({useAuthStore:()=> 'hunter'}))
vi.mock('../components/Stickers',()=>({
  MessageBody:({text}:{text:string})=>text,Stickers:()=>null,StickerDraft:({children}:{children:React.ReactNode})=>children,
}))

function mount() {
  render(<StrictMode><MemoryRouter initialEntries={['/rooms/public']}><Routes>
    <Route path="/rooms/:scope?" element={<HunterRooms/>}/>
  </Routes></MemoryRouter></StrictMode>)
}
beforeEach(()=>{
  api.rank='D'
  api.access.mockRejectedValue(Error('No voice service'))
  let seat:number|null=null
  let owned=false
  let host='mira'
  let visibility='public'
  let mutedSeats:number[]=[]
  api.room.mockImplementation(async({action,scope,seat:next,visibility:access})=>{
    if(action==='list')return {owned,mainSeats:2,price:500,balance:1000,rooms:[
      {name:'Mira',host:'mira',count:1,speakers:0},{name:'Kai',host:'kai',count:1,speakers:1,private:true},
    ],clan:{name:'Iron Republic',count:0}}
    if(action==='buy'){owned=true;return {owned,balance:500}}
    if(action==='start'){host='hunter';visibility=access;seat=7}
    if(action==='contacts')return [{name:'Mira',id:'mira',invited:false}]
    if(action==='invite')return {invited:true}
    if(action==='join'||action==='step')seat=null
    if(action==='muteSeat')mutedSeats=[next]
    if(action==='unmuteSeat')mutedSeats=[]
    if(action==='seat')seat=next
    if(action==='send')throw Error('Try sending again.')
    return {
      name:scope==='personal'?'Mira’s room':'Iron Republic',session:scope+'-session',scope,style:0,emblem:5,host:scope==='personal'?host:null,visibility,
      mutedSeats,members:[{id:'hunter',name:'Rae',rank:null,session:scope+'-session',seat,moderator:host==='hunter',leader:host==='hunter'}],messages:[],
    }
  })
})
afterEach(()=>{cleanup(); vi.resetAllMocks()})

it('joins once as a listener, moves seats, and leaves each previous session on navigation',async()=>{
  mount()
  fireEvent.click(await screen.findByRole('button',{name:/Mira’s room/}))
  await screen.findByText('Audience')
  expect(api.room.mock.calls.filter(([request])=>request.action==='join')).toHaveLength(1)
  const button=(name:string)=>screen.getByRole('button',{name})
  fireEvent.click(button('Take seat 5'))
  await screen.findByText('Mic off')
  expect(button('Unmute')).toBeDisabled()
  expect(button('Reserved main 1')).toBeDisabled()
  expect(button('Reserved main 2')).toBeDisabled()
  expect(screen.queryByRole('button',{name:'Room controls'})).toBeNull()
  fireEvent.click(button('Move to seat 2'))
  await screen.findByRole('button',{name:/You, seat 2/})
  fireEvent.change(screen.getByLabelText('Room message'),{target:{value:'public draft'}})
  fireEvent.click(screen.getByRole('link',{name:'Leave'}))
  fireEvent.click(await screen.findByRole('link',{name:/Iron Republic/}))
  await screen.findByText('Iron Republic')
  expect(api.room).toHaveBeenCalledWith({action:'leave',owner:'hunter',session:'personal-session'})
  expect(screen.getByLabelText('Room message')).toHaveValue('')
  for(let i=1;i<=8;i++)expect(button('Take seat '+i)).toBeEnabled()
  expect(button('Reserved president seat')).toBeDisabled()
  expect(button('Reserved vice president seat')).toBeDisabled()
  expect(screen.queryByRole('button',{name:'Take seat 9'})).toBeNull()
  fireEvent.click(screen.getByRole('link',{name:'Leave'}))
  await screen.findByText('Live rooms')
  expect(api.room).toHaveBeenCalledWith({action:'leave',owner:'hunter',session:'clan-session'})
})
it('keeps the text draft after failure and exits on backgrounding',async()=>{
  mount()
  fireEvent.click(await screen.findByRole('button',{name:/Mira’s room/}))
  const input=await screen.findByLabelText('Room message')
  fireEvent.change(input,{target:{value:'Hello'}})
  fireEvent.click(screen.getByRole('button',{name:'Send room message'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Try sending again')
  expect(input).toHaveValue('Hello')
  fireEvent(window,new Event('pagehide'))
  await waitFor(()=>expect(screen.queryByLabelText('Room message')).toBeNull())
  expect(api.room).toHaveBeenCalledWith({action:'leave',owner:'hunter',session:'personal-session'})
})
it('requires confirmation to buy and an explicit start, with no PIN for invite-only hosting',async()=>{
  mount()
  fireEvent.click(await screen.findByRole('button',{name:/Buy room/}))
  expect(api.room.mock.calls.some(([r])=>r.action==='buy')).toBe(false)
  fireEvent.click(screen.getByRole('button',{name:/Confirm · 500 Gold/}))
  fireEvent.click(await screen.findByRole('button',{name:'Start private'}))
  expect(screen.getByRole('button',{name:'Start room'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:'Invite only'}))
  fireEvent.click(screen.getByRole('button',{name:'Start room'}))
  await screen.findByRole('link',{name:'End room'})
  expect(screen.queryByRole('button',{name:'Step down'})).toBeNull()
  expect(screen.getByRole('button',{name:/You, main 1/})).toBeEnabled()
  fireEvent.click(screen.getByRole('button',{name:'Room controls'}))
  fireEvent.click(screen.getByRole('button',{name:'Mute seat 5'}))
  await screen.findByRole('button',{name:'Unmute seat 5'})
  fireEvent.click(screen.getByRole('button',{name:'Close dialog'}))
  fireEvent.click(screen.getByRole('button',{name:'Move to seat 5, seat muted'}))
  await screen.findByText('Seat muted')
  expect(screen.queryByRole('button',{name:'Step down'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Move to main 2'}))
  await screen.findByRole('button',{name:/You, main 2/})
  expect(api.room).toHaveBeenCalledWith({action:'buy',owner:'hunter',price:500})
  expect(api.room).toHaveBeenCalledWith({action:'start',scope:'personal',owner:'hunter',visibility:'private',pin:undefined})
  fireEvent.click(screen.getByRole('button',{name:'Invite hunters'}))
  fireEvent.click(await screen.findByRole('button',{name:/Mira.*Invite/}))
  expect(await screen.findByRole('button',{name:/Mira.*Invited/})).toBeDisabled()
  expect(api.room).toHaveBeenCalledWith({action:'invite',owner:'hunter',scope:'personal',session:'personal-session',target:'mira'})
})
it('accepts a guest PIN with a leading zero and never asks a guest to buy',async()=>{
  mount()
  fireEvent.click(await screen.findByRole('button',{name:/Kai’s room/}))
  const submit=screen.getByRole('button',{name:'Join room'})
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText('4-digit PIN'),{target:{value:'0123'}})
  fireEvent.click(submit)
  await screen.findByText('Audience')
  expect(api.room).toHaveBeenCalledWith({action:'join',scope:'personal',owner:'hunter',host:'kai',pin:'0123'})
})
it('keeps Rank E out even on a direct link',()=>{
  api.rank='E'
  mount()
  expect(screen.getByRole('link',{name:'Voice Rooms'})).toHaveAttribute('aria-current','page')
  expect(screen.getByRole('link',{name:'News'})).toHaveAttribute('href','/feed')
  expect(screen.getByRole('link',{name:/Earn Rank D/})).toHaveAttribute('href','/arena?mode=rank')
  expect(api.room).not.toHaveBeenCalled()
})
