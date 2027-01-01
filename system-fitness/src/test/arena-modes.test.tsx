import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach, expect, it, vi} from 'vitest';
import {Arena} from '../screens/arena/Arena';
import {persistRestriction,readProgression,setPendingCalibration,writeProgressionSnapshot} from '../services/sessionPersistence';

const mocks=vi.hoisted(()=>({record:vi.fn(),assessment:vi.fn()}));
vi.mock('../screens/arena/useRecord',()=>({useRecord:()=>({today:'2026-12-28',record:mocks.record()})}));
vi.mock('../services/arena',async importOriginal=>({
  ...await importOriginal<typeof import('../services/arena')>(),
  loadStandings:async()=>[],
}));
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

it.each(['D','B'] as const)('preserves leaderboard access from Season standings for rank %s',async rank=>{
  writeProgressionSnapshot({...readProgression(),rank});
  mocks.record.mockReturnValue({runs:[],stats:{seasonClears:0,latest:[],raid:{damage:0}}});
  openArena('/arena?mode=season');
  await screen.findByText('No published results yet.');
  const rankings=screen.queryByRole('link',{name:'Hunter rankings'});
  if(rank==='B')expect(rankings).toHaveAttribute('href','/social/leaderboard');
  else expect(rankings).toBeNull();
});

it('marks remaining Gold on trial and dungeon cards, skipping practice and claimed rewards',()=>{
  mocks.record.mockReturnValue({runs:[],stats:{daily:1,weekly:0,latest:[
    {mode:'daily',period:'2026-12-28',passed:true},{mode:'survival',period:'2026-12-28',passed:false},
  ],raid:{damage:0,clan:null},goldLeft:{recall:15,gates:0}}});
  openArena();
  const card=(label:RegExp)=>within(screen.getByRole('link',{name:label}));
  expect(card(/Daily trial Cleared/).queryByRole('img',{name:/Gold available/})).toBeNull();
  expect(card(/Weekly trial/).getByRole('img',{name:'150 Gold available'})).toBeVisible();
  expect(card(/Survival/).getByRole('img',{name:'50 Gold available'})).toBeVisible();
  expect(card(/Practice grounds/).queryByRole('img',{name:/Gold available/})).toBeNull();
  fireEvent.click(screen.getByRole('link',{name:'Dungeons'}));
  expect(card(/Rune Recall/).getByRole('img',{name:'15 Gold available'})).toBeVisible();
  expect(card(/Dungeon Gates/).queryByRole('img',{name:/Gold available/})).toBeNull();
  expect(card(/Boss raids/).queryByRole('img',{name:/Gold available/})).toBeNull();
});

it('keeps private drill targets and saved benchmark results in separate movement lists',()=>{
  const records={squat:{checks:2,benchmark:18,latest:12},plank:{checks:1,benchmark:120,latest:120}};
  mocks.record.mockReturnValue({runs:[],stats:{daily:0,weekly:0,latest:[],raid:{damage:0},records}});
  openArena('/arena?mode=practice');
  const practice=within(screen.getByRole('region',{name:'Practice grounds'}));
  const benchmarks=within(screen.getByRole('region',{name:'Camera benchmarks'}));
  expect(practice.getByText(/No scores saved/)).toBeVisible();
  expect(practice.getAllByRole('link').map(link=>link.getAttribute('href'))).toEqual(
    ['squat','push','plank'].map(move=>'/exam/active?practice=camera&move='+move));
  expect(practice.getByRole('link',{name:'Squats 6 reps'})).toHaveAccessibleDescription(/Private camera practice/);
  expect(practice.getByRole('link',{name:'Push-ups 3 reps'})).toBeVisible();
  expect(practice.getByRole('link',{name:'Forearm plank 10 sec'})).toBeVisible();
  expect(benchmarks.getByRole('link',{name:'Squats Best 18 reps Last 12 reps'})).toHaveAttribute('href','/exam/active?practice=benchmark&move=squat');
  expect(benchmarks.getByRole('link',{name:'Push-ups Set record'})).toHaveAttribute('href','/exam/active?practice=benchmark&move=push');
  expect(benchmarks.getByRole('link',{name:/Forearm plank Best 120 sec/})).toHaveAttribute('href','/exam/active?practice=benchmark&move=plank');
});

