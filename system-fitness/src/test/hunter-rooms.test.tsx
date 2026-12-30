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
  api.room.mockImplementation(async({action,scope,seat:next})=>{
    if(action==='list')return {public:0,clan:null}
    if(action==='join'||action==='step')seat=null
    if(action==='seat')seat=next
    if(action==='send')throw Error('Try sending again.')
    return {
      name:scope==='public'?'Hunter Lounge':'Iron Republic',session:scope+'-session',scope,style:0,emblem:5,
      members:[{id:'hunter',name:'Rae',rank:null,session:scope+'-session',seat}],messages:[],
    }
  })
})
afterEach(()=>{cleanup(); vi.resetAllMocks()})

it('joins once as a listener, moves seats, and leaves each previous session on navigation',async()=>{
  mount()
  await screen.findByText('Audience')
  expect(api.room).toHaveBeenCalledTimes(1)
  const button=(name:string)=>screen.getByRole('button',{name})
  fireEvent.click(button('Take seat 5'))
  await screen.findByText('Mic off')
  expect(button('Unmute')).toBeDisabled()
  fireEvent.click(button('Move to seat 2'))
  await screen.findByRole('button',{name:/You, seat 2/})
  fireEvent.change(screen.getByLabelText('Room message'),{target:{value:'public draft'}})
  fireEvent.click(button('My clan'))
  await screen.findByText('Iron Republic')
  expect(api.room).toHaveBeenCalledWith({action:'leave',owner:'hunter',session:'public-session'})
  expect(screen.getByLabelText('Room message')).toHaveValue('')
  expect(button('Take seat 2')).toBeEnabled()
  fireEvent.click(screen.getByRole('link',{name:'Leave'}))
  await screen.findByText('Join as listener')
  expect(api.room).toHaveBeenCalledWith({action:'leave',owner:'hunter',session:'clan-session'})
})
it('keeps the text draft after failure and exits on backgrounding',async()=>{
  mount()
  const input=await screen.findByLabelText('Room message')
  fireEvent.change(input,{target:{value:'Hello'}})
  fireEvent.click(screen.getByRole('button',{name:'Send room message'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Try sending again')
  expect(input).toHaveValue('Hello')
  fireEvent(window,new Event('pagehide'))
  await waitFor(()=>expect(screen.queryByLabelText('Room message')).toBeNull())
  expect(api.room).toHaveBeenCalledWith({action:'leave',owner:'hunter',session:'public-session'})
})
it('keeps Rank E out even on a direct link',()=>{
  api.rank='E'
  mount()
  expect(screen.getByRole('link',{name:'Voice Rooms'})).toHaveAttribute('aria-current','page')
  expect(screen.getByRole('link',{name:'News'})).toHaveAttribute('href','/feed')
  expect(screen.getByRole('link',{name:/Earn Rank D/})).toHaveAttribute('href','/arena?mode=rank')
  expect(api.room).not.toHaveBeenCalled()
})
