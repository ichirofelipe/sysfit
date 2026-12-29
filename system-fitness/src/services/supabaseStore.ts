import { getSupabaseBrowserClient, isSupabaseConfigured } from '../lib/supabase';
import { readProgression } from './sessionPersistence';

export async function readSupabaseStoreState(userId:string) {
  if (!isSupabaseConfigured() || userId==='guest') return {coins:readProgression().coins ?? 0};
  const {data,error}=await getSupabaseBrowserClient().from('progression_state')
    .select('coins').eq('user_id',userId).single<{coins:number}>();
  if(error) throw new Error(error.message);
  return data;
}
