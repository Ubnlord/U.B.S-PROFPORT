import React from 'react';

export function AdminPortal({email,rows,onLogout}:{email:string;rows:any[];onLogout:()=>void}) {
 const users=rows.find(x=>x.kind==='users')?.rows||[];
 const txs=rows.find(x=>x.kind==='transactions')?.rows||[];
 return <main className="min-h-screen bg-slate-950 text-slate-100 p-5 sm:p-10">
  <div className="mx-auto max-w-6xl">
   <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
    <div><p className="text-xs uppercase tracking-widest text-amber-400">Restricted administrator area · Demo platform</p><h1 className="mt-2 text-2xl font-bold">Platform oversight</h1><p className="text-sm text-slate-400">{email}</p></div>
    <button onClick={onLogout} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">Sign out</button>
   </div>
   <div className="my-6 rounded-xl border border-amber-700/50 bg-amber-950/30 p-4 text-sm text-amber-100">Read-only oversight. This application is a financial simulation and does not provide real banking, custody, payments, or money transfers.</div>
   <section className="grid gap-4 sm:grid-cols-2"><div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">Registered profiles</p><p className="mt-2 text-3xl font-semibold">{users.length}</p></div><div className="rounded-xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">Demo transaction records</p><p className="mt-2 text-3xl font-semibold">{txs.length}</p></div></section>
   <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Users</h2><div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full text-left text-sm"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3">Created</th></tr></thead><tbody>{users.map((u:any)=><tr key={u.id} className="border-t border-slate-800"><td className="p-3">{u.full_name}</td><td className="p-3">{u.email}</td><td className="p-3">{u.status}</td><td className="p-3">{new Date(u.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div></section>
   <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Recent demo transactions</h2><div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full text-left text-sm"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Reference</th><th className="p-3">Type</th><th className="p-3">Amount</th><th className="p-3">Status</th></tr></thead><tbody>{txs.map((x:any)=><tr key={x.id} className="border-t border-slate-800"><td className="p-3">{x.reference}</td><td className="p-3">{x.transaction_type}</td><td className="p-3">{x.currency} {x.amount}</td><td className="p-3">{x.status}</td></tr>)}</tbody></table></div></section>
  </div>
 </main>;
}
