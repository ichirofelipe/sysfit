import type { Rank } from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { readHunterIdentities } from './profileIdentity';
import { readProgression } from './sessionPersistence';
import type { RealtimeChannel } from '@supabase/supabase-js';

export interface ChatContact { id: string; name: string; channel_id: string }

export async function fetchChatContacts(): Promise<ChatContact[]> {
  const { data, error } = await getSupabaseBrowserClient().rpc('chat_contacts');
  if (error) throw new Error(error.message);
  return data ?? [];
}

export interface ChatMessage {
  id: string;
  channelType: 'clan' | 'friends' | 'public';
  channelId: string;
  senderId: string;
  senderName: string;
  senderRank: Rank;
  avatarUrl?: string;
  displayMode?: 'rank' | 'avatar';
  message: string;
  createdAt: string;
  isMine: boolean;
}

export type ChatChannelType = 'clan' | 'friends' | 'public';

interface ChatMessageRow {
  id: string;
  channel_type: string;
  channel_id: string;
  sender_id: string;
  sender_name: string;
  sender_rank: string;
  message: string;
  created_at: string;
}

const RANK_ORDER: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Monarch'];

function normalizeRank(value: unknown): Rank {
  return RANK_ORDER.includes(value as Rank) ? (value as Rank) : 'E';
}

function mapRowToMessage(row: ChatMessageRow, currentUserId: string): ChatMessage {
  return {
    id: row.id,
    channelType: row.channel_type as ChatChannelType,
    channelId: row.channel_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    senderRank: normalizeRank(row.sender_rank),
    message: row.message,
    createdAt: row.created_at,
    isMine: row.sender_id === currentUserId,
  };
}

async function attachMessageIdentities(messages: ChatMessage[]): Promise<ChatMessage[]> {
  const identities = await readHunterIdentities(messages.map((message) => message.senderId)).catch(() => null);
  if (!identities) return messages;
  return messages.map((message) => {
    const identity = identities[message.senderId];
    return {
      ...message,
      senderName: identity?.name ?? message.senderName,
      senderRank: identity?.rank ?? message.senderRank,
      avatarUrl: identity?.avatarUrl,
      displayMode: identity?.displayMode,
    };
  });
}

/**
 * Fetch recent messages for a given channel.
 */
export async function fetchChatMessages(
  channelType: ChatChannelType,
  channelId: string,
  cursor?: Pick<ChatMessage,'id'|'createdAt'>,
): Promise<ChatMessage[]> {
  if (!isSupabaseConfigured()) return [];
  const userId = useAuthStore.getState().currentUser?.id ?? '';
  const {data,error}=await getSupabaseBrowserClient().rpc('chat_history',{payload:{
    type:channelType,channel:channelId,before:cursor?.createdAt,id:cursor?.id,
  }});
  if(error || !Array.isArray(data)) throw new Error('Chat history unavailable.');
  return attachMessageIdentities(data.map((row:ChatMessageRow)=>mapRowToMessage(row,userId)));
}

/**
 * Send a message to a channel.
 */
export async function sendChatMessage(
  channelType: ChatChannelType,
  channelId: string,
  text: string,
): Promise<ChatMessage | null> {
  if (!isSupabaseConfigured()) return null;

  const currentUser = useAuthStore.getState().currentUser;
  if (!currentUser) return null;

  const progression = readProgression();
  const rank = (progression.rank ?? 'E') as Rank;

  let displayName = currentUser.name ?? 'Hunter';
  try {
    const profileDisplay = JSON.parse(
      localStorage.getItem('sysfit-profile-display') ?? '{}',
    ) as { name?: string };
    if (profileDisplay.name?.trim()) {
      displayName = profileDisplay.name.trim();
    }
  } catch { /* ignore */ }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      channel_type: channelType,
      channel_id: channelId,
      sender_id: currentUser.id,
      sender_name: displayName,
      sender_rank: rank,
      message: text.trim(),
    })
    .select('id, channel_type, channel_id, sender_id, sender_name, sender_rank, message, created_at')
    .single<ChatMessageRow>();

  if (error) {
    console.error('[chat] sendChatMessage error:', error.message);
    return null;
  }

  if (!data) return null;

  const [message] = await attachMessageIdentities([mapRowToMessage(data, currentUser.id)]);
  return message ?? null;
}

/**
 * Subscribe to real-time messages on a channel.
 * Returns the RealtimeChannel so the caller can unsubscribe.
 */
export function subscribeToChatChannel(
  channelType: ChatChannelType,
  channelId: string,
  onMessage: (message: ChatMessage) => void,
): RealtimeChannel | null {
  if (!isSupabaseConfigured()) return null;

  const currentUser = useAuthStore.getState().currentUser;
  const userId = currentUser?.id ?? '';

  const supabase = getSupabaseBrowserClient();
  const channelName = `chat:${channelType}:${channelId}`;

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => {
        const row = payload.new as ChatMessageRow;
        if (row.channel_type !== channelType || row.channel_id !== channelId) return;
        const message = mapRowToMessage(row, userId);
        void attachMessageIdentities([message]).then(([nextMessage]) => {
          onMessage(nextMessage ?? message);
        }).catch(() => onMessage(message));
      },
    )
    .subscribe();

  return channel;
}

/**
 * Unsubscribe from a chat channel.
 */
export function unsubscribeFromChatChannel(channel: RealtimeChannel | null): void {
  if (!channel) return;
  const supabase = getSupabaseBrowserClient();
  supabase.removeChannel(channel);
}
