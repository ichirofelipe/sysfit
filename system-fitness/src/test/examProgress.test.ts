import {describe,expect,it} from 'vitest';
import {examProgress,rehearsal,mastery,practiceDates,type MovementRecords} from '../lib/examProgress';
import {getTrial,type Run} from '../lib/trials';

const trial=getTrial('A','rank','2026-12-21')!;
const latest:Run[]=[{...trial,id:'rank',period:'2026-12-21',passed:false,
  results:[35,25,60,45,28],finished_at:'2026-12-21T10:20:30Z'}];
const records:MovementRecords={
  squat:{recent:45,best:45,benchmark:45,latest:45,checks:1,since_exam:null},
  plank:{recent:90,best:90,benchmark:null,latest:null,checks:0,since_exam:null},
  push:{recent_since_exam:29,best:35,benchmark:35,latest:29,checks:2,since_exam:29},
};

describe('Rank preparation',()=>{
  it('counts each movement target once across exam ranks',()=>{
    expect(mastery('squat',10)).toMatchObject({earned:1,next:15});
    expect(mastery('push',0)).toMatchObject({earned:0,next:5});
    expect(mastery('plank',150).next).toBeUndefined();
  });

  it('compares individual stage goals and distinguishes historical records from improvements after a miss',()=>{
    const progress=examProgress(trial,latest,records,[]);
    expect(progress.met).toBe(2);
    expect(progress.rows[0].goal).toBe(45);
    expect(progress.focus).toMatchObject({move:'push',best:35,measured:29,remaining:1,goal:30});
    expect(examProgress(trial,latest,records,['push']).focus).toBeUndefined();
    expect(practiceDates(latest,records)).toBeUndefined();
  });

  it('expires old scores without removing the personal best',()=>{
    const old={...records,squat:{...records.squat!,recent:null},push:{...records.push!,recent_since_exam:null}};
    const {rows,met}=examProgress(trial,latest,old,[],Date.parse('2027-02-01'));
    expect(met).toBe(1);
    expect(rows[0]).toMatchObject({best:45,stale:true,measured:0});
    expect(rows.find(row=>row.move==='push')?.measured).toBe(0);
  });

  it('identifies the exact failed repeat even after an earlier clear',()=>{
    expect(rehearsal(trial,latest[0].results)).toEqual({cleared:4,focus:'push',repeat:true});
    expect(rehearsal(trial,trial.goals).focus).toBeUndefined();
  });

  it('keeps the measured gap after a manual workout until camera evidence meets the missed stage',()=>{
    const trained={push:'2026-12-22T00:00:00Z'};
    expect(practiceDates(latest,records,trained)).toEqual(trained);
    const improved={...records,push:{...records.push!,since_exam:30,recent_since_exam:30}};
    expect(examProgress(trial,latest,improved,[]).met).toBe(3);
    expect(practiceDates(latest,improved)?.push).toBe(latest[0].finished_at);
    expect(practiceDates([{...latest[0],passed:true}],improved)).toBeUndefined();
  });
});
