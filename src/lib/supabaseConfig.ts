export interface BrowserSupabaseConfig {
  url: string;
  publishableKey: string;
}

export interface ServerSupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

function cleanHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function cleanNonEmptySecret(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveBrowserSupabaseConfig(
  env: Record<string, unknown>
): BrowserSupabaseConfig | null {
  const url = cleanHttpUrl(env.VITE_SUPABASE_URL);
  const publishableKey =
    cleanNonEmptySecret(env.VITE_SUPABASE_PUBLISHABLE_KEY) ??
    cleanNonEmptySecret(env.VITE_SUPABASE_ANON_KEY);

  if (!url || !publishableKey) {
    return null;
  }

  return { url, publishableKey };
}

export function resolveServerSupabaseConfig(
  env: Record<string, unknown>
): ServerSupabaseConfig | null {
  const url = cleanHttpUrl(env.SUPABASE_URL) ?? cleanHttpUrl(env.VITE_SUPABASE_URL);
  const serviceRoleKey = cleanNonEmptySecret(env.SUPABASE_SERVICE_ROLE_KEY);

  if (!url || !serviceRoleKey) {
    return null;
  }

  return { url, serviceRoleKey };
}
