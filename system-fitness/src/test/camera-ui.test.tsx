import { pose } from './labPoses';
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { Frame } from '../lib/trials';
import { MovementLab } from '../screens/arena/MovementLab';
import { ExamActiveScreen } from '../screens/exam/ExamActiveScreen';

const fake = vi.hoisted(()=>({
  sync:vi.fn(),benchmark:vi.fn(),saveBenchmark:vi.fn(),interrupt:vi.fn(),capture:vi.fn(),verify:vi.fn(), submit:vi.fn(), start:vi.fn(),
}));
vi.mock('../services/supabasePlayerState',()=>({syncSupabasePlayerCompatibilityState:fake.sync}));
vi.mock('../screens/arena/camera',()=>({capture:fake.capture}));
vi.mock('../screens/arena/Arena',()=>({Targets:()=>null,StagePlan:()=>null}));
vi.mock('../screens/arena/useRecord',()=>({useRecord:()=>({record:{runs:[]}})}));
vi.mock('../services/arena',()=>({startBenchmark:fake.benchmark,submitBenchmark:fake.saveBenchmark,interruptTrial:fake.interrupt,confirmPresence:fake.verify,startTrial:fake.start,submitStage:fake.submit}));
vi.mock('../services/sessionPersistence',()=>({
  readActiveRestrictions:()=>[],getSafeSubstituteForRestrictions:()=>({restricted:false}),
  getLocalMissionDayKey:()=> '2026-12-21', readProgression:()=>({rank:'E'}),
}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:()=> 'hunter'}));

afterEach(()=>{
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

async function setup(practice:boolean|'mock'|'benchmark'=false,move='squat',handsFree=false) {
  vi.useFakeTimers({toFake:['performance','setInterval','clearInterval']});
  fake.sync.mockResolvedValue(undefined);
  fake.interrupt.mockResolvedValue(undefined);
  fake.verify.mockResolvedValue(true);
  fake.start.mockResolvedValue({cues:['down','up','level'],id:'trial',target:'D',movements:['squat','push','plank'],goals:[6,3,10]});
  render(<MemoryRouter initialEntries={[practice?'/exam/active?practice='+(practice===true?'camera':practice)+'&move='+move:'/exam/active']}><ExamActiveScreen/></MemoryRouter>);
  if(handsFree)fireEvent.click(screen.getByRole('checkbox',{name:/Hands-free/}));
  expect(fake.capture).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:/Spoken countdown|rep tones/i})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Enable camera'}));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,receive] = fake.capture.mock.calls[0] as [unknown,AbortSignal,(frame:Frame|null,height?:number)=>void];
  async function send(n:number, pose:number[]=[175,170,175,82]) {
    await act(async()=>{
      for(let i=0;i<n;i++) {
        vi.advanceTimersByTime(250);
        receive([performance.now(),...pose] as Frame);
      }
    });
  }
  await send(5);
  return {send,signal,receive};
}

it('starts push-up practice hands-free with an intermittent wrist at four samples per second',async()=>{
  const {send,receive}=await setup(true,'push',true);
  expect(fake.capture.mock.calls[0][6]()).toBe(true);
  const top=[170,168,172,20];
  const drop=()=>act(()=>{vi.advanceTimersByTime(250);receive(null);});
  expect(screen.getByRole('button',{name:'Start practice countdown'})).toBeDisabled();
  await send(3,top);drop();
  await send(3,top);drop();
  await send(2,top);drop();
  expect(screen.getByRole('button',{name:'Start practice countdown'})).toBeDisabled();
  await send(1,top);
  expect(screen.getByText(/Get ready/)).toBeVisible();
  expect(fake.start).not.toHaveBeenCalled();
});

