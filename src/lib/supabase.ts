import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveBrowserSupabaseConfig } from './supabaseConfig.ts';

// The publishable key is designed for browser use. Database access remains protected by RLS.
const config = resolveBrowserSupabaseConfig(import.meta.env as Record<string, unknown>);

export const supabase: SupabaseClient | null = config
  ? createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
