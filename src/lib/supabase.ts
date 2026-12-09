import { createClient } from '@supabase/supabase-js';

// The publishable key is designed for browser use. Database access remains protected by RLS.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://gbabwzxoqimrqgudfiqq.supabase.co';
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || import.meta.env.VITE_SUPABASE_ANON_KEY
  || 'sb_publishable_C8FNvpnYXicD9LULM2LjeA_ZsLBs1tE';

export const supabase = createClient(url, publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
