import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ClanCreationScreen } from '../screens/social/ClanCreationScreen'

const api=vi.hoisted(()=>({balance:vi.fn(),create:vi.fn()}))
vi.mock('../components',()=>({AppShell:({children}:{children:React.ReactNode})=>children}))
vi.mock('../services',()=>({services:{social:{getMyClanSummary:async()=>null,createClan:api.create}}}))
vi.mock('../services/sessionPersistence',()=>({readProgression:()=>({rank:'A'})}))
vi.mock('../services/supabaseStore',()=>({readSupabaseStoreState:api.balance}))
vi.mock('../stores/useAuthStore',()=>({useAuthStore:()=> 'president'}))
afterEach(()=>{cleanup();vi.resetAllMocks()})

it.each([999,1000])('quotes the clan fee and checks a balance of %i Gold',async coins=>{
  api.balance.mockResolvedValue({coins})
  render(<MemoryRouter><ClanCreationScreen/></MemoryRouter>)
  await waitFor(()=>expect(screen.queryByText('Checking Gold balance…')).toBeNull())
  fireEvent.change(screen.getByPlaceholderText('Iron Republic'),{target:{value:'Test squad'}})
  fireEvent.change(screen.getByPlaceholderText('IR'),{target:{value:'TSQ'}})
  const create=screen.getByRole('button',{name:'Create for 1,000 Gold'})
  if(coins===999){
    expect(create).toBeDisabled()
    expect(screen.getByText(/You have 999 Gold/)).toBeVisible()
  }else{
    expect(create).toBeEnabled()
    expect(screen.getByText(/You’ll have 0 Gold left/)).toBeVisible()
    fireEvent.click(create)
    await waitFor(()=>expect(api.create).toHaveBeenCalledWith('Test squad','TSQ','','open'))
  }
})