it('keeps a private push-up drill open after losing tracking during a rep',async()=>{
  const {send,signal,receive}=await setup(true,'push');
  const top=[170,168,172,20],low=[170,90,172,20];
  await send(5,top);
  fireEvent.click(screen.getByRole('button',{name:'Start practice countdown'}));
  await send(21,top);
  await send(3,top);await send(2,low);await send(2,top);
  await send(2,low);
  act(()=>{receive(null);vi.advanceTimersByTime(1500);});
  expect(signal.aborted).toBe(false);
  await send(4,top);
  expect(screen.getByRole('button',{name:/End stage with 1 reps/})).toBeVisible();
  await send(2,low);await send(2,top);
  expect(screen.getByRole('button',{name:/End stage with 2 reps/})).toBeVisible();
  expect(fake.submit).not.toHaveBeenCalled();
});

it('starts tones with the camera gesture, counts down and releases playback on exit',async()=>{
  const played:number[]=[],close=vi.fn(async()=>{}),resume=vi.fn(async()=>{});
  vi.stubGlobal('AudioContext',class {
    state='suspended';
    currentTime=0;
    close=close;
    resume(){this.state='running';return resume();}
    createGain(){return {gain:{setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn()};}
    createOscillator(){
      const frequency={value:0};
      return {frequency,connect:(gain:unknown)=>gain,start:()=>played.push(frequency.value),stop:vi.fn()};
    }
  });
  const {send}=await setup(true);
  expect(resume).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Start practice countdown'}));
  for(let i=0;i<21;i++)await send(1);
  expect(played).toEqual([440,440,440,960]);
  cleanup();
  expect(close).toHaveBeenCalledOnce();
});

it('keeps camera practice available when audio cannot start',async()=>{
  vi.stubGlobal('AudioContext',class {constructor(){throw Error('No audio device');}});
  const {send}=await setup(true);
  fireEvent.click(screen.getByRole('button',{name:'Start practice countdown'}));
  await send(21);
  expect(screen.getByRole('button',{name:/End stage/})).toBeVisible();
});

it('speaks the final three countdown seconds automatically',async()=>{
  const speak=vi.fn();
  vi.stubGlobal('speechSynthesis',{speak,cancel:vi.fn()});
  vi.stubGlobal('SpeechSynthesisUtterance',class {text:string;constructor(text:string){this.text=text;}});
  const {send}=await setup(true);
  fireEvent.click(screen.getByRole('button',{name:'Start practice countdown'}));
  for(let i=0;i<21;i++)await send(1);
  expect(speak.mock.calls.map(([cue])=>cue.text)).toEqual(['3','2','1']);
});

async function begin() {
  const {send,signal,receive}=await setup();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:/Start camera check/}));});
  expect(screen.getByText(/Lower your hand/)).toBeInTheDocument();
  await send(2);
  expect(fake.verify).not.toHaveBeenCalled();
  for(const height of [-80,80,0]) {
    await act(async()=>{
      for(let i=0;i<3;i++) {
        vi.advanceTimersByTime(250);
        receive([performance.now(),175,170,175,82],height);
      }
    });
  }
  expect(fake.verify).toHaveBeenCalledOnce();
  await send(21);
  expect(screen.getByText(/Remaining/)).toBeInTheDocument();
  return {send,signal};
}

it('keeps one stream across stages, waits for server confirmation and closes after promotion',async()=>{
  fake.submit.mockResolvedValueOnce({id:'trial',results:[6]}).mockResolvedValueOnce({id:'trial',results:[6,3]})
    .mockResolvedValueOnce({id:'trial',results:[6,3,10],passed:true});
  const {send,signal}=await begin();
  expect(fake.capture.mock.calls[0][6]()).toBe(false);
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  expect(screen.getByRole('timer',{name:'Rest · 45s'})).toBeInTheDocument();
  expect(fake.capture.mock.calls[0][6]()).toBe(true);
  expect(fake.submit.mock.calls[0].slice(0,2)).toEqual(['trial',1]);
  const extended=[175,170,170,5], bent=[175,90,170,5];
  await send(181,extended);
  await send(2,extended);
  for(let i=0;i<3;i++){
    await send(2,bent);
    await send(2,extended);
  }
  expect(screen.getByText('Forearm plank')).toBeInTheDocument();
  await send(181,bent);
  await send(43,bent);
  expect(screen.getByText('Promoted to Rank D')).toBeInTheDocument();
  expect(fake.submit).toHaveBeenCalledTimes(3);
  expect(fake.sync).toHaveBeenCalledWith('hunter');
  expect(fake.capture).toHaveBeenCalledTimes(1);
  expect(signal.aborted).toBe(true);
});

