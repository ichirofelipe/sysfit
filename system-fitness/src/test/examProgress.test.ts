import {describe,expect,it} from 'vitest';
import {examProgress,rehearsal,mastery,practiceDates,type MovementRecords} from '../lib/examProgress';
import {getTrial,type Run} from '../lib/trials';

const trial=getTrial('C','rank','2026-12-21')!;
const latest:Run[]=[{...trial,id:'rank',period:'2026-12-21',passed:false,
  results:[7,5,15,8,3],finished_at:'2026-12-21T10:20:30Z'}];
const records:MovementRecords={
  squat:{recent:10,best:10,benchmark:10,latest:10,checks:1,since_exam:null},
  plank:{recent:15,best:15,benchmark:null,latest:null,checks:0,since_exam:null},
  push:{recent_since_exam:4,best:9,benchmark:9,latest:4,checks:2,since_exam:4},
};

describe('Rank preparation',()=>{
  it('counts each movement target once across exam ranks',()=>{
    expect(mastery('squat',6)).toMatchObject({earned:1,next:7});
    expect(mastery('push',0)).toMatchObject({earned:0,next:3});
    expect(mastery('plank',75).next).toBeUndefined();
  });

  it('compares individual stage goals and distinguishes historical records from improvements after a miss',()=>{
    const progress=examProgress(trial,latest,records,[]);
    expect(progress.met).toBe(2);
    expect(progress.rows[0].goal).toBe(8);
    expect(progress.focus).toMatchObject({move:'push',best:9,measured:4,remaining:1,goal:5});
    expect(examProgress(trial,latest,records,['push']).focus).toBeUndefined();
    expect(practiceDates(latest,records)).toBeUndefined();
  });

  it('expires old scores without removing the personal best',()=>{
    const old={...records,squat:{...records.squat!,recent:null},push:{...records.push!,recent_since_exam:null}};
    const {rows,met}=examProgress(trial,latest,old,[],Date.parse('2027-02-01'));
    expect(met).toBe(1);
    expect(rows[0]).toMatchObject({best:10,stale:true,measured:0});
    expect(rows.find(row=>row.move==='push')?.measured).toBe(0);
  });

  it('identifies the exact failed repeat even after an earlier clear',()=>{
    expect(rehearsal(trial,latest[0].results)).toEqual({cleared:4,focus:'push',repeat:true});
    expect(rehearsal(trial,trial.goals).focus).toBeUndefined();
  });

  it('keeps the measured gap after a manual workout until camera evidence meets the missed stage',()=>{
    const trained={push:'2026-12-22T00:00:00Z'};
    expect(practiceDates(latest,records,trained)).toEqual(trained);
    const improved={...records,push:{...records.push!,since_exam:5,recent_since_exam:5}};
    expect(examProgress(trial,latest,improved,[]).met).toBe(3);
    expect(practiceDates(latest,improved)?.push).toBe(latest[0].finished_at);
    expect(practiceDates([{...latest[0],passed:true}],improved)).toBeUndefined();
  });
});
