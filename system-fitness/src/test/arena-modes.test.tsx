import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {Arena} from '../screens/arena/Arena';
import {persistRestriction,readProgression,setPendingCalibration,writeProgressionSnapshot} from '../services/sessionPersistence';

const mocks=vi.hoisted(()=>({record:vi.fn(),assessment:vi.fn()}));
vi.mock('../screens/arena/useRecord',()=>({useRecord:()=>({today:'2026-12-28',record:mocks.record()})}));
vi.mock('../services/hunterAssessment',()=>({useAssessment:()=>mocks.assessment()??{data:{competitive:false,history:[]}}}));

afterEach(()=>{cleanup();localStorage.clear();vi.resetAllMocks();});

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
  expectGroup('Trials',['/arena?mode=rank','/arena?mode=daily','/arena?mode=weekly','/arena?mode=practice','/arena?mode=survival']);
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

it('falls back to Trials for unrecognized modes and categories',()=>{
  openArena('/arena?mode=unknown&group=unknown');
  expect(screen.getByRole('link',{name:'Trials',current:'page'})).toHaveAttribute('href','/arena');
  expect(screen.getByRole('link',{name:/Next promotion/})).toHaveAttribute('href','/arena?mode=rank');
});

function examRecord(daily:number,weekly=0){
  mocks.record.mockReturnValue({runs:[],stats:{daily,weekly,latest:[],raid:{damage:0}}});
}

it('opens the scored exam directly and returns to the Arena picker',()=>{
  examRecord(0);
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'D',qualified:true}}});
  openArena('/arena?mode=rank');
  expect(screen.getByRole('link',{name:'Take Rank D exam'})).toHaveAttribute('href','/exam/active?mode=rank');
  expect(screen.queryByRole('link',{name:/Next promotion/})).toBeNull();
  expect(screen.queryByText(/Hunter Assessment|Practice without camera|Training/)).toBeNull();
  expect(document.querySelector('a[href^="/missions"],a[href^="/session/"],a[href*="practice=1"]')).toBeNull();
  fireEvent.click(screen.getByRole('link',{name:'Back to Arena'}));
  expect(screen.getByRole('link',{name:'Trials',current:'page'})).toBeVisible();
});

it('keeps the exam visible with links to only the missing requirements',()=>{
  writeProgressionSnapshot({...readProgression(),rank:'A'});
  examRecord(4);
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'S',qualified:false}}});
  openArena('/arena?mode=rank');
  const button=screen.getByRole('button',{name:'Take Rank S exam'});
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription(/Meet all five stat targets.*Weekly trials/);
  expect(screen.getByRole('link',{name:/View stats/})).toHaveAttribute('href','/recalibration');
  expect(within(screen.getByRole('status')).getByRole('link',{name:/Weekly trials/})).toHaveAttribute('href','/arena?mode=weekly');
  expect(screen.queryByText(/Daily trials|Review Hunter Assessment|Practice without camera/)).toBeNull();
  expect(document.querySelector('a[href="/exam/active?mode=rank"]')).toBeNull();
});

it('does not start an exam with stale qualifications for a different rank',()=>{
  examRecord(5,5);
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'C',qualified:true}}});
  openArena('/arena?mode=rank');
  expect(screen.getByRole('button',{name:'Take Rank D exam'})).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent(/Couldn’t verify/);
});

it.each(['calibration','restriction'])('keeps the exam locked for a pending %s even with qualifying stats',reason=>{
  examRecord(5,5);
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'D',qualified:true}}});
  if(reason==='calibration')setPendingCalibration(true);
  else persistRestriction('upper-body');
  openArena('/arena?mode=rank');
  expect(screen.getByRole('button',{name:'Take Rank D exam'})).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent(reason==='calibration'?'Finish calibration':'Review movement restrictions');
  expect(document.querySelector('a[href="/exam/active?mode=rank"]')).toBeNull();
});

it('requires a banked Survival result for Monarch even after the stat and weekly checks pass',()=>{
  writeProgressionSnapshot({...readProgression(),rank:'SSS'});
  examRecord(5,3);
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'Monarch',qualified:true}}});
  openArena('/arena?mode=rank');
  expect(screen.getByRole('button',{name:'Take Rank Monarch exam'})).toBeDisabled();
  expect(screen.getByRole('link',{name:/Bank 9 stages/})).toHaveAttribute('href','/arena?mode=survival');
});

it('keeps camera and manual options on other trials',()=>{
  examRecord(0);
  openArena('/arena?mode=weekly');
  expect(screen.getByRole('link',{name:'Camera trial'})).toHaveAttribute('href','/exam/active?mode=weekly');
  expect(screen.getByRole('link',{name:'Practice without camera'})).toHaveAttribute('href','/exam/active?mode=weekly&practice=1');
});
