import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
import {Hub} from '../components/Hub/Hub';

const hunter=vi.hoisted(()=>({id:'user',displayMode:'avatar',avatarUrl:'/photo.jpg',hunterIcon:'ember',sex:'female'}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:(selector:(state:{currentUser:typeof hunter})=>typeof hunter)=>selector({currentUser:hunter})}));
vi.mock('../services/sessionPersistence',()=>({readProgression:()=>({rank:'B'})}));
afterEach(cleanup);

it('links the active photo to the hunter profile and falls back to the chosen icon on image failure',()=>{
  render(<MemoryRouter><Hub>Dashboard</Hub></MemoryRouter>);
  const link=screen.getByRole('link',{name:'Open my profile'});
  expect(link).toHaveAttribute('href','/profile');
  expect(link.querySelector('img')).toHaveAttribute('src','/photo.jpg');
  fireEvent.error(link.querySelector('img')!);
  expect(link.querySelector('img')).toHaveAttribute('src','/hunters/icons/ember.webp');
});
