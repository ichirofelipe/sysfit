import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
import {Multiplayer} from '../screens/arena/Multiplayer';

const request=vi.hoisted(()=>vi.fn());
vi.mock('../services/multiplayer',async original=>({
  ...await original<typeof import('../services/multiplayer')>(),multiplayer:request,
}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:()=> 'hunter'}));
vi.mock('../services/supabasePlayerState',()=>({syncSupabasePlayerCompatibilityState:async()=>{}}));
vi.mock('../components/Hub/Hub',()=>({Hub:({children}:{children:React.ReactNode})=>children}));
const lobby={id:'room',mode:'royale',seats:8,me:1,players:[{seat:1,name:'Test',ready:false}],
  rules:'equal',fee:10,status:'waiting',balance:20,results:[],now:new Date().toISOString(),expires:new Date(Date.now()+60000).toISOString()};
function mount(game:string){
  render(<MemoryRouter initialEntries={['/arena/multiplayer?game='+game]}><Multiplayer/></MemoryRouter>);
}
afterEach(()=>{cleanup();request.mockReset();});
it('separates paid public matchmaking from explicit fee confirmation',async()=>{
  request.mockResolvedValueOnce({balance:20}).mockResolvedValue(lobby);
  mount('royale');
  fireEvent.click(await screen.findByText('Equal stats'));
  fireEvent.click(screen.getByText('10 Gold entry'));
  expect(screen.getByText(/Net win/)).toHaveTextContent('+70');
  fireEvent.click(screen.getByText('Find a 10 Gold match'));
  const confirm=await screen.findByText('Ready · Pay 10 Gold at start');
  expect(request).toHaveBeenLastCalledWith('hunter','find',expect.objectContaining({paid:true,mode:'royale',rules:'equal'}));
  fireEvent.click(confirm);
  expect(request).toHaveBeenLastCalledWith('hunter','ready',{id:'room',fee:10,ready:true});
  await waitFor(()=>expect(confirm).toBeEnabled());
});
it('keeps free games available on a zero balance',async()=>{
  request.mockResolvedValue({balance:0});
  mount('fitness');
  expect(await screen.findByText('Find a free match')).toBeEnabled();
  fireEvent.click(screen.getByText('10 Gold entry'));
  expect(screen.getByText('Need 10 Gold')).toBeDisabled();
  expect(screen.getByText(/Create free room/)).toBeEnabled();
});
it('resumes the existing room after navigation and displays the actual settlement',async()=>{
  request.mockResolvedValue({...lobby,mode:'clash',seats:2,status:'finished',champion:1,credit:20,balance:30});
  mount('fitness');
  expect(await screen.findByText(/20 Gold paid/)).toHaveTextContent('Net +10');
  expect(screen.getByText('Hunter Clash')).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
});
