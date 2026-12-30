import {expect,it} from 'vitest';
import {distanceTracker,formatTime,runTests} from '../lib/distanceTest';
import {freshness,ratingChange,type MeasurementRecord} from '../services/hunterAssessment';

const fix=(time:number,lat=0,accuracy=5)=>({time,lat,lon:0,accuracy});
it('starts only with usable fixes and does not accumulate stationary jitter',()=>{
  const read=distanceTracker();
  expect(read(fix(0,0,80),100)).toEqual({state:'waiting',meters:0});
  expect(read(fix(0),6000).state).toBe('waiting');
  expect(read(fix(8000),8000).state).toBe('ok');
  for(let i=1;i<=15;i++)expect(read(fix(8000+i*1000,i%2*.00001),8000+i*1000).meters).toBe(0);
  expect(read(fix(24000,.0001),24000).meters).toBeCloseTo(11.12,1);
  expect(read(fix(24000,.001),24000).state).toBe('waiting');
  expect(read(fix(25000,.02),25000).state).toBe('jump');
  expect(read(fix(40000,.001),40000).state).toBe('lost');
  expect(formatTime(125)).toBe('2:05');
  expect(runTests).toHaveLength(8);
  expect(runTests[6]).toMatchObject({label:'30 min walk'});
  expect(runTests[7]).toEqual({label:'60 sec',seconds:60});
});
it('shows a negative change and ages each rating without decaying the value',()=>{
  const then=Date.parse('2027-01-01T00:00:00Z');
  const record={finished:new Date(then).toISOString(),recent:[{rating:30},{rating:55}]} as MeasurementRecord;
  expect(ratingChange(record)).toBe(-25);
  expect(freshness(undefined,then)).toBe('Unmeasured');
  expect(freshness(record,then+29*86400000)).toBe('Current');
  expect(freshness(record,then+30*86400000)).toBe('Outdated');
  expect(freshness(record,then+60*86400000)).toBe('Expired');
  expect(record.recent[0].rating).toBe(30);
});
