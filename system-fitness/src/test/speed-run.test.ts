import {afterEach,expect,it,vi} from 'vitest';
import {trackSpeedRun,type SpeedSample} from '../services/speedRun';

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

function setup(){
  vi.useFakeTimers();
  let fix:PositionCallback;
  const clearWatch=vi.fn();
  const watchPosition=vi.fn((cb:PositionCallback)=>{fix=cb;return 15;});
  vi.stubGlobal('navigator',{geolocation:{watchPosition,clearWatch}});
  const controller=new AbortController();
  const begin=vi.fn(async()=>{});
  const checkpoint=vi.fn<(samples:SpeedSample[])=>Promise<void>>(async()=>{});
  const result=trackSpeedRun({signal:controller.signal,begin,checkpoint,progress:vi.fn(),tone:vi.fn()});
  const step=async(ms:number,meters:number,accuracy=4)=>{
    await vi.advanceTimersByTimeAsync(ms);
    fix({timestamp:Date.now(),coords:{latitude:meters/111195,longitude:21,accuracy}} as GeolocationPosition);
    await Promise.resolve();
  };
  return {step,begin,checkpoint,controller,result,clearWatch};
}

it('waits for precise GPS, sends a live prefix and clips a run to the finish without uploading coordinates',async()=>{
  const {step,begin,checkpoint,result,clearWatch}=setup();
  await step(0,0,15);
  expect(begin).not.toHaveBeenCalled();
  await step(1000,0);
  expect(begin).toHaveBeenCalledOnce();
  await step(1000,0);
  for(let i=1;i<=59;i++)await step(1000,i*5);
  await step(1500,302.5);
  const frames=await result;
  expect(frames[0]).toEqual([0,0,40]);
  expect(frames.at(-1)).toEqual([60000,30000,40]);
  expect(frames.every(frame=>frame.length===3)).toBe(true);
  expect(checkpoint).toHaveBeenCalledOnce();
  const half=checkpoint.mock.calls[0][0];
  expect(half).toEqual(frames.slice(0,half.length));
  expect(half.at(-1)![0]).toBeLessThanOrEqual(30000);
  expect(clearWatch).toHaveBeenCalledWith(15);
});

it('avoids submitting a duplicate finish sample just after the minute',async()=>{
  const {step,result}=setup();
  await step(0,0);await step(1000,0);
  for(let i=1;i<=59;i++)await step(1000,i*4);
  await step(990,240);
  await step(510,242);
  await vi.advanceTimersByTimeAsync(1700);
  const frames=await result;
  expect(frames.at(-1)).toEqual([59990,24000,40]);
});

it.each(['lost','jump','stop','checkpoint'])('releases GPS without a partial score on %s',async(reason)=>{
  const {step,checkpoint,controller,result,clearWatch}=setup();
  const failed=expect(result).rejects.toThrow(/GPS|stopped|offline/);
  await step(0,0);await step(1000,0);
  if(reason==='lost')await vi.advanceTimersByTimeAsync(6200);
  if(reason==='jump')await step(1000,130);
  if(reason==='stop')controller.abort();
  if(reason==='checkpoint'){
    checkpoint.mockRejectedValueOnce(Error('offline'));
    for(let i=1;i<=30;i++)await step(1000,i*4);
  }
  await failed;
  expect(clearWatch).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