it('keeps the same stream and original evidence when a stage receipt is lost',async()=>{
  fake.submit.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({id:'trial',results:[6]});
  const {send,signal}=await begin();
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  expect(screen.getByRole('alert')).toHaveTextContent('Offline');
  expect(signal.aborted).toBe(false);
  const original=structuredClone(fake.submit.mock.calls[0]);
  await send(6);
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Retry submission'})));
  expect(fake.submit.mock.calls[1]).toEqual(original);
  expect(fake.capture).toHaveBeenCalledOnce();
  expect(screen.getByRole('timer',{name:'Rest · 45s'})).toBeInTheDocument();
  expect(fake.interrupt).not.toHaveBeenCalled();
});

it('closes a pending attempt after tracking loss and ignores a late response',async()=>{
  let resolve!:(value:unknown)=>void;
  fake.submit.mockReturnValueOnce(new Promise(done=>{resolve=done;}));
  const {send,signal}=await begin();
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  expect(screen.getByRole('status')).toHaveTextContent(/Stay in view/);
  act(()=>vi.advanceTimersByTime(8300));
  await act(async()=>resolve({id:'trial',results:[6]}));
  expect(screen.getByRole('alert')).toHaveTextContent(/Tracking lost while checking/);
  expect(screen.queryByText('Retry submission')).toBeNull();
  expect(fake.interrupt).toHaveBeenCalledOnce();
  expect(signal.aborted).toBe(true);
});

it('does not award local results when the server returns a mismatched receipt',async()=>{
  fake.submit.mockResolvedValueOnce({id:'different',results:[6]});
  const {send}=await begin();
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  expect(screen.getByRole('alert')).toHaveTextContent('No matching stage receipt');
  expect(screen.queryByRole('timer',{name:/Rest ·/})).toBeNull();
  expect(fake.sync).not.toHaveBeenCalled();
});

it('ends the attempt when live tracking stops',async()=>{
  const {signal}=await begin();
  act(()=>vi.advanceTimersByTime(1100));
  expect(screen.getByRole('alert')).toHaveTextContent(/Tracking lost/);
  expect(fake.interrupt).toHaveBeenCalledWith('trial','hunter');
  expect(fake.submit).not.toHaveBeenCalled();
  expect(signal.aborted).toBe(true);
});

it('allows repositioning after rest before starting the next scored clock',async()=>{
  fake.submit.mockResolvedValueOnce({id:'trial',results:[6]});
  const {send,signal}=await begin();
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  await send(164);
  act(()=>vi.advanceTimersByTime(6000));
  expect(screen.getByText(/Return to frame/)).toBeInTheDocument();
  expect(signal.aborted).toBe(false);
  await send(5,[175,170,170,5]);
  await send(1,[175,170,170,5]);
  expect(screen.getByText(/Remaining/)).toBeInTheDocument();
  expect(fake.submit).toHaveBeenCalledTimes(1);
});

it('scores a camera practice drill locally and closes the camera without writing a trial',async()=>{
  const {send,signal}=await setup(true);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Start practice countdown'}));});
  await send(21);
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  expect(screen.getByText('Practice complete')).toBeInTheDocument();
  expect(screen.getByText(/Knee angle seen/)).toHaveTextContent('90° to 175°');
  expect(signal.aborted).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Practice again'}));
  expect(screen.getByRole('button',{name:'Enable camera'})).toBeInTheDocument();
  expect(fake.start).not.toHaveBeenCalled();
  expect(fake.verify).not.toHaveBeenCalled();
  expect(fake.submit).not.toHaveBeenCalled();
});

