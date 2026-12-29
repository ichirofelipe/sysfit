import {expect,it} from 'vitest';
import {experiments,labReader,type Experiment} from '../lib/movementLab';
import {poseReader} from '../lib/posePipeline';
import {jointContinuity} from '../lib/jointContinuity';
import {counter} from '../lib/trials';
import {pose} from './labPoses';

it.each(Object.keys(experiments) as Experiment[])('keeps a briefly uncertain planted ankle in %s practice',key=>{
  const read=labReader(key);
  const p=pose(key);
  expect(read([p],640,480,0)).toBeTruthy();
  p[27]={...p[27],visibility:.4,presence:.99};
  if(experiments[key][1]!=='Front view')p[28]={...p[28],visibility:.3,presence:.99};
  expect(read([p],640,480,120)).toBeTruthy();
  expect(read([p],640,480,240)).toBeNull();
});

it('requires a recent clear joint, steady position, strong presence and one person',()=>{
  for(const invalid of ['moved','weak','missing','crowd','cropped','rotate','repeated','two']){
    const read=jointContinuity();
    const p=pose('jacks');
    read([p],640,480,0);
    p[27]={...p[27],visibility:.41,presence:.99};
    if(invalid==='moved')p[27].x+=.08;
    if(invalid==='weak')p[27].presence=.7;
    if(invalid==='missing')read([],640,480,60);
    if(invalid==='crowd')read([p,p],640,480,60);
    if(invalid==='cropped')p[27].y=1;
    if(invalid==='two')p[28]={...p[28],visibility:.42,presence:.99};
    expect(read([p],invalid==='rotate'?320:640,480,invalid==='repeated'?0:120),invalid).toBeUndefined();
  }
});

it('uses current squat depth with a stationary but briefly less visible ankle, never a held pose',()=>{
  const read=poseReader(false,'squat'),score=counter('squat');
  const p=pose('jacks');
  const w=p.map(()=>({x:0,y:0,z:0}));
  const tick=(ms:number,down=false)=>{
    for(const i of [0,1]){
      w[11+i]={x:i ? .18 : -.18,y:-.5,z:0};
      w[25+i]={x:0,y:down?0:.4,z:down?-.4:0};
      w[27+i]={x:0,y:w[25+i].y+.4,z:w[25+i].z};
    }
    return read([p],[w],640,480,ms).frame;
  };
  score(tick(0)!);
  score(tick(400)!);
  p[27]={...p[27],visibility:.4,presence:.99};
  const bottom=tick(520,true)!;
  expect(bottom[1]).toBe(90);
  expect(score(bottom)).toBe(0);
  expect(tick(640,true)).toBeNull();
  p[27].visibility=.9;
  expect(score(tick(1000)!)).toBe(1);
});
