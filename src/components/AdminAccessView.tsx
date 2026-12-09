import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase.ts';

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
    if (roleError) setError('Administrator role could not be verified. Contact the system owner.');
    else if (isAdmin !== true) setError('This account does not have administrator access.');
    else setVerifiedEmail(authData.user.email ?? email);
    setBusy(false);
  };

  const signOut = async () => {
    await supabase?.auth.signOut();
    setVerifiedEmail('');
    setPassword('');
  };

  return <main className="min-h-screen bg-slate-950 px-5 py-12 text-white">
    <section className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-xl">
      <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Restricted access</p>
      <h1 className="mt-2 text-2xl font-semibold">Administrator sign in</h1>
      {verifiedEmail ? <>
        <div role="status" className="mt-6 rounded-xl border border-emerald-800 bg-emerald-950/40 p-4">
          <p className="font-semibold text-emerald-300">Administrator identity verified</p>
          <p className="mt-1 break-all text-sm text-slate-300">{verifiedEmail}</p>
          <p className="mt-3 text-sm text-slate-300">The private administrator role check passed. Administrative banking operations remain disabled until independently verified services are connected.</p>
        </div>
        <button onClick={signOut} className="mt-5 w-full rounded-lg border border-slate-700 px-4 py-3 text-sm">Sign out</button>
      </> : <form onSubmit={verifyAdministrator} className="mt-6 space-y-4">
        <label className="block text-sm">Administrator email
          <input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-white" />
        </label>
        <label className="block text-sm">Password
          <input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-white" />
        </label>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-white px-4 py-3 font-semibold text-slate-950 disabled:opacity-50">{busy ? 'Verifying…' : 'Verify administrator access'}</button>
      </form>}
      <button onClick={onBackHome} className="mt-5 w-full text-sm text-slate-400 underline">Back to website</button>
    </section>
  </main>;
}
