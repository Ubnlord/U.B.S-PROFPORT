import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase.ts';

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
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [profiles, setProfiles] = useState<CustomerProfile[]>([]);
  const [profileError, setProfileError] = useState('');
  const [error, setError] = useState('');

  const verifyAdministrator = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) { setError('Supabase is not configured.'); return; }
    setBusy(true); setError(''); setVerifiedEmail(''); setProfiles([]); setProfileError('');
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
      setLoadingProfiles(true);
      const { data, error: readError } = await supabase
        .from('profiles')
        .select('id, full_name, phone, country, city, preferred_currency, preferred_language')
        .limit(100);
      if (readError) setProfileError('Customer profile list is unavailable. Check the administrator read policy.');
      else setProfiles((data ?? []) as CustomerProfile[]);
      setLoadingProfiles(false);
    }
    setBusy(false);
  };

  const signOut = async () => {
    await supabase?.auth.signOut();
    setVerifiedEmail('');
    setPassword('');
    setProfiles([]);
    setProfileError('');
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
      {verifiedEmail ? <>
        <div role="status" className="rounded-xl border border-emerald-800 bg-emerald-950/40 p-4">
          <p className="font-semibold text-emerald-300">Administrator identity verified</p>
          <p className="mt-1 break-all text-sm text-slate-300">{verifiedEmail}</p>
          <p className="mt-2 text-sm text-slate-300">Read-only customer profile access. Financial actions are not enabled in this workspace.</p>
        </div>
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Customer profiles</h2>
              <p className="mt-1 text-sm text-slate-400">Profiles visible under the existing administrator row-level security policy.</p>
            </div>
            <span className="rounded-full border border-slate-700 px-3 py-1 text-sm">{profiles.length} loaded</span>
          </div>
          {loadingProfiles ? <p className="mt-5 text-sm text-slate-400">Loading customer profiles…</p>
            : profileError ? <p role="alert" className="mt-5 text-sm text-amber-300">{profileError}</p>
            : profiles.length === 0 ? <p className="mt-5 text-sm text-slate-400">No customer profiles are currently available to this administrator account.</p>
            : <div className="mt-5 divide-y divide-slate-800">
              {profiles.map(profile => <article key={profile.id} className="py-4 first:pt-0 last:pb-0">
                <p className="font-medium">{profile.full_name || 'Name not provided'}</p>
                <p className="mt-1 break-all font-mono text-xs text-slate-500">{profile.id}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                  {profile.phone && <span>{profile.phone}</span>}
                  {(profile.city || profile.country) && <span>{[profile.city, profile.country].filter(Boolean).join(', ')}</span>}
                  {profile.preferred_currency && <span>{profile.preferred_currency}</span>}
                  {profile.preferred_language && <span>{profile.preferred_language}</span>}
                </div>
              </article>)}
            </div>}
        </section>
        <button onClick={signOut} className="mt-6 rounded-lg border border-slate-700 px-5 py-3 text-sm">Sign out</button>
      </> : <section className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-xl">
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
