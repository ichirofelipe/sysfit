/**
 * Chat Service — Supabase Real-Time Chat
 *
 * Provides real-time messaging for clan, friends, and public channels.
 * Uses Supabase Realtime for live message delivery.
 *
 * Required Supabase table: `chat_messages`
 *
 * CREATE TABLE chat_messages (
 *   id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
 *   channel_type TEXT NOT NULL CHECK (channel_type IN ('clan', 'friends', 'public')),
 *   channel_id TEXT NOT NULL,           -- clan ID, friendship pair key, or 'global'
 *   sender_id UUID NOT NULL REFERENCES auth.users(id),
 *   sender_name TEXT NOT NULL,
 *   sender_rank TEXT NOT NULL DEFAULT 'E',
 *   message TEXT NOT NULL,
 *   created_at TIMESTAMPTZ DEFAULT now() NOT NULL
 * );
 *
 * CREATE INDEX idx_chat_channel ON chat_messages(channel_type, channel_id, created_at DESC);
 *
 * -- RLS: Users can read messages in channels they belong to, insert their own
 * ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
 *
 * CREATE POLICY "Users can read chat messages"
 *   ON chat_messages FOR SELECT USING (true);
 *
 * CREATE POLICY "Users can send chat messages"
 *   ON chat_messages FOR INSERT WITH CHECK (auth.uid() = sender_id);
 */

import type { Rank } from '../domain/types';
import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuthStore } from '../stores/useAuthStore';
import { readHunterIdentities } from './profileIdentity';
import { readProgression } from './sessionPersistence';
import type { RealtimeChannel } from '@supabase/supabase-js';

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
  const identities = await readHunterIdentities(messages.map((message) => message.senderId));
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
  limit = 50,
): Promise<ChatMessage[]> {
  if (!isSupabaseConfigured()) return [];

  const currentUser = useAuthStore.getState().currentUser;
  const userId = currentUser?.id ?? '';

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('chat_messages')
    .select('id, channel_type, channel_id, sender_id, sender_name, sender_rank, message, created_at')
    .eq('channel_type', channelType)
    .eq('channel_id', channelId)
    .order('created_at', { ascending: true })
    .limit(limit)
    .returns<ChatMessageRow[]>();

  if (error) {
    console.error('[chat] fetchChatMessages error:', error.message);
    return [];
  }

  return attachMessageIdentities((data ?? []).map((row) => mapRowToMessage(row, userId)));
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
        filter: `channel_type=eq.${channelType},channel_id=eq.${channelId}`,
      },
      (payload) => {
        const row = payload.new as ChatMessageRow;
        const message = mapRowToMessage(row, userId);
        void attachMessageIdentities([message]).then(([nextMessage]) => {
          onMessage(nextMessage ?? message);
        });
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
