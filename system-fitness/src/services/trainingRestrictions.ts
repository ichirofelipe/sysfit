import { MOVES, type Move } from '../lib/trials';
import type { SessionBlock, MovementRestriction } from '../domain/types';
import { getSafeSubstituteForRestrictions } from './sessionPersistence';

// Keep the selected movement's own sets, units and tracking method. Replacing a
// timed interval by name alone can make an unrelated exercise inherit its dose.
export function filterTraining(blocks:SessionBlock[], restrictions:MovementRestriction[]) {
  const warnings:{original:string; reason:string}[]=[];
  const selected=blocks.filter(block=>{
    const conflict=getSafeSubstituteForRestrictions(block.exerciseName,restrictions);
    if(!conflict.restricted)return true;
    warnings.push({original:block.exerciseName,reason:conflict.reason ?? 'Movement restriction'});
    return false;
  });
  return {blocks:selected,warnings};
}

export function hasMainWork(blocks:SessionBlock[]) {
  return blocks.some(b=>!b.phase || b.phase==='main');
}

export function restrictedMoves(moves:Move[],restrictions:MovementRestriction[]){
  return [...new Set(moves)].filter(move=>getSafeSubstituteForRestrictions(MOVES[move].name,restrictions).restricted);
}
