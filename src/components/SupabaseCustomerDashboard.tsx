import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.ts';

type Account = { id:string; account_label:string; account_reference:string|null; currency:string; balance:number; status:string; created_at:string };
type Tx = { id:string; reference:string|null; transaction_type:string; currency:string; amount:number; description:string|null; status:string; created_at:string };
type Ticket = { id:string; subject:string; message:string; status:string; admin_reply:string|null; created_at:string };

export function SupabaseCustomerDashboard({ user, profile, onSignOut }: { user:any; profile:Record<string,any>|null; onSignOut:()=>void }) {
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [transactions,setTransactions]=useState<Tx[]>([]);
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [subject,setSubject]=useState('');
  const [message,setMessage]=useState('');
  const [sending,setSending]=useState(false);
  const [notice,setNotice]=useState('');

  const refresh=async()=>{
    if(!supabase)return;
    setLoading(true);setError('');
    const [a,t,s]=await Promise.all([
      supabase.from('customer_accounts').select('id,account_label,account_reference,currency,balance,status,created_at').order('created_at',{ascending:false}),
      supabase.from('customer_transactions').select('id,reference,transaction_type,currency,amount,description,status,created_at').order('created_at',{ascending:false}).limit(100),
      supabase.from('customer_support_messages').select('id,subject,message,status,admin_reply,created_at').order('created_at',{ascending:false}).limit(50)
    ]);
    const firstError=a.error||t.error||s.error;
    if(firstError)setError(firstError.message);
    setAccounts((a.data??[]) as Account[]);setTransactions((t.data??[]) as Tx[]);setTickets((s.data??[]) as Ticket[]);
    setLoading(false);
  };
  useEffect(()=>{void refresh();},[user.id]);
  const submit=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!subject.trim()||!message.trim())return;
    setSending(true);setNotice('');
    const {error}=await supabase.from('customer_support_messages').insert({user_id:user.id,subject:subject.trim(),message:message.trim()});
    if(error)setNotice(error.message);else{setSubject('');setMessage('');setNotice('Your support message was submitted.');await refresh();}
    setSending(false);
  };
  const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:'currency',currency:c}).format(Number(n)||0);
  return <main className="min-h-screen bg-slate-950 px-4 py-8 text-white"><div className="mx-auto max-w-6xl">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs uppercase tracking-widest text-slate-400">Customer workspace</p><h1 className="mt-1 text-2xl font-semibold">Welcome, {profile?.full_name||user.email}</h1><p className="text-sm text-slate-400">{user.email}</p></div><div className="flex gap-2"><button onClick={()=>void refresh()} className="rounded-lg border border-slate-700 px-4 py-2">Refresh</button><button onClick={onSignOut} className="rounded-lg bg-white px-4 py-2 font-medium text-slate-950">Sign out</button></div></header>
    {error&&<p role="alert" className="mt-5 rounded-lg border border-rose-800 bg-rose-950/30 p-3 text-sm text-rose-200">Could not load all dashboard data: {error}</p>}
    <section className="mt-7"><h2 className="mb-3 text-lg font-semibold">Your accounts</h2>{loading?<p className="text-slate-400">Loading account data…</p>:accounts.length===0?<p className="rounded-xl border border-slate-800 p-5 text-slate-400">No account records are linked to this login yet. No balance or account number has been generated.</p>:<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{accounts.map(a=><article key={a.id} className="rounded-xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">{a.account_label}</p><p className="mt-2 text-2xl font-semibold">{money(a.balance,a.currency)}</p><p className="mt-2 text-xs text-slate-500">{a.account_reference||'Reference not assigned'} · {a.status}</p></article>)}</div>}</section>
    <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Transaction history</h2><div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Date</th><th className="p-3">Reference</th><th className="p-3">Type</th><th className="p-3">Amount</th><th className="p-3">Status</th></tr></thead><tbody>{transactions.map(t=><tr key={t.id} className="border-t border-slate-800"><td className="p-3">{new Date(t.created_at).toLocaleString()}</td><td className="p-3 font-mono">{t.reference}</td><td className="p-3">{t.transaction_type}</td><td className="p-3">{money(t.amount,t.currency)}</td><td className="p-3">{t.status}</td></tr>)}{!loading&&transactions.length===0&&<tr><td colSpan={5} className="p-5 text-slate-400">No transaction records available.</td></tr>}</tbody></table></div></section>
    <section className="mt-8 grid gap-5 lg:grid-cols-2"><div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="font-semibold">Contact support</h2><form onSubmit={submit} className="mt-4 space-y-3"><input required maxLength={120} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Subject" className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3"/><textarea required maxLength={5000} rows={4} value={message} onChange={e=>setMessage(e.target.value)} placeholder="How can we help?" className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3"/><button disabled={sending} className="rounded-lg bg-white px-4 py-2 font-semibold text-slate-950 disabled:opacity-50">{sending?'Sending…':'Submit message'}</button>{notice&&<p role="status" className="text-sm text-slate-300">{notice}</p>}</form></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><h2 className="font-semibold">Support history</h2><div className="mt-3 space-y-3">{tickets.map(t=><article key={t.id} className="border-b border-slate-800 pb-3"><p className="font-medium">{t.subject}</p><p className="mt-1 text-sm text-slate-400">{t.status} · {new Date(t.created_at).toLocaleString()}</p><p className="mt-2 text-sm">{t.message}</p>{t.admin_reply&&<p className="mt-2 rounded-lg bg-slate-950 p-3 text-sm text-slate-300">Reply: {t.admin_reply}</p>}</article>)}{!loading&&tickets.length===0&&<p className="text-sm text-slate-400">No support messages yet.</p>}</div></div></section>
    <p className="mt-8 text-xs text-slate-500">Account and transaction records are displayed from Supabase. This workspace does not initiate transfers, payments, credit, or investment activity.</p>
  </div></main>;
}
