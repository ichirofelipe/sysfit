import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { FloatingChat } from '../components/FloatingChat/FloatingChat';
import type { ChatMessage } from '../services/supabaseChat';

const chat = vi.hoisted(() => ({
  fetchChatContacts: vi.fn(),
  fetchChatMessages: vi.fn(),
  sendChatMessage: vi.fn(),
  subscribeToChatChannel: vi.fn(),
  unsubscribeFromChatChannel: vi.fn(),
}));

vi.mock('../services/supabaseChat', () => chat);
vi.mock('../lib/supabase', () => ({ isSupabaseConfigured: () => true }));
vi.mock('../stores/useAuthStore', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({ currentUser: { id: 'test' } }),
}));
vi.mock('../services', () => ({ services: { social: { getMyClanSummary: async () => null } } }));

function openChat() {
  render(<MemoryRouter><FloatingChat rankKey="C" rankColor="#55bbff" visible /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Open chat' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  chat.fetchChatMessages.mockResolvedValue([]);
  chat.fetchChatContacts.mockResolvedValue([{ id: 'abcdef12', name: 'Mira', channel_id: 'direct' }]);
});

it('keeps suggestions as drafts and separates public and friend conversations', async () => {
  openChat();
  fireEvent.click(await screen.findByRole('button', { name: 'Talk training' }));
  expect(screen.getByRole('textbox')).toHaveFocus();
  expect(chat.sendChatMessage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Friends' }));
  expect(chat.unsubscribeFromChatChannel).toHaveBeenCalledOnce();
  fireEvent.click(await screen.findByRole('button', { name: /Mira/ }));
  expect(chat.fetchChatMessages).toHaveBeenLastCalledWith('friends', 'direct');
  expect(await screen.findByText('Send a direct message to Mira.')).toBeInTheDocument();
  expect(screen.getByRole('textbox')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Back to friends' }));
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('loads earlier pages without dropping the newest messages or duplicating the boundary',async()=>{
  const rows=Array.from({length:50},(_,i)=>({
    id:String(i+1),channelId:'global',channelType:'public',senderId:'test',senderName:'Hunter',
    senderRank:'C',isMine:true,createdAt:new Date(1e12+i*1000).toISOString(),message:'Post '+(i+1),
  }));
  chat.fetchChatMessages.mockResolvedValueOnce(rows).mockResolvedValueOnce([
    {...rows[0],id:'0',message:'Oldest',createdAt:new Date(1e12-1000).toISOString()},rows[0],
  ]);
  openChat();
  fireEvent.click(await screen.findByRole('button',{name:'Load earlier messages'}));
  expect(await screen.findByText('Oldest')).toBeInTheDocument();
  expect(screen.getByText('Post 1')).toBeInTheDocument();
  expect(screen.getByText('Post 50')).toBeInTheDocument();
  expect(chat.fetchChatMessages).toHaveBeenLastCalledWith('public','global',rows[0]);
});

it('retries history and keeps a failed draft until the explicit send succeeds', async () => {
  chat.fetchChatMessages.mockRejectedValueOnce(new Error('offline'));
  const message: ChatMessage = {
    id: '1', channelId: 'global', channelType: 'public', senderId: 'test', senderName: 'Hunter',
    senderRank: 'C', isMine: true, createdAt: '2026-01-01T00:00:00Z', message: 'Hello',
  };
  chat.sendChatMessage.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(message);
  openChat();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  await screen.findByText('Start the conversation');
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'Hello' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Message not sent');
  expect(input).toHaveValue('Hello');
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  await waitFor(() => expect(input).toHaveValue(''));
  expect(chat.sendChatMessage).toHaveBeenCalledWith('public', 'global', 'Hello');
  expect(screen.getByRole('log')).toHaveTextContent('Hello');
});