it('provides a review link for restricted rows and keeps the other drills available',()=>{
  persistRestriction('upper-body');
  examRecord(0);
  openArena('/arena?mode=practice');
  for(const name of ['Practice grounds','Camera benchmarks']){
    const list=within(screen.getByRole('region',{name}));
    expect(list.getByRole('link',{name:/Push-ups Restricted/})).toHaveAttribute('href','/fatigue/injury');
    expect(list.getByRole('link',{name:/Forearm plank Restricted/})).toHaveAttribute('href','/fatigue/injury');
    expect(list.getByRole('link',{name:/Squats/})).toHaveAttribute('href',expect.stringMatching(/move=squat$/));
  }
  const practice=within(screen.getByRole('region',{name:'Practice grounds'}));
  expect(practice.getByRole('link',{name:'Push-ups Restricted'})).toHaveAccessibleDescription('Review movement restrictions');
  const lab=within(screen.getByRole('region',{name:'Movement lab'}));
  expect(lab.getByRole('button',{name:/Jumping jacks/})).toBeDisabled();
  fireEvent.click(lab.getByRole('button',{name:'Calf raises'}));
  expect(lab.getByRole('button',{name:'Calf raises',pressed:true})).toBeVisible();
});

it('links the suggested exercise directly to its benchmark without a duplicate button',()=>{
  examRecord(0);
  openArena('/arena?mode=rank');
  fireEvent.click(screen.getByText('Optional practice'));
  expect(screen.getByRole('link',{name:/Squats.*Suggested practice/})).toHaveAttribute('href','/exam/active?practice=benchmark&move=squat');
  expect(document.querySelectorAll('a[href*="practice=benchmark"]')).toHaveLength(3);
});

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

it('opens the rank guide without a Record shortcut and closes it without leaving the exam',()=>{
  examRecord(0);
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'D',qualified:true}}});
  openArena('/arena?mode=rank');
  const shortcut=screen.getByRole('button',{name:'All rank exams'});
  expect(shortcut).toHaveAttribute('aria-haspopup','dialog');
  expect(screen.queryByRole('link',{name:'My record'})).toBeNull();
  expect(screen.queryByRole('table',{name:'Rank exam requirements'})).toBeNull();
  fireEvent.click(shortcut);
  const guide=screen.getByRole('dialog',{name:'All rank exams'});
  const table=within(guide).getByRole('table',{name:'Rank exam requirements'});
  expect(within(table).getByText('Next').parentElement).toHaveTextContent('D');
  expect(within(table).getByText('Monarch')).toBeVisible();
  fireEvent.click(within(guide).getByRole('button',{name:'Close dialog'}));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('link',{name:'Take Rank D exam'})).toBeVisible();
  fireEvent.click(screen.getByRole('link',{name:'Back to Arena'}));
  expect(screen.queryByRole('button',{name:'All rank exams'})).toBeNull();
});

it('separates optional practice from the official exam even when every practice goal is met',()=>{
  const records={squat:{recent:10,best:10},push:{recent:5,best:5},plank:{recent:15,best:15}};
  mocks.record.mockReturnValue({runs:[],stats:{daily:0,weekly:0,latest:[],raid:{damage:0},records}});
  mocks.assessment.mockReturnValue({data:{history:[],gate:{target:'D',qualified:false}}});
  openArena('/arena?mode=rank');
  const summary=screen.getByText('Optional practice');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  expect(summary).toHaveTextContent(/Only passing the official exam earns you Rank D/);
  fireEvent.click(summary);
  expect(screen.getByText('3 / 3 met')).toBeVisible();
  expect(screen.getByRole('link',{name:'Try a mock exam'})).toHaveAttribute('href','/exam/active?mode=rank&practice=mock');
  expect(screen.getByRole('link',{name:/Squats.*Practice goal met/})).toHaveAttribute('href','/exam/active?practice=benchmark&move=squat');
  expect(screen.getByRole('button',{name:'Take Rank D exam'})).toBeDisabled();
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
