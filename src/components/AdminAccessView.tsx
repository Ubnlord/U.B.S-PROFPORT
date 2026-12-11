import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase.ts';
import { SupabaseAdminDashboard } from './SupabaseAdminDashboard.tsx';

type CustomerProfile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  country: string | null;
  city: string | null;
  preferred_currency: string | null;
  preferred_language: string | null;
};

export function AdminAccessView({ onBackHome }: { onBackHome: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [error, setError] = useState('');

  const verifyAdministrator = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) { setError('Supabase is not configured.'); return; }
    setBusy(true); setError(''); setVerifiedEmail('');
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(), password,
    });
    if (authError) {
      setError(authError.message);
      setBusy(false);
      return;
    }
    const { data: isAdmin, error: roleError } = await supabase.rpc('current_user_is_admin');
    if (roleError) {
      setError('Administrator role could not be verified. Contact the system owner.');
      await supabase.auth.signOut();
    } else if (isAdmin !== true) {
      setError('This account does not have administrator access.');
      await supabase.auth.signOut();
    } else {
      setVerifiedEmail(authData.user.email ?? email);
    }
    setBusy(false);
  };

  const signOut = async () => {
    await supabase?.auth.signOut();
    setVerifiedEmail('');
    setPassword('');
  };

  return <main className="min-h-screen bg-slate-950 px-5 py-8 text-white">
    <section className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Restricted access</p>
          <h1 className="mt-2 text-2xl font-semibold">Administrator workspace</h1>
        </div>
        <button onClick={onBackHome} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">Back to website</button>
      </div>
      {verifiedEmail ? <SupabaseAdminDashboard email={verifiedEmail} onSignOut={signOut} /> : <section className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-xl">
        <h2 className="text-xl font-semibold">Administrator sign in</h2>
        <form onSubmit={verifyAdministrator} className="mt-6 space-y-4">
          <label className="block text-sm">Administrator email
            <input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-white" />
          </label>
          <label className="block text-sm">Password
            <input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-white" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-white px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? 'Verifying…' : 'Verify administrator access'}</button>
        </form>
      </section>}
    </section>
  </main>;
}
