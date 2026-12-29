import {beforeEach,it,expect,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {DeleteAccount} from '../screens/settings/DeleteAccount';

const api=vi.hoisted(()=>({rpc:vi.fn(),remove:vi.fn(),logOut:vi.fn()}));
vi.mock('../lib/supabase',()=>({localDemo:false,getSupabaseBrowserClient:()=>({
  rpc:api.rpc,storage:{from:()=>({remove:api.remove})},
})}));
vi.mock('../services',()=>({services:{auth:{logOut:api.logOut}}}));
vi.mock('../stores/useAuthStore',()=>{
  const state={currentUser:{id:'owner',name:'Tester'}};
  return {useAuthStore:Object.assign((fn:(s:typeof state)=>unknown)=>fn(state),{getState:()=>state})};
});
beforeEach(()=>vi.resetAllMocks());
function confirm(){
  render(<DeleteAccount/>);
  fireEvent.click(screen.getByText('Delete my account'));
  const remove=screen.getByRole('button',{name:'Permanently delete my account'});
  expect(remove).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'DELETE'}});
  fireEvent.click(remove);
}
it('checks the signed-in owner, removes avatars before Auth, then signs out',async()=>{
  api.rpc.mockResolvedValueOnce({data:['owner/avatar.jpg']}).mockResolvedValueOnce({data:true});
  api.remove.mockResolvedValue({error:null});
  api.logOut.mockResolvedValue(undefined);
  confirm();
  await waitFor(()=>expect(api.logOut).toHaveBeenCalledOnce());
  expect(api.rpc).toHaveBeenNthCalledWith(1,'remove_my_account',{confirmation:'preview',expected_owner:'owner'});
  expect(api.remove).toHaveBeenCalledWith(['owner/avatar.jpg']);
  expect(api.rpc).toHaveBeenNthCalledWith(2,'remove_my_account',{confirmation:'DELETE',expected_owner:'owner'});
  expect(api.remove.mock.invocationCallOrder[0]).toBeLessThan(api.rpc.mock.invocationCallOrder[1]);
});
it('stops when a file does not belong to the account',async()=>{
  api.rpc.mockResolvedValueOnce({data:['someone-else/avatar.jpg']});
  confirm();
  expect(await screen.findByRole('alert')).toHaveTextContent('verify uploaded files');
  expect(api.remove).not.toHaveBeenCalled();
  expect(api.rpc).toHaveBeenCalledOnce();
  expect(api.logOut).not.toHaveBeenCalled();
});
it('keeps the session available when avatar cleanup fails',async()=>{
  api.rpc.mockResolvedValueOnce({data:['owner/avatar.jpg']});
  api.remove.mockResolvedValue({error:new Error('offline')});
  confirm();
  expect(await screen.findByRole('alert')).toHaveTextContent('remove all avatars');
  expect(api.rpc).toHaveBeenCalledOnce();
  expect(api.logOut).not.toHaveBeenCalled();
});
