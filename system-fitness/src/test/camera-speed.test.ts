import {afterEach,expect,it,vi} from 'vitest';
import {cameraEvidence,cameraMeter} from '../lib/cameraSampling';
import {prepareOrientation,selectSide} from '../screens/arena/cameraOrientation';

const setWide=vi.hoisted(()=>vi.fn().mockResolvedValue(undefined));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'},registerPlugin:()=>({setWide})}));

afterEach(()=>{selectSide('push',false);vi.clearAllMocks();vi.unstubAllGlobals();});

it('reports preview, detection, usable samples and lost poses independently',()=>{
  const meter=cameraMeter(),forward=cameraEvidence();
  for(let i=0;i<=40;i++){
    const ok=i<=30;
    const rate=meter(50*i,Math.round(1.5*i),ok,forward(50*i,ok),true);
    if(i<40)expect(rate).toBeUndefined();
    else expect(rate).toEqual({preview:30,detector:20,tracked:75,samples:7.5,background:true});
  }
});

it('keeps valid source timestamps even after a rejected observation and respects the RPC interval',()=>{
  const accept=cameraEvidence();
  expect(accept(0,true)).toBe(true);
  expect(accept(79,true)).toBe(false);
  expect(accept(81,false)).toBe(true);
  expect(accept(85,true)).toBe(true);
  expect(accept(85,true)).toBe(false);
  for(const step of [32,33,41,45,55,63,82,112,165,212]){
    const send=cameraEvidence(),times:number[]=[];
    for(let ms=0;ms<45000;ms+=step)if(send(ms,true))times.push(ms);
    expect(times.length).toBeGreaterThanOrEqual(180);
    expect(times.length).toBeLessThanOrEqual(585);
    expect(times.every((v,i)=>!i || v-times[i-1]>=80)).toBe(true);
  }
});

it('uses the landscape shown in the mountain climber guide and restores orientation on exit',async()=>{
  vi.stubGlobal('innerWidth',800);vi.stubGlobal('innerHeight',400);
  const session=new AbortController();
  await prepareOrientation('climbers',session.signal);
  expect(setWide).toHaveBeenCalledWith({wide:true});
  session.abort();
  expect(setWide).toHaveBeenLastCalledWith({wide:false});
});

it('requests landscape only for the chosen side view, then restores orientation when closed',async()=>{
  vi.stubGlobal('innerWidth',800);vi.stubGlobal('innerHeight',400);
  const session=new AbortController();
  selectSide('push',true);
  await prepareOrientation('plank',session.signal);
  expect(setWide).not.toHaveBeenCalled();
  await prepareOrientation('push',session.signal);
  expect(setWide).toHaveBeenCalledWith({wide:true});
  session.abort();
  expect(setWide).toHaveBeenLastCalledWith({wide:false});
  expect(setWide).toHaveBeenCalledTimes(2);
});
