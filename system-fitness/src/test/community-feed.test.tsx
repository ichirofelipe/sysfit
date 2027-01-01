import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {MemoryRouter,Route,Routes} from 'react-router-dom';
import {afterEach,expect,it,vi} from 'vitest';
import {HomeScreen} from '../screens/home/HomeScreen';
import {ProfilePosts} from '../screens/home/ProfilePosts';
import {OtherHunterProfileScreen} from '../screens/social/OtherHunterProfileScreen';

const api=vi.hoisted(()=>({posts:vi.fn(),comments:vi.fn(),reply:vi.fn(),post:vi.fn(),like:vi.fn(),rank:'E'}));
vi.mock('../services/supabaseFeed',()=>({
  readSupabaseFeedPosts:api.posts,readSupabaseFeedComments:api.comments,
  appendSupabaseFeedPost:api.post,appendSupabaseFeedComment:api.reply,toggleSupabaseFeedLike:api.like,
}));
vi.mock('../services/sessionPersistence',()=>({readProgression:()=>({rank:api.rank})}));
vi.mock('../services/hunterAssessment',()=>({useAssessment:()=>({})}));
vi.mock('../stores/useAuthStore',()=>({useAuthStore:()=>({id:'new',name:'Rookie'})}));
vi.mock('../screens/overlays/useInbox',()=>({useInbox:()=>({items:[]})}));
vi.mock('../services/supabaseSocialGraph',()=>({readOtherHunterProfileData:async()=>null}));
afterEach(()=>{api.rank='E';cleanup();vi.unstubAllGlobals();vi.resetAllMocks();});
const first={id:'one',userId:'other',hunter:'Scout',rankKey:'D',time:'Just now',content:'My first clear!',likes:0,comments:0};
const renderFeed=()=>render(<MemoryRouter initialEntries={['/feed']}><HomeScreen/></MemoryRouter>);

it.each([
  ['E',['Latest','Following','Events']],
  ['D',['Latest','Following','Clan','Events']],
] as const)('keeps public hunter posts in Latest with the Rank %s News filters',async(rank,labels)=>{
  api.rank=rank;
  api.posts.mockResolvedValue({items:[first]});
  renderFeed();
  expect(await screen.findByText(first.content)).toBeVisible();
  const filters=within(screen.getByRole('group',{name:'Feed filters'}));
  expect(filters.getAllByRole('button').map(button=>button.textContent)).toEqual(labels);
  expect(filters.getByRole('button',{name:'Latest',pressed:true})).toBeVisible();
});

