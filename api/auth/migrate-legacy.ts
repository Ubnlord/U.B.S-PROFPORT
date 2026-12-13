import { createClient } from '@supabase/supabase-js';
import { authenticateClientUser } from '../../src/db/bankingRepo.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || email.length > 190 || !password || password.length > 128) {
    return res.status(400).json({ error: 'A valid email address and password are required.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const legacyDbConfigured =
    Boolean(process.env.DATABASE_URL?.trim()) ||
    ['SQL_HOST', 'SQL_USER', 'SQL_PASSWORD', 'SQL_DB_NAME'].every((key) =>
      Boolean(process.env[key]?.trim())
    );

  if (!supabaseUrl || !serviceRoleKey || !legacyDbConfigured) {
    return res.status(503).json({
      error: 'Legacy account migration is not configured yet. The legacy database connection and server-only Supabase service key must be configured before existing accounts can be migrated.'
    });
  }

  try {
    const legacy = await authenticateClientUser(email, password);
    if (!legacy.ok || legacy.user.role !== 'user') {
      return res.status(401).json({ error: 'The legacy account could not be verified. Check the credentials or contact support.' });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const user = legacy.user;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: user.fullName,
        phone: user.phone,
        county: user.county,
        country: user.country,
        home_address: user.homeAddress,
        city: user.city,
        state: user.state,
        postal_code: user.postalCode,
        date_of_birth: user.dateOfBirth,
        occupation: user.occupation,
        account_type: user.accountType,
        preferred_currency: user.preferredCurrency,
        preferred_language: user.preferredLanguage
      }
    });

    if (error) {
      if (/already|exists|registered/i.test(error.message)) {
        return res.status(409).json({ error: 'A Supabase account already exists for this email. Sign in or use password recovery.' });
      }
      console.error('Legacy account migration createUser failed:', error.message);
      return res.status(502).json({ error: 'The verified legacy account could not be transferred to customer authentication.' });
    }

    return res.status(200).json({ migrated: true, userId: data.user.id });
  } catch (error) {
    console.error('Legacy account migration failed:', error);
    return res.status(503).json({ error: 'The legacy account source could not be reached. Try again later.' });
  }
}
