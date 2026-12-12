import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase.ts';

type CustomerRecord = { id: string; record_type: string; data: Record<string, unknown>; created_at: string };
export function CustomerRecordsPortal({ user, profile, message, onSignOut, onRefresh }: {
  user: { id: string; email?: string }; profile: Record<string, unknown> | null; message: string;
  onSignOut: () => void; onRefresh: () => Promise<void>;
}) {
  const [records, setRecords] = useState<CustomerRecord[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const loadRecords = async () => {
    if (!supabase) return;
    const { data, error: queryError } = await supabase.from('customer_records')
      .select('id,record_type,data,created_at').order('created_at', { ascending: false });
    if (queryError) throw queryError;
    setRecords((data ?? []) as CustomerRecord[]);
  };
  useEffect(() => { loadRecords().catch(e => setError(e.message || 'Unable to load records.')); }, [user.id]);
  const addRecord = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !title.trim() || !body.trim()) return;
    setBusy(true); setError('');
    const { error: insertError } = await supabase.from('customer_records').insert({
      owner_id: user.id, record_type: 'customer_note', data: { title: title.trim(), body: body.trim() },
    });
    if (insertError) setError(insertError.message);
    else { setTitle(''); setBody(''); await loadRecords().catch(e => setError(e.message)); }
    setBusy(false);
  };
  return <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <div><p className="text-xs uppercase tracking-widest text-slate-500">Customer workspace</p><h1 className="text-lg font-semibold">My records</h1></div>
        <button onClick={onSignOut} className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm">Sign out</button>
      </div>
    </header>
    <div className="mx-auto grid max-w-5xl gap-6 px-5 py-8 md:grid-cols-[1fr_1.4fr]">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold">Customer profile</h2><p className="mt-2 break-all text-sm text-slate-500">{user.email}</p>
        <dl className="mt-5 space-y-3 text-sm">
          {(['full_name','phone','country','city','state','preferred_currency','preferred_language'] as const).map(key =>
            <div key={key}><dt className="text-xs capitalize text-slate-500">{key.replaceAll('_',' ')}</dt><dd className="mt-0.5">{String(profile?.[key] ?? '—')}</dd></div>)}
        </dl>
        <button onClick={() => onRefresh().catch(e => setError(e.message))} className="mt-5 text-sm underline">Refresh profile</button>
      </section>
      <section className="space-y-5">
        <form onSubmit={addRecord} className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Add a customer record</h2>
          <label className="mt-4 block text-sm">Title<input required value={title} onChange={e => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" /></label>
          <label className="mt-3 block text-sm">Details<textarea required value={body} onChange={e => setBody(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" /></label>
          <button disabled={busy} className="mt-4 rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-sm font-semibold text-white dark:text-slate-950 disabled:opacity-50">{busy ? 'Saving…' : 'Save record'}</button>
        </form>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Saved records <span className="font-normal text-slate-500">({records.length})</span></h2>
          {records.length === 0 ? <p className="mt-4 text-sm text-slate-500">No customer records yet.</p> : <ul className="mt-4 space-y-3">{records.map(record =>
            <li key={record.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <p className="font-medium">{String(record.data?.title ?? record.record_type)}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{String(record.data?.body ?? '')}</p>
              <p className="mt-2 text-xs text-slate-500">{new Date(record.created_at).toLocaleString()}</p>
            </li>)}</ul>}
        </div>
      </section>
    </div>
    {(message || error) && <p role="status" className="mx-auto max-w-5xl px-5 pb-6 text-sm text-amber-700 dark:text-amber-300">{error || message}</p>}
  </main>;
}