it('closes an attempt after a long tracking gap during rest',async()=>{
  fake.submit.mockResolvedValueOnce({id:'trial',results:[6]});
  const {send,signal}=await begin();
  await send(2);
  for(let i=0;i<6;i++) {
    await send(2,[90,165,100,55]);
    await send(2);
  }
  act(()=>vi.advanceTimersByTime(8300));
  expect(screen.getByRole('alert')).toHaveTextContent(/Tracking lost between stages/);
  expect(fake.interrupt).toHaveBeenCalledWith('trial','hunter');
  expect(signal.aborted).toBe(true);
});

it('offers extra rounds and a clean exit without granting manual survival rewards',async()=>{
  render(<MemoryRouter initialEntries={['/exam/active?mode=survival&practice=1']}><ExamActiveScreen/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button',{name:'Begin practice'}));
  for(let i=0;i<12;i++){
    if(i===9)fireEvent.click(screen.getByRole('button',{name:'Continue to round 4'}));
    fireEvent.click(screen.getByRole('button',{name:'Start now'}));
    fireEvent.click(screen.getByRole('button',{name:'Target reached'}));
  }
  fireEvent.click(screen.getByRole('button',{name:'Finish with 12 stages'}));
  expect(screen.getByText('Practice complete')).toBeInTheDocument();
  expect(screen.queryByText(/coins|Gold/)).toBeNull();
  expect(fake.submit).not.toHaveBeenCalled();
  expect(fake.start).not.toHaveBeenCalled();
});

it('keeps the estimated count hidden on the live screen in observer mode',async()=>{
  render(<MovementLab/>);
  fireEvent.click(screen.getByRole('checkbox',{name:/Hide estimate/}));
  fireEvent.click(screen.getByRole('button',{name:'Calibrate camera'}));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,,,,inspect]=fake.capture.mock.calls[0];
  act(()=>{for(let i=0;i<20;i++)inspect([pose('jacks')],640,480,1000+i*120);});
  expect(screen.getByRole('dialog')).toHaveTextContent('Estimate hidden');
  expect(screen.getByRole('dialog')).not.toHaveTextContent(/reps/i);
  fireEvent.click(screen.getByRole('button',{name:'Stop camera'}));
  expect(signal.aborted).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('stops the private lab camera and exports only a local comparison',async()=>{
  render(<MovementLab/>);
  fireEvent.click(screen.getByRole('button',{name:'Calibrate camera'}));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,,,,inspect]=fake.capture.mock.calls[0];
  const body=pose('jacks');
  act(()=>{for(let i=0;i<20;i++)inspect([body],640,480,1000+i*120);});
  expect(screen.getByText('Calibrated')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Stop camera'}));
  expect(signal.aborted).toBe(true);
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'3'}});
  const file=screen.getByRole('link',{name:'Save comparison'}).getAttribute('href')!;
  const comparison=JSON.parse(decodeURIComponent(file.split(',')[1]));
  expect(comparison).toMatchObject({observed:3,detected:0,difference:-3,totalFrames:20});
  expect(comparison).not.toHaveProperty('landmarks');
  fireEvent.click(screen.getByRole('button',{name:'Add to session checks'}));
  expect(screen.getByText(/Mean absolute error · 3.0 reps/)).toBeInTheDocument();
  expect(screen.getByText(/Bias -3.0/)).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Added to checks'})).toBeDisabled();
  const report=screen.getByRole('link',{name:'Export session'}).getAttribute('href')!;
  expect(JSON.parse(decodeURIComponent(report.split(',')[1]))).toEqual([comparison]);
  fireEvent.click(screen.getByRole('button',{name:'Clear checks'}));
  expect(screen.queryByText(/Mean absolute error/)).not.toBeInTheDocument();
  expect(fake.submit).not.toHaveBeenCalled();
  expect(fake.start).not.toHaveBeenCalled();
});

