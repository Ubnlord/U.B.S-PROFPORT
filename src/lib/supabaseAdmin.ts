import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveServerSupabaseConfig } from './supabaseConfig.ts';

let cachedAdminClient: SupabaseClient | null | undefined;
let cachedConfigKey = '';

export function getSupabaseAdminClient(): SupabaseClient | null {
  const config = resolveServerSupabaseConfig(process.env);
  if (!config) {
    cachedAdminClient = null;
    cachedConfigKey = '';
    return null;
  }

  const nextKey = `${config.url}::${config.serviceRoleKey.length}`;
  if (cachedAdminClient && cachedConfigKey === nextKey) {
    return cachedAdminClient;
  }

  cachedConfigKey = nextKey;
  cachedAdminClient = createClient(config.url, config.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return cachedAdminClient;
}
