import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
import {boxer} from './boxingPoses';
import {HunterStats, ProfileLinks} from '../screens/profile/HunterOverview';
import {HunterAssessment} from '../screens/arena/HunterAssessment';
import {AssessmentPage} from '../screens/arena/AssessmentHub';
import {TrainingRewards} from '../screens/missions/TrainingRewards';
import {ratingChange,recommendation,type Assessment} from '../services/hunterAssessment';

const fake=vi.hoisted(()=>({capture:vi.fn(),rpc:vi.fn(),limits:vi.fn()}));
vi.mock('../screens/arena/camera',()=>({capture:fake.capture}));
vi.mock('../services/supabasePlayerState',()=>({syncSupabasePlayerCompatibilityState:async()=>{}}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:Object.assign(()=> 'hunter',{getState:()=>({currentUser:{id:'hunter'}})})}));
vi.mock('../lib/supabase',()=>({getSupabaseBrowserClient:()=>({rpc:fake.rpc})}));
vi.mock('../services/useMissionDay',()=>({useMissionDay:()=> '2026-12-28'}));
vi.mock('../services/sessionPersistence',()=>({readActiveRestrictions:()=>[],getSafeSubstituteForRestrictions:()=>({restricted:false}),readProgression:()=>({rank:'E'})}));
vi.mock('../services/trainingRestrictions',()=>({restrictedMoves:fake.limits}));
const initial:Assessment={serverTime:new Date().toISOString(),next:null,stage:null,history:[],mastery:{},buff:null,reward:null,
  discipline:0,gate:{target:'D',requirements:{strength:15,speed:15,agility:15,endurance:15,stamina:15},qualified:false}};

afterEach(()=>{cleanup();vi.useRealTimers();vi.resetAllMocks();});