it('finishes private targets automatically and releases the stream without submitting a trial',async()=>{
  render(<MovementLab/>);
  fireEvent.click(screen.getByRole('button',{name:'5'}));
  fireEvent.click(screen.getByRole('button',{name:'Calibrate camera'}));
  await act(async()=>{await vi.dynamicImportSettled();});
  const [,signal,,,,inspect]=fake.capture.mock.calls[0];
  let ms=100000;
  function send(phase:string,n:number){
    for(let i=0;i<n;i++)inspect([pose('jacks',phase)],640,480,ms+=110);
  }
  await act(async()=>{
    send('start',16);
    for(let i=0;i<5;i++){send('open',3);send('start',3);}
  });
  expect(signal.aborted).toBe(true);
  expect(screen.getByText('Target reached')).toBeVisible();
  expect(fake.submit).not.toHaveBeenCalled();
  expect(fake.saveBenchmark).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Change target'}));
  expect(screen.queryByText('Target reached')).toBeNull();
  expect(screen.getByRole('button',{name:'Free'})).toBeVisible();
});

it('releases the lab stream on a hidden page and on unmount, even during calibration',async()=>{
  const view=render(<MovementLab/>);
  const start=async()=>{
    fireEvent.click(screen.getByRole('button',{name:'Calibrate camera'}));
    await act(async()=>{await vi.dynamicImportSettled();});
    return fake.capture.mock.calls.at(-1)!;
  };
  const [,signal,,,,inspect]=await start();
  act(()=>inspect([pose('jacks'),pose('jacks')],640,480,100));
  expect(screen.getByText(/Only one person/)).toBeVisible();
  const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(true);
  try{
    fireEvent(document,new Event('visibilitychange'));
    expect(signal.aborted).toBe(true);
    expect(screen.getByText(/page was hidden/)).toBeVisible();
  }finally{hidden.mockRestore();}
  const [,second]=await start();
  view.unmount();
  expect(second.aborted).toBe(true);
  expect(fake.start).not.toHaveBeenCalled();
});

it('allows a saved benchmark to continue beyond the drill target and uses only the benchmark endpoint',async()=>{
  const {send,signal}=await setup('benchmark');
  fake.benchmark.mockResolvedValue('check');
  fake.saveBenchmark.mockResolvedValue(7);
  fake.sync.mockRejectedValueOnce(new Error('Offline'));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Start benchmark'}));});
  await send(21);
  await send(2);
  for(let i=0;i<7;i++){
    await send(2,[90,165,100,55]);
    await send(2);
  }
  expect(fake.saveBenchmark).not.toHaveBeenCalled();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:/Save benchmark · 7 reps/}));});
  expect(fake.saveBenchmark).toHaveBeenCalledWith('check',expect.any(Array));
  expect(screen.getByText('Camera benchmark saved')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Result saved.');
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Refresh profile'})));
  expect(fake.saveBenchmark).toHaveBeenCalledOnce();
  expect(fake.sync).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Refresh profile')).toBeNull();
  expect(signal.aborted).toBe(true);
  expect(fake.start).not.toHaveBeenCalled();
  expect(fake.submit).not.toHaveBeenCalled();
});

it('rehearses all rank stages on camera locally without promoting or saving scores',async()=>{
  const {send,signal}=await setup('mock');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Start mock exam'}));});
  await send(21);
  await send(2);
  for(let i=0;i<6;i++){
    await send(2,[90,165,100,55]);
    await send(2);
  }
  const extended=[175,170,170,5], bent=[175,90,170,5];
  await send(181,extended);
  await send(2,extended);
  for(let i=0;i<3;i++){
    await send(2,bent);
    await send(2,extended);
  }
  await send(181,bent);
  await send(43,bent);
  expect(screen.getByText('Practice complete')).toBeVisible();
  expect(signal.aborted).toBe(true);
  expect(fake.start).not.toHaveBeenCalled();
  expect(fake.submit).not.toHaveBeenCalled();
  expect(fake.saveBenchmark).not.toHaveBeenCalled();
});
