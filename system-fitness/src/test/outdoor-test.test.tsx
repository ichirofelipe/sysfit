import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {OutdoorTest} from '../screens/arena/OutdoorTest';

vi.mock('../stores/useAuthStore',()=>({useAuthStore:()=> 'runner'}));
vi.mock('../services/sessionPersistence',()=>({readActiveRestrictions:()=>[],getSafeSubstituteForRestrictions:()=>({restricted:false})}));
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();localStorage.clear();});
function setup(){
  vi.useFakeTimers();
  let fix:PositionCallback;
  const clearWatch=vi.fn();
  const watchPosition=vi.fn((cb:PositionCallback)=>{fix=cb;return 45;});
  const geolocation={watchPosition,clearWatch};
  vi.stubGlobal('navigator',{geolocation});
  render(<OutdoorTest/>);
  const step=(meters:number,accuracy=4)=>act(()=>fix({timestamp:Date.now(),coords:{
    latitude:meters/111195,longitude:0,accuracy,
  }} as GeolocationPosition));
  return {step,watchPosition,clearWatch};
}

it('requests GPS only on start, ignores poor fixes and stores only the timed distance',()=>{
  const {step,watchPosition,clearWatch}=setup();
  expect(watchPosition).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Start GPS test'));
  step(100,100);
  act(()=>vi.advanceTimersByTime(6000));
  step(0);
  for(let i=1;i<36;i++){
    act(()=>vi.advanceTimersByTime(5000));step(i*10);
  }
  act(()=>vi.advanceTimersByTime(5000));
  expect(clearWatch).toHaveBeenCalledWith(45);
  expect(screen.getByText(/New personal best/)).toBeVisible();
  expect(localStorage.getItem('sysfit.distance.v1.runner.0')).toBe('350');
  expect(localStorage.length).toBe(1);
});
it('a lost GPS stream cannot save a partial best',()=>{
  const {step,clearWatch}=setup();
  fireEvent.click(screen.getByText('Start GPS test'));
  step(0);
  act(()=>vi.advanceTimersByTime(13000));
  expect(screen.getByText(/GPS signal lost/)).toBeVisible();
  expect(clearWatch).toHaveBeenCalledWith(45);
  expect(localStorage.length).toBe(0);
});
