import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {MemoryRouter} from 'react-router-dom';
import {ProfileScreen} from '../screens/profile/ProfileScreen';

const fake=vi.hoisted(()=>({load:vi.fn(),logOut:vi.fn()}));
vi.mock('../services',()=>({services:{
  progression:{getHunterProfile:fake.load,getRankState:async()=>({title:'Hunter'})},
  social:{getMyClanSummary:async()=>null},auth:{logOut:fake.logOut},
}}));
vi.mock('../services/supabaseSocialGraph',()=>({readProfileSocialData:async()=>({counts:{}})}));
vi.mock('../screens/arena/useRecord',()=>({useRecord:()=>({})}));
vi.mock('../screens/profile/HunterBanner',()=>({HunterBanner:()=> <h1>Loaded banner</h1>}));
vi.mock('../screens/profile/HunterPath',()=>({HunterPath:()=>null}));
vi.mock('../services/hunterAssessment',()=>({useAssessment:()=>({})}));
vi.mock('../components/Moderation',()=>({BlockedHunters:()=>null}));
afterEach(()=>{cleanup();vi.useRealTimers();vi.resetAllMocks();});

it('opens old Record links on Overview and hides logout until Manage has loaded',async()=>{
  const pending=Promise.withResolvers<{name:string;rank:string}>();
  fake.load.mockReturnValue(pending.promise);
  render(<MemoryRouter initialEntries={['/profile?tab=record']}><ProfileScreen/></MemoryRouter>);
  expect(screen.getByRole('button',{name:'Overview',pressed:true})).toBeVisible();
  expect(screen.queryByRole('button',{name:'Record'})).toBeNull();
  expect(screen.getByText(/Loading hunter profile/)).toBeVisible();
  expect(screen.getByText('Hunter stats')).toBeVisible();
  expect(screen.getByRole('link',{name:/Equipment/})).toBeVisible();
  expect(screen.getByRole('button',{name:/Skills/})).toBeDisabled();
  expect(screen.queryByText('Log out')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Manage'}));
  expect(screen.queryByText('Log out')).toBeNull();
  await act(async()=>pending.resolve({name:'Hunter',rank:'E'}));
  expect(screen.getByText('Loaded banner')).toBeVisible();
  expect(screen.getByRole('link',{name:'Share rank card'})).toHaveAttribute('href','/social/share');
  expect(screen.getByRole('button',{name:'Log out'})).toBeEnabled();
});

it('keeps recovery actions available on failure or timeout and removes them during retry',async()=>{
  vi.useFakeTimers();
  fake.load.mockRejectedValueOnce(new Error('offline')).mockReturnValue(new Promise(()=>{}));
  await act(async()=>{render(<MemoryRouter><ProfileScreen/></MemoryRouter>);});
  expect(screen.getByRole('alert')).toHaveTextContent(/load your profile/);
  fireEvent.click(screen.getByRole('button',{name:'Retry'}));
  expect(screen.queryByRole('button',{name:'Log out'})).toBeNull();
  await act(async()=>vi.advanceTimersByTime(12000));
  expect(screen.getByRole('button',{name:'Retry'})).toBeVisible();
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Log out'})));
  expect(fake.logOut).toHaveBeenCalledOnce();
});