it('opens public posts from a hunter name even when game stats are private',async()=>{
  const next={id:'one',created_at:'2026-12-29'};
  api.posts.mockResolvedValueOnce({items:[first]})
    .mockResolvedValueOnce({items:[first],next,liked:{one:true}})
    .mockResolvedValueOnce({items:[{...first,id:'two',content:'My earlier clear'}]})
    .mockResolvedValue({items:[]});
  api.comments.mockResolvedValue({items:[]});
  render(<MemoryRouter initialEntries={['/feed']}><Routes>
    <Route path="/feed" element={<HomeScreen/>}/>
    <Route path="/social/hunter/:id" element={<OtherHunterProfileScreen/>}/>
  </Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button',{name:"View Scout's profile"}));
  await screen.findByText('Game stats are private.');
  const wall=within(await screen.findByRole('region',{name:'Public posts'}));
  await wall.findByText(first.content);
  expect(api.posts).toHaveBeenLastCalledWith('new',{authorId:'other'},undefined);
  expect(wall.queryByRole('button',{name:'Post'})).toBeNull();
  expect(wall.getByRole('button',{name:'Like',pressed:true})).toBeVisible();
  fireEvent.click(wall.getByRole('button',{name:'Load more posts'}));
  fireEvent.click(await wall.findByText('My earlier clear'));
  expect(api.posts).toHaveBeenLastCalledWith('new',{authorId:'other'},next);
  await screen.findByText('Be the first to comment.');
  expect(api.comments).toHaveBeenLastCalledWith('new','two',undefined);
  act(()=>window.dispatchEvent(new Event('sysfit:blocks')));
  expect(await wall.findByText('No public posts yet')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(wall.queryByText('My earlier clear')).toBeNull();
});

it('lets a hunter publish their first post directly from My posts',async()=>{
  api.posts.mockResolvedValue({items:[]});
  api.post.mockResolvedValue({...first,userId:'new'});
  render(<MemoryRouter><ProfilePosts/></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button',{name:'Write a post'}));
  expect(api.posts).toHaveBeenCalledWith('new','mine',undefined);
  fireEvent.change(screen.getByLabelText('Post text'),{target:{value:first.content}});
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Post'}));
  expect(await screen.findByText(first.content,{selector:'div'})).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button',{name:'Open post menu'})).toBeVisible();
});

it('opens Latest for Rank E and allows liking, commenting and publishing without leaving it',async()=>{
  api.posts.mockResolvedValue({items:[first]});
  api.comments.mockResolvedValue({items:[]});
  api.like.mockResolvedValue({liked:true,likes:1});
  api.reply.mockResolvedValue({id:'reply',userId:'new',rankKey:'E',hunter:'Rookie',postId:'one',text:'Congrats!'});
  api.post.mockResolvedValue({...first,id:'two',userId:'new',rankKey:'E',content:'Hello from Rank E'});
  renderFeed();
  expect(await screen.findByText(first.content)).toBeVisible();
  expect(api.posts).toHaveBeenCalledWith('new','all',undefined);
  expect(screen.queryByText(/Awakening|Earn Rank D|Hunter journey|Arena challenges/i)).toBeNull();
  expect(screen.queryByRole('link',{name:'Clans'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Like'}));
  expect(await screen.findByRole('button',{name:'1 Like',pressed:true})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Comment'}));
  await screen.findByText('Be the first to comment.');
  fireEvent.change(screen.getByLabelText('Add a comment'),{target:{value:'Congrats!'}});
  fireEvent.click(screen.getByRole('button',{name:'Send comment'}));
  expect(await screen.findByText('Congrats!')).toBeVisible();
  expect(api.reply).toHaveBeenCalledWith('new',expect.objectContaining({postId:'one',rankKey:'E'}));
  fireEvent.click(screen.getByRole('button',{name:'Close dialog'}));
  expect(screen.getByRole('button',{name:'1 Comment'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Post'}));
  fireEvent.change(screen.getByLabelText('Post text'),{target:{value:'Hello from Rank E'}});
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Post'}));
  expect(await screen.findByText('Hello from Rank E',{selector:'div'})).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText(first.content)).toBeVisible();
  expect(screen.getByRole('button',{name:'Latest',pressed:true})).toBeVisible();
});
it('loads the next page on scroll, isolates events, and refreshes from the beginning',async()=>{
  let intersect=()=>{};
  vi.stubGlobal('IntersectionObserver',class{
    constructor(cb:(entries:{isIntersecting:boolean}[])=>void){intersect=()=>cb([{isIntersecting:true}]);}
    observe(){}
    disconnect(){}
  });
  const next={id:'one',created_at:'2026-12-29'};
  api.posts.mockResolvedValueOnce({items:[first],next})
    .mockResolvedValueOnce({items:[first,{...first,id:'two',content:'Older update'}]})
    .mockResolvedValueOnce({items:[]}).mockResolvedValue({items:[first]});
  renderFeed();
  await screen.findByText('Load more posts');
  await act(async()=>intersect());
  expect(await screen.findByText('Older update')).toBeVisible();
  expect(api.posts).toHaveBeenLastCalledWith('new','all',next);
  expect(screen.getAllByText(first.content)).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Events'}));
  expect(screen.getByText('Arena challenges')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Latest'}));
  expect(await screen.findByText('No posts here yet')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Refresh posts'}));
  expect(await screen.findByText(first.content)).toBeVisible();
  expect(api.posts).toHaveBeenLastCalledWith('new','all',undefined);
});