it('offers immediate play with five starter ratings and no completed tests',async()=>{
  fake.rpc.mockResolvedValue({data:{...initial,records:{}}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  expect(await screen.findByText('0/5 measured')).toBeVisible();
  expect(screen.getAllByRole('link',{name:/5 starter · minimum 15$/})).toHaveLength(5);
  expect(screen.getByRole('link',{name:/Play Dungeon Gates/})).toHaveAttribute('href','/arena/dungeon');
  expect(screen.getByRole('link',{name:'Rank D exam'})).toHaveAttribute('href','/arena?mode=rank');
  expect(screen.getByRole('link',{name:'Movement restrictions'})).toHaveAttribute('href','/fatigue/injury');
  expect(document.querySelector('a[href^="/missions"],a[href^="/session/"]')).toBeNull();
});

it('pairs the five radar axes with icon links, preserving starter values and real zero scores',async()=>{
  const result=(rating:number)=>({finished:initial.serverTime,best:12,recent:[{rating,raw:12,at:initial.serverTime}]});
  const records={strength:result(78),agility:result(0),endurance:result(56),speed:result(55)};
  const gate={target:'B',requirements:{strength:65,agility:55,endurance:65,speed:55,stamina:65},qualified:false};
  fake.rpc.mockResolvedValue({data:{...initial,records,gate,ratingCap:300}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  const card=within(await screen.findByRole('region',{name:'Current stats'}));
  expect(card.getByText('4/5 measured')).toBeVisible();
  expect(card.queryByRole('link',{name:/Dungeon Gates/})).toBeNull();
  expect(card.getByRole('link',{name:'Rank B exam'})).toHaveAttribute('href','/arena?mode=rank');
  const stats=card.getAllByRole('link',{name:/minimum/});
  expect(stats.map(link=>link.getAttribute('href'))).toEqual(
    ['strength','agility','endurance','speed','stamina'].map(key=>'/recalibration?test='+key));
  expect(stats.map(link=>link.getAttribute('data-met'))).toEqual(['true','false','false','true','false']);
  expect(stats[0]).toHaveAccessibleName('Strength 78 · minimum 65');
  expect(stats[1]).toHaveAccessibleName('Agility 0 · minimum 55');
  expect(stats[4]).toHaveAccessibleName('Stamina 5 starter · minimum 65');
  expect(stats[0].querySelector('i')).toHaveStyle({width:'100%'});
  expect(stats[1].querySelector('i')).toHaveStyle({width:'0%'});
  const radar=card.getByText('You').parentElement!.parentElement!.querySelector('svg')!;
  expect(radar.querySelectorAll('circle')).toHaveLength(5);
  expect(radar.querySelectorAll('svg')).toHaveLength(5);
  expect(radar.querySelectorAll('polygon')).toHaveLength(6);
  for(const link of stats){
    expect(link.querySelector('svg')).toBeInTheDocument();
    expect(link.textContent).not.toMatch(/[a-z]/i);
  }
});

it('uses the rating cap for bars when there is no higher rank',async()=>{
  const records={speed:{finished:initial.serverTime,best:150,recent:[{rating:150,raw:150,at:initial.serverTime}]}};
  fake.rpc.mockResolvedValue({data:{...initial,records,gate:null,ratingCap:300}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  const card=within(await screen.findByRole('region',{name:'Current stats'}));
  const speed=card.getByRole('link',{name:'Speed 150 · maximum 300'});
  expect(speed.querySelector('i')).toHaveStyle({width:'50%'});
  expect(card.getAllByRole('link')).toHaveLength(5);
  expect(card.queryByText(/goal/)).toBeNull();
});

it('keeps full ratings and Monarch thresholds visible after meeting the stat requirements',async()=>{
  const keys=['strength','agility','endurance','speed','stamina'];
  const records=Object.fromEntries(keys.map(key=>[key,{finished:initial.serverTime,best:300,recent:[{rating:300,raw:300,at:initial.serverTime}]}]));
  const gate={target:'Monarch',requirements:{strength:260,agility:250,endurance:260,speed:250,stamina:260},qualified:true};
  fake.rpc.mockResolvedValue({data:{...initial,records,gate,ratingCap:300}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  const card=within(await screen.findByRole('region',{name:'Current stats'}));
  expect(card.getByText('5/5 measured')).toBeVisible();
  expect(card.getByRole('link',{name:'Stamina 300 · minimum 260'})).toHaveAttribute('data-met','true');
  expect(card.getByRole('link',{name:/Monarch exam.*Stats met/})).toHaveAttribute('href','/arena?mode=rank');
});

it('opens the ratings guide without a Record shortcut or leaving the official tests',async()=>{
  fake.rpc.mockResolvedValue({data:{...initial,records:{},ratingCap:300,agilityTarget:60,speedRun:{seconds:60,meters:300,squatCap:20}}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  await screen.findByText(/0\/5 measured/);
  const guide=screen.getByRole('button',{name:'How stats work'});
  expect(guide).toHaveAttribute('aria-haspopup','dialog');
  expect(screen.queryByRole('link',{name:'Hunter record'})).toBeNull();
  expect(screen.queryByText('Official tests')).toBeNull();
  fireEvent.click(guide);
  const dialog=screen.getByRole('dialog',{name:'How stats work'});
  expect(dialog).toHaveTextContent('Full marks · 300 points');
  expect(dialog).toHaveTextContent('300 m in 60s');
  expect(dialog).toHaveTextContent('up to 20 Speed points');
  expect(dialog).toHaveTextContent('Rank D minimums');
  fireEvent.click(screen.getByRole('button',{name:'Close dialog'}));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('link',{name:'Official',current:'page'})).toBeVisible();
  fireEvent.click(screen.getByRole('link',{name:'Practice'}));
  expect(screen.queryByRole('button',{name:'How stats work'})).toBeNull();
});

it('keeps the profile shortcut and shows the configured targets when Speed uses squats',async()=>{
  fake.rpc.mockResolvedValue({data:{...initial,records:{},speedSeconds:45,speedTarget:35,agilityTarget:44}});
  render(<MemoryRouter initialEntries={['/recalibration?from=profile']}><AssessmentPage/></MemoryRouter>);
  await screen.findByText('0/5 measured');
  const guide=screen.getByRole('button',{name:'How stats work'});
  expect(within(guide.parentElement!).getByRole('link',{name:'Profile'})).toHaveAttribute('href','/profile');
  fireEvent.click(guide);
  const dialog=screen.getByRole('dialog',{name:'How stats work'});
  expect(dialog).toHaveTextContent('35 squats in 45s');
  expect(dialog).toHaveTextContent('44 correct moves');
});

it('shows a measured zero alongside the remaining four starter stats',async()=>{
  const speed={finished:initial.serverTime,recent:[{at:initial.serverTime,raw:0,rating:0}]};
  fake.rpc.mockResolvedValue({data:{...initial,records:{speed},history:[{finished:initial.serverTime,scores:{speed:0}}]}});
  render(<MemoryRouter><HunterStats/></MemoryRouter>);
  expect(await screen.findByText('1/5 measured')).toBeVisible();
  expect(screen.getAllByText('5')).toHaveLength(4);
  expect(screen.getByText('0')).toBeVisible();
});

it('scales measured ratings past 100 and skips differences across scoring scales',async()=>{
  const recent=[{at:initial.serverTime,raw:250,rating:250,cap:300,rules:4},{at:'2026-02-01',raw:270,rating:90,cap:100,rules:4}];
  fake.rpc.mockResolvedValue({data:{...initial,ratingCap:300,records:{speed:{finished:initial.serverTime,recent}}}});
  render(<MemoryRouter><HunterStats/></MemoryRouter>);
  expect(await screen.findByText(/Max 300/)).toBeVisible();
  const bar=screen.getByRole('link',{name:/Speed 250/}).querySelector('i')!;
  expect(bar.style.width).toBe('100%');
  expect(ratingChange({finished:initial.serverTime,next:initial.serverTime,best:270,count:2,recent})).toBeNull();
});

it('opens individual tests in any order and protects a completed daily result',async()=>{
  const record={finished:initial.serverTime,next:new Date(Date.now()+3600000).toISOString(),best:32,count:2,
    recent:[{at:initial.serverTime,raw:8,rating:43},{at:'2026-02-01',raw:32,rating:100}]};
  fake.rpc.mockResolvedValue({data:{...initial,records:{stamina:record}}});
  fake.limits.mockReturnValue([]);
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  expect(await screen.findByText('1/5 measured')).toBeVisible();
  fireEvent.click(screen.getByText('Sustained squats'));
  expect(await screen.findByText('-57')).toBeVisible();
  expect(screen.getByText('Personal best').parentElement).toHaveTextContent('32 reps');
  expect(screen.getByText(/Next assessment/)).toBeVisible();
  expect(screen.queryByText(/Enable camera/)).toBeNull();
  fireEvent.click(screen.getByText(/Practice privately/));
  expect(await screen.findByText(/Enable camera/)).toBeVisible();
});

it('sends the selected protocol and stage after alignment, never a self-reported score',async()=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  fake.limits.mockReturnValue([]);
  fake.rpc.mockImplementation(async(_,{payload})=>({data:{...initial,records:{},
    stage:payload.action==='begin'?{index:4,nonce:'live',ready:initial.serverTime}:null}}));
  await act(async()=>{render(<MemoryRouter><HunterAssessment selected={3}/></MemoryRouter>);});
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const receive=fake.capture.mock.calls[0][2];
  await act(async()=>{for(let i=0;i<26;i++){
    vi.advanceTimersByTime(125);receive([performance.now(),170,170,170,85]);
  }});
  expect(fake.rpc.mock.calls.at(-1)?.[1].payload).toEqual({action:'begin',owner:'hunter',protocol:'individual',stage:4});
});

async function timedCheck(practice=false,index=0){
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  fake.limits.mockReturnValue([]);
  fake.rpc.mockImplementation(async(_,{payload})=>({data:{...initial,ok:true,records:{},agilityMode:'boxing',pushRecoveryMs:3000,speedSeconds:45,speedTarget:35,agilityTarget:44,
    stage:payload.action==='begin'?{index:index+1,nonce:'live',ready:initial.serverTime}:null}}));
  await act(async()=>{render(<MemoryRouter><HunterAssessment selected={index} practice={practice}/></MemoryRouter>);});
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const receive=fake.capture.mock.calls[0][2];
  let ms=-3250;
  async function until(end:number,hidden=false){
    await act(async()=>{while(ms<end){
      vi.advanceTimersByTime(125);
      ms+=125;
      const down=ms>=500 && ms<1000 || ms>=21500 && ms<22500 || ms>=24000 && ms<24750;
      if(hidden)receive(null,undefined,'Return to view.',performance.now());
      else if(index===0)receive([performance.now(),170,down?85:165,170,10]);
      else if(index===2)receive([performance.now(),170,90,170,10]);
      else receive([performance.now(),down?90:170,0,down?95:170,70]);
    }});
  }
  await until(-125);
  return until;
}

it.each([true,false])('ends shadow boxing after three misses with practice=%s',async practice=>{
  fake.limits.mockReturnValue([]);
  fake.rpc.mockImplementation(async(_,{payload})=>({data:{...initial,records:{},agilityMode:'boxing',
    stage:payload.action==='begin'?{index:2,nonce:'live',ready:initial.serverTime,seed:3}:null}}));
  render(<MemoryRouter><HunterAssessment selected={1} practice={practice}/></MemoryRouter>);
  fireEvent.click(await screen.findByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,,,,inspect]=fake.capture.mock.calls[0];
  const {p,w}=boxer();
  // Match the camera's integer timestamps at the exact 3s guard boundary.
  const start=Math.round(performance.now());
  await act(async()=>{for(let i=0;i<30;i++)inspect([p],480,640,start+i*100,[w]);});
  expect(screen.queryByText('Survived')).toBeNull();
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(['view']);
  await act(async()=>{inspect([p],480,640,start+3000,[w]);});
  await act(async()=>{inspect([p],480,640,start+3100,[w]);});
  expect(screen.getByText('Survived')).toBeVisible();
  if(!practice)expect(screen.getByRole('status')).toHaveTextContent('Punch left');
  await act(async()=>{for(let i=32;i<=105;i++)inspect([p],480,640,start+i*100,[w]);});
  expect(signal.aborted).toBe(true);
  expect(screen.getByLabelText('Run result')).toHaveTextContent('Misses3');
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(practice?['view']:['view','begin','submit']);
  if(!practice)expect(fake.rpc.mock.calls[1][1].payload.agilityMode).toBe('boxing');
});

it.each([false,true])('keeps the camera open through duck occlusion and resumes on guard, practice=%s',async practice=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  fake.limits.mockReturnValue([]);
  fake.rpc.mockImplementation(async(_,{payload})=>({data:{...initial,records:{},agilityMode:'boxing',
    stage:payload.action==='begin'?{index:2,nonce:'live',ready:initial.serverTime,seed:2}:null}}));
  await act(async()=>{render(<MemoryRouter><HunterAssessment selected={1} practice={practice}/></MemoryRouter>);});
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,,,,inspect]=fake.capture.mock.calls[0];
  async function sample(move:string,count:number){
    const {p,w}=boxer(move);
    if(move==='Duck')for(const i of [13,14,15,16,23,24])p[i].visibility=.05;
    await act(async()=>{for(let i=0;i<count;i++){
      vi.advanceTimersByTime(100);
      inspect(move==='lost'?[]:[p],480,640,performance.now(),[w]);
    }});
  }
  await sample('Guard',31);
  await sample('Guard',3);
  await sample('Duck',12);
  expect(signal.aborted).toBe(false);
  if(!practice)expect(screen.getByRole('status')).toHaveTextContent('Hit');
  const calls=()=>fake.rpc.mock.calls.map(([,arg])=>arg.payload.action);
  expect(calls()).toEqual(practice?['view']:['view','begin']);
  await sample('lost',17);
  await sample('Left',3);
  expect(screen.getByText('Paused')).toBeVisible();
  expect(signal.aborted).toBe(false);
  await sample('Guard',2);
  expect(screen.queryByText('Paused')).toBeNull();
  expect(screen.getByText('Survived')).toBeVisible();
  await sample('Guard',90);
  expect(signal.aborted).toBe(true);
  expect(calls()).toEqual(practice?['view']:['view','begin','retry']);
  expect(screen.getByLabelText('Run result')).toHaveTextContent('Misses3');
});

it('checks each move without a timer or an official attempt, and never counts a held punch twice',async()=>{
  fake.limits.mockReturnValue([]);
  fake.rpc.mockResolvedValue({data:{...initial,agilityMode:'boxing'}});
  render(<MemoryRouter><HunterAssessment selected={1}/></MemoryRouter>);
  await screen.findByText(/Enable camera/);
  fireEvent.click(screen.getByText(/Check my moves/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,,,,inspect]=fake.capture.mock.calls[0];
  await act(async()=>{
    let ms=0;
    for(const move of [...Array(31).fill('Guard'),'Left','Left','Guard','Duck','Guard','Right']){
      const {p,w}=boxer(move);
      inspect([p],480,640,ms,[w]);
      ms+=100;
    }
  });
  expect(screen.getByLabelText('Moves detected')).toHaveTextContent('Left1Right1Duck1');
  expect(screen.queryByRole('timer')).toBeNull();
  fireEvent.click(screen.getByText('Finish check'));
  expect(signal.aborted).toBe(true);
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(['view']);
});

it('keeps old Agility points separate until the server supports boxing',async()=>{
  fake.limits.mockReturnValue([]);
  fake.rpc.mockResolvedValue({data:{...initial,records:{agility:{best:96,recent:[{raw:96,rating:88}]}}}});
  render(<MemoryRouter><HunterAssessment selected={1}/></MemoryRouter>);
  expect(await screen.findByText(/Previous Agility rating/)).toBeVisible();
  expect(screen.queryByText(/96 reps|Enable camera/)).toBeNull();
  expect(screen.getByRole('link',{name:'Practice shadow boxing'})).toHaveAttribute('href','/recalibration?test=agility&mode=practice');
});

it('defaults to outdoor Speed and warns before using the lower cap for camera squats',async()=>{
  fake.limits.mockReturnValue([]);
  fake.rpc.mockResolvedValue({data:{...initial,ratingCap:300,speedSeconds:45,speedTarget:20,
    speedRun:{seconds:60,meters:300,squatCap:20},records:{}}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  const run=await screen.findByRole('link',{name:/Outdoor run/});
  expect(run).toHaveTextContent('Speed · 60s');
  expect(run.querySelector('img')).toHaveAttribute('src','/arena/pose-run.webp');
  expect(screen.getByRole('link',{name:/Shadow boxing/}).querySelector('img')).toHaveAttribute('src','/arena/pose-boxing.webp');
  fireEvent.click(run);
  expect(await screen.findByRole('button',{name:'Start outdoor run'})).toBeEnabled();
  expect(screen.queryByText(/Enable camera/)).toBeNull();
  fireEvent.click(screen.getByRole('link',{name:/Use squats instead/}));
  expect(await screen.findByText(/capped at 20\/300/)).toBeVisible();
  expect(screen.queryByText(/squats score 100/)).toBeNull();
});

it('labels Speed records by duration and keeps the old best separate after the update',async()=>{
  fake.limits.mockReturnValue([]);
  const speed={finished:initial.serverTime,next:initial.serverTime,best:20,previousBest:13,count:2,
    recent:[{at:initial.serverTime,raw:20,rating:57,rules:2},{at:'2026-02-01',raw:13,rating:72,rules:1}]};
  fake.rpc.mockResolvedValue({data:{...initial,speedSeconds:45,speedTarget:35,agilityTarget:44,records:{speed}}});
  render(<MemoryRouter initialEntries={['/recalibration']}><AssessmentPage/></MemoryRouter>);
  const speedTest=await screen.findByRole('link',{name:/Squat cadence/});
  expect(speedTest).toHaveTextContent('Speed · 45s');
  expect(speedTest.querySelector('img')).toHaveAttribute('src','/arena/pose-1.webp');
  fireEvent.click(speedTest);
  expect(await screen.findByText(/35 full squats/)).toBeVisible();
  expect(screen.getByText(/Previous best · 30s/).parentElement).toHaveTextContent('13 reps');
  expect(screen.getByText(/Personal best · 45s/).parentElement).toHaveTextContent('20 reps');
  expect(screen.queryByText('-15')).toBeNull();
});

it('shows the updated shadow boxing target in the official test',async()=>{
  fake.limits.mockReturnValue([]);
  fake.rpc.mockResolvedValue({data:{...initial,agilityMode:'boxing',boxingMotion:true,agilityTarget:44,records:{}}});
  render(<MemoryRouter><HunterAssessment selected={1}/></MemoryRouter>);
  expect(await screen.findByText(/44 correct moves/)).toBeVisible();
});

it.each([[2,60000,'53 sec'],[3,45000,'3 reps'],[4,60000,'3 reps']] as const)(
  'keeps individual check %i running privately after a long gap without saving a rating',async(index,duration,estimate)=>{
    const until=await timedCheck(false,index);
    await until(5000);
    await until(6500,true);
    expect(screen.getByRole('dialog',{name:/Practice only/})).toBeVisible();
    await until(duration);
    expect(screen.getByText(estimate)).toBeVisible();
    expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(['view','begin','retry']);
  });

it('keeps a brief squat gap official and sends only observed samples',async()=>{
  const until=await timedCheck(false,3);
  await until(5000);
  await until(5375,true);
  await until(30000);
  expect(fake.rpc.mock.calls[1][1].payload).toMatchObject({stage:4,speedSeconds:45});
  const midway=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(midway.action).toBe('checkpoint');
  expect(midway.frames.at(-1)[0]).toBe(22500);
  await until(45000);
  const sent=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(sent.action).toBe('submit');
  expect(sent.frames.at(-1)[0]).toBe(44875);
  expect(sent.frames.some(([ms]:number[])=>ms>5000 && ms<=5375)).toBe(false);
});

it('resumes an official push-up after a lost descent across the checkpoint without stitching reps',async()=>{
  const until=await timedCheck();
  await until(21875);
  await until(23250,true);
  expect(screen.getByText('Back to top')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('1 rep kept');
  expect(screen.getByRole('timer',{name:'Remaining · 22s'})).toBeVisible();
  await until(23500);
  expect(screen.getByText('1',{selector:'b'})).toBeVisible();
  const prefix=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(prefix.action).toBe('checkpoint');
  expect(prefix.frames.at(-1)[0]).toBe(23375);
  await until(44000);
  expect(screen.getByText('2',{selector:'b'})).toBeVisible();
  await until(45000,true);
  const sent=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(sent.action).toBe('submit');
  expect(sent.frames.at(-1)[0]).toBe(44000);
  expect(sent.frames.slice(0,prefix.frames.length)).toEqual(prefix.frames);
  expect(sent.frames.some(([ms]:number[])=>ms>21875 && ms<23375)).toBe(false);
  expect(screen.getByText(/Official result saved/)).toBeVisible();
});

it.each([true,false])('keeps the camera live through a long gap without posting a rating, practice=%s',async practice=>{
  const until=await timedCheck(practice);
  await until(21875);
  await until(25625,true);
  expect(screen.getByRole('dialog',{name:/Practice/})).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('1 rep kept');
  await until(45000);
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(practice?['view']:['view','begin','retry']);
  expect(screen.getByText('1 rep')).toBeVisible();
});

it('keeps a complete private timed push-up session off the scoring RPC',async()=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  fake.limits.mockReturnValue([]);
  fake.rpc.mockResolvedValue({data:{...initial,records:{}}});
  await act(async()=>{render(<MemoryRouter><HunterAssessment selected={0} practice/></MemoryRouter>);});
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const receive=fake.capture.mock.calls[0][2];
  await act(async()=>{for(let i=0;i<390;i++){
    vi.advanceTimersByTime(125);receive([performance.now(),170,170,170,5]);
  }});
  expect(screen.getByText(/Practice complete/)).toBeVisible();
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(['view']);
});

it('shows provisional stats, routes to calibration and flags unclaimed Journey rewards',async()=>{
  fake.rpc.mockImplementation(async rpc=>({data:rpc==='hunter_assessment'?initial:{tasks:[
    {id:'awaken',count:1,goal:1,claimed:false},{id:'team',count:1,goal:1,claimed:true},
    {id:'first',count:0,goal:1,claimed:false},{id:'season-1',count:1,goal:1,claimed:false},
  ]}}));
  render(<MemoryRouter><HunterStats/><ProfileLinks error="" reload={vi.fn()}/></MemoryRouter>);
  expect(await screen.findByText('Provisional stats')).toBeInTheDocument();
  expect(screen.getAllByText('5')).toHaveLength(5);
  expect(screen.getByRole('link',{name:'Calibrate'})).toHaveAttribute('href','/recalibration?from=profile');
  expect(screen.getByRole('link',{name:/Equipment/})).toHaveAttribute('href','/profile/gear');
  expect(screen.getByRole('button',{name:'Skills In development'})).toBeDisabled();
  expect(screen.queryByRole('link',{name:/Skills/})).toBeNull();
  expect(await screen.findByRole('link',{name:/Achievements.*1 reward ready/})).toHaveAttribute('href','/profile/achievements');
  expect(screen.queryByText(/Collect Awakening/)).toBeNull();
});

it.each([
  [null,null,'Reassess'],
  ['2027-02-07T00:00:00Z',null,'View results'],
  [null,{expires:'2027-02-01T00:20:00Z'},'Resume'],
])('keeps Arena activity out of the profile stats for %s %s',async(next,stage,action)=>{
  const scores={strength:64,speed:77,stamina:59,agility:46,endurance:68,discipline:50};
  fake.rpc.mockResolvedValue({data:{...initial,serverTime:'2027-02-01T00:00:00Z',next,stage,discipline:65,
    history:[{finished:'2027-01-26T00:00:00Z',scores}]}});
  render(<MemoryRouter><HunterStats/></MemoryRouter>);
  expect(await screen.findByRole('link',{name:action})).toHaveAttribute('href','/recalibration?from=profile');
  expect(screen.getByText('64')).toBeInTheDocument();
  expect(screen.queryByText(/Last 30 days/)).toBeNull();
  expect(screen.queryByText('Consistency')).toBeNull();
  expect(screen.queryByText('65')).toBeNull();
  expect(screen.queryByText('50')).toBeNull();
});

async function view(blocked=false){
  fake.limits.mockReturnValue(blocked?['push']:[]);
  fake.rpc.mockImplementation(async(_,{payload})=>({data:payload.action==='view'?initial:payload.action==='checkpoint'?{ok:true}:
    {...initial,stage:{index:payload.action==='begin'?1:2,nonce:payload.action==='begin'?'live':null,ready:initial.serverTime}}}));
  await act(async()=>{render(<MemoryRouter><HunterAssessment/></MemoryRouter>);});
}

it('keeps manual scores out of the assessment and respects restrictions before opening a camera',async()=>{
  await view(true);
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(screen.getByText(/Review movement restrictions/)).toBeInTheDocument();
  expect(screen.queryByText(/Enable camera/)).toBeNull();
  expect(fake.capture).not.toHaveBeenCalled();
});

it('shows the current check, focuses the guide and closes setup without using a check',async()=>{
  await view();
  expect(screen.getByText('Strength',{selector:'small'}).parentElement).toHaveAttribute('aria-current','step');
  expect(screen.getByAltText('Push-ups starting position')).toHaveAttribute('src','/arena/pose-3.webp');
  expect(screen.getByRole('img',{name:/Front view.*0.8–1.2 m from your hands/})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Side'}));
  expect(screen.getByRole('img',{name:/Side view.*1.5–2 m/})).toBeVisible();
  expect(fake.capture).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const dialog=screen.getByRole('dialog',{name:/Strength.*Push-ups/});
  expect(fake.capture.mock.calls[0][6]()).toBe(true);
  expect(dialog).toHaveTextContent('Front or side view');
  expect(screen.getByRole('heading',{name:'Push-ups'})).toHaveFocus();
  expect(dialog.querySelector('video')?.parentElement?.textContent).toBe('');
  fireEvent(dialog,new Event('cancel',{cancelable:true}));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fake.capture.mock.calls[0][1].aborted).toBe(true);
  expect(fake.rpc).toHaveBeenCalledTimes(1);
});

it('starts hands-free, commits a live prefix and closes the camera at the time limit',async()=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  await view();
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,receive]=fake.capture.mock.calls[0];
  async function send(n:number){
    await act(async()=>{for(let i=0;i<n;i++){
      vi.advanceTimersByTime(125);
      receive([performance.now(),170,170,170,5]);
    }});
  }
  await send(24);
  const preview=screen.getByLabelText('Mirrored camera preview');
  expect(screen.getByRole('status')).toHaveTextContent('Starting in 1');
  expect(fake.rpc).toHaveBeenCalledTimes(1);
  await send(1);
  expect(fake.rpc.mock.calls.at(-1)?.[1].payload.action).toBe('begin');
  await send(181);
  expect(screen.getByRole('timer',{name:'Remaining · 23s'})).toBeInTheDocument();
  expect(screen.getByRole('progressbar',{name:'Time elapsed'})).toBeVisible();
  expect(screen.getByLabelText('Mirrored camera preview')).toBe(preview);
  expect(fake.rpc.mock.calls.at(-1)?.[1].payload).toMatchObject({action:'checkpoint',nonce:'live'});
  await send(180);
  const submitted=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(submitted.action).toBe('submit');
  expect(submitted.frames).toHaveLength(360);
  expect(submitted.score).toBeUndefined();
  expect(signal.aborted).toBe(true);
  expect(screen.getByText(/Check saved/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps a full push-up assessment through short losses and submits only real measurements',async()=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  await view();
  expect(screen.getByRole('link',{name:/Test push-up tracking/})).toHaveAttribute('href','/exam/active?practice=camera&move=push');
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,receive]=fake.capture.mock.calls[0];
  await act(async()=>{
    for(let i=0;i<18;i++){
      vi.advanceTimersByTime(180);
      receive([performance.now(),170,165,170,10]);
    }
  });
  const sample=(i:number)=>{
    vi.advanceTimersByTime(180);
    const ms=performance.now(),phase=i%10;
    if(phase===3 || phase===4)receive(null,undefined,'Keep only one person in view',ms);
    else receive([ms,170,phase===5||phase===6?90:165,170,10]);
  };
  act(()=>{for(let i=0;i<=3;i++)sample(i);});
  expect(screen.getByRole('status')).toHaveTextContent('Lower under control');
  act(()=>sample(4));
  expect(screen.getByRole('status')).toHaveTextContent('Two outlines');
  await act(async()=>{for(let i=5;i<250;i++)sample(i);});
  expect(signal.aborted).toBe(false);
  const prefix=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(prefix.action).toBe('checkpoint');
  expect(prefix.frames.at(-1)[0]).toBe(22500);
  await act(async()=>sample(250));
  const submitted=fake.rpc.mock.calls.at(-1)?.[1].payload;
  expect(submitted.action).toBe('submit');
  expect(submitted.frames).toHaveLength(200);
  expect(submitted.frames.slice(0,prefix.frames.length)).toEqual(prefix.frames);
  expect(submitted.frames.slice(0,4).map((f:number[])=>f[0])).toEqual([0,180,360,900]);
  expect(submitted.frames.at(-1)[0]).toBe(44820);
  expect(signal.aborted).toBe(true);
});

it('keeps the push-up countdown through flicker and starts once, only after a good frame',async()=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  await view();
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,receive]=fake.capture.mock.calls[0];
  async function show(n:number,pattern:(i:number)=>number){
    await act(async()=>{for(let i=0;i<n;i++){
      vi.advanceTimersByTime(125);
      const elbow=pattern(i);
      const now=performance.now();
      if(elbow)receive([now,170,elbow,170,20]);
      else receive(null,undefined,'Keep your wrist visible',now);
    }});
  }
  await show(32,()=>95);
  expect(screen.getByRole('status')).toHaveTextContent(/arms extended/);
  await show(30,i=>i%5===4?(i%10===4?0:148):165);
  expect(screen.getByRole('progressbar')).toHaveAttribute('value','95');
  expect(screen.getByRole('status')).toHaveTextContent(/Starting in 1/);
  expect(fake.rpc).toHaveBeenCalledTimes(1);
  await show(2,()=>165);
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(['view','begin']);
  act(()=>vi.advanceTimersByTime(1300));
  expect(signal.aborted).toBe(true);
  expect(screen.getByRole('status')).toHaveTextContent(/Tracking interrupted/);
});

it('shows a large framing cue and resets an unreliable zero instead of saving it',async()=>{
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  await view();
  fireEvent.click(screen.getByText(/Enable camera/));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,receive]=fake.capture.mock.calls[0];
  function send(missing=false){
    vi.advanceTimersByTime(125);
    const t=performance.now();
    if(missing)receive(null,undefined,'Too close · move the phone back.',t);
    else receive([t,170,170,170,12]);
  }
  act(()=>send(true));
  expect(screen.getByText('Too close')).toBeVisible();
  await act(async()=>{for(let i=0;i<25;i++)send();});
  await act(async()=>{for(let i=0;i<=360;i++)send(i%12>=8);});
  expect(signal.aborted).toBe(true);
  expect(fake.rpc.mock.calls.map(([,arg])=>arg.payload.action)).toEqual(['view','begin','checkpoint','retry']);
  expect(screen.getByText(/No zero saved/)).toBeVisible();
});

it('recommends the biggest exam gap and offers a mutually exclusive daily reward',async()=>{
  const scores={strength:20,speed:4,agility:9,stamina:30,endurance:33,discipline:0};
  const data={...initial,history:[{scores,measured:scores,results:[],finished:initial.serverTime}],
    reward:{run:'one',choice:null,kind:'lower-body'}};
  expect(recommendation(data)).toEqual({kind:'lower-body',key:'speed',gap:11});
  const request=vi.fn().mockResolvedValue(data);
  render(<MemoryRouter><TrainingRewards assessment={{request,data,error:''}} canSuggest/></MemoryRouter>);
  expect(screen.getByText(/Ground Breaker/,{selector:'button'})).toBeInTheDocument();
  await act(async()=>{fireEvent.click(screen.getByText(/Take 10 Gold/));});
  expect(request).toHaveBeenCalledWith('claim',{choice:'gold',run:'one'});
});
