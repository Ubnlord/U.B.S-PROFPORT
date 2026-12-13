import {
  resolveBrowserSupabaseConfig,
  resolveServerSupabaseConfig,
} from '../src/lib/supabaseConfig.ts';

export default function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const browserSupabase = resolveBrowserSupabaseConfig(process.env);
  const serverSupabase = resolveServerSupabaseConfig(process.env);
  const databaseConfigured = Boolean(
    process.env.DATABASE_URL?.trim() ||
      (process.env.SQL_HOST?.trim() &&
        process.env.SQL_USER?.trim() &&
        process.env.SQL_DB_NAME?.trim())
  );
  return res.status(200).json({
    ok: true,
    service: 'UBS-PROFORT',
    runtime: 'vercel',
    databaseConfigured,
    supabase: {
      clientConfigured: Boolean(browserSupabase),
      adminConfigured: Boolean(serverSupabase),
    },
  });
}
