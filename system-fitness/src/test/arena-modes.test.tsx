import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {Arena} from '../screens/arena/Arena';

vi.mock('../screens/arena/useRecord',()=>({useRecord:()=>({today:'2026-12-28'})}));
vi.mock('../services/hunterAssessment',()=>({useAssessment:()=>({data:{competitive:false,history:[]}})}));

afterEach(cleanup);

function openArena(path='/arena') {
  render(<MemoryRouter initialEntries={[path]}><Arena/></MemoryRouter>);
}

function expectGroup(name:string,paths:string[]) {
  const categories=within(screen.getByRole('navigation',{name:'Arena categories'}));
  expect(categories.getByRole('link',{current:'page'})).toHaveAccessibleName(name);
  const modes=within(screen.getByRole('navigation',{name:'Arena modes'}));
  expect(modes.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual(paths);
}

it('shows one group of modes at a time and keeps assessment reminders relevant',()=>{
  openArena();
  expectGroup('Training',['/arena?mode=rank','/arena?mode=daily','/arena?mode=weekly','/arena?mode=practice','/arena?mode=survival']);
  expect(screen.getByRole('link',{name:/Hunter Assessment/})).toHaveAttribute('href','/recalibration');
  expect(screen.queryByText(/Refresh ratings/)).toBeNull();

  fireEvent.click(screen.getByRole('link',{name:'Versus'}));
  expectGroup('Versus',['/arena/multiplayer?game=clash','/arena/multiplayer?game=fitness','/arena/multiplayer?game=royale','/arena?mode=duel']);
  expect(screen.getByRole('link',{name:/Refresh ratings/})).toHaveAttribute('href','/recalibration');
  expect(screen.queryByText(/Hunter Assessment/)).toBeNull();

  fireEvent.click(screen.getByRole('link',{name:'Dungeons'}));
  expectGroup('Dungeons',['/arena/dungeon','/arena?mode=raid','/arcade']);
  expect(screen.queryByText(/Refresh ratings/)).toBeNull();

  fireEvent.click(screen.getByRole('link',{name:'Season'}));
  expectGroup('Season',['/arena?mode=championship','/arena?mode=season']);
  expect(screen.getByText(/Refresh ratings/)).toBeVisible();
});

it('opens a linked mode in its own category even with a stale filter',()=>{
  openArena('/arena?mode=raid&group=versus');
  expect(screen.queryByRole('navigation',{name:'Arena categories'})).toBeNull();
  const back=screen.getByRole('link',{name:'Dungeons'});
  expect(back).toHaveAttribute('href','/arena?group=dungeons');
  fireEvent.click(back);
  expectGroup('Dungeons',['/arena/dungeon','/arena?mode=raid','/arcade']);
});

it('falls back to Training for unrecognized modes and categories',()=>{
  openArena('/arena?mode=unknown&group=unknown');
  expect(screen.getByRole('link',{name:'Training',current:'page'})).toHaveAttribute('href','/arena');
  expect(screen.getByRole('link',{name:/Next promotion/})).toHaveAttribute('href','/arena?mode=rank');
});
