import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it} from 'vitest';
import {CameraPlacement} from '../screens/arena/CameraPlacement';
import {isSide,selectSide} from '../screens/arena/cameraOrientation';
import {experiments} from '../lib/movementLab';

afterEach(()=>{
  cleanup();
  for(const key of ['push','plank','squat','jumps'])selectSide(key,false);
});

it.each(['push','plank'] as const)('updates all floor placement details for %s',move=>{
  render(<CameraPlacement move={move}/>);
  expect(screen.getByText('0.8–1.2 m')).toBeVisible();
  expect(screen.getByText('~8°')).toBeVisible();
  expect(screen.getByText('Portrait')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Side'}));
  expect(isSide(move)).toBe(true);
  expect(screen.getByRole('button',{name:'Side',pressed:true})).toBeVisible();
  expect(screen.getByText('1.5–2 m')).toBeVisible();
  expect(screen.getByText('~5°')).toBeVisible();
  expect(screen.getByText('Landscape')).toBeVisible();
  expect(screen.getByText('Overhead')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Front'}));
  expect(isSide(move)).toBe(false);
  expect(screen.getByText('From hands')).toBeVisible();
});

it('keeps the optional grip guide separate from placement and remembers the selected view per movement',()=>{
  const {rerender}=render(<CameraPlacement move="push"/>);
  const toggle=screen.getByText('Push-up variations');
  expect(toggle.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(toggle);
  expect(toggle.closest('details')).toHaveAttribute('open');
  expect(screen.getByRole('img',{name:/tucked/})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Side'}));
  rerender(<CameraPlacement move="squat"/>);
  expect(screen.getByRole('button',{name:'Front',pressed:true})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Side'}));
  expect(screen.getByText('Portrait')).toBeVisible();
  expect(screen.getByText('~20°')).toBeVisible();
  rerender(<CameraPlacement move="push"/>);
  expect(screen.getByText('Landscape')).toBeVisible();
});

it.each(Object.keys(experiments) as (keyof typeof experiments)[])('matches the practice view for %s',move=>{
  render(<CameraPlacement move={move}/>);
  if(move==='jumps'){
    expect(screen.getByRole('img',{name:/^Front view/})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Side'}));
    expect(screen.getByRole('img',{name:/^Side view/})).toBeVisible();
  }else expect(screen.getByText(experiments[move][1])).toBeVisible();
  expect(screen.getByText(move==='climbers'?'Landscape':'Portrait')).toBeVisible();
});
