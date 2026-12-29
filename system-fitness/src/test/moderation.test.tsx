import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ModerationMenu } from '../components/Moderation';

const rpc=vi.hoisted(()=>vi.fn());
vi.mock('../lib/supabase',()=>({getSupabaseBrowserClient:()=>({rpc})}));

it('requires confirmation and leaves the post visible after a failed deletion',async()=>{
  const removed=vi.fn();
  rpc.mockResolvedValueOnce({error:{message:'offline'}}).mockResolvedValueOnce({error:null});
  render(<ModerationMenu id="post" author="a" name="Me" kind="post" mine onDelete={removed}/>);
  fireEvent.click(screen.getByRole('button',{name:'Open post menu'}));
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete permanently'));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(removed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete permanently'));
  await vi.waitFor(()=>expect(removed).toHaveBeenCalledOnce());
});

it('accepts a report only after a reason is selected',async()=>{
  rpc.mockResolvedValueOnce({error:null});
  render(<ModerationMenu id="m" author="b" name="Hunter" kind="message"/>);
  fireEvent.click(screen.getByRole('button',{name:'Open message menu'}));
  fireEvent.click(screen.getByRole('button',{name:'Report message'}));
  expect(screen.getByText('Send report')).toBeDisabled();
  fireEvent.click(screen.getByText('Spam'));
  fireEvent.click(screen.getByText('Send report'));
  expect(await screen.findByText('Report received')).toBeInTheDocument();
  expect(rpc).toHaveBeenLastCalledWith('moderate_content',{payload:{action:'report',kind:'message',id:'m',reason:'Spam'}});
});
