import { useEffect, useState } from 'react';
import type { AdminDashboardPayload, ExchangeRateData, LanguageCode, UserDashboardPayload, UserStatus } from './types/banking.ts';
import { DEFAULT_RATES, resolveViewModeFromLocation, type AppViewMode } from './utils/bankingEngine.ts';
import { getTranslator } from './utils/i18n.ts';
import { HomePage } from './components/HomePage.tsx';
import { CreateAccountView } from './components/CreateAccountView.tsx';
import { ClientLoginView } from './components/ClientLoginView.tsx';
import { UserDashboard } from './components/UserDashboard.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';
import { AdminLogin } from './components/AdminLogin.tsx';
import { supabase } from './lib/supabase.ts';
import { loadUserDashboard, toLegacyDashboard } from './lib/dashboard.ts';

export default function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>(() => resolveViewModeFromLocation(window.location.pathname, window.location.search));
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [darkMode, setDarkMode] = useState(true);
  const [ratesData, setRatesData] = useState<ExchangeRateData>({base:'USD',rates:DEFAULT_RATES,source:'Reference rates for simulation only',updatedAt:new Date().toISOString()});
  const [sessionUser, setSessionUser] = useState<any>(null);
  const [dashboard, setDashboard] = useState<UserDashboardPayload|null>(null);
  const [adminMode, setAdminMode] = useState(false);
  const [adminRows, setAdminRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const t = getTranslator(language);

  const navigateToView = (next: AppViewMode) => {
    setViewMode(next);
    const url = next==='admin'?'/admin':next==='register'?'/?view=register':next==='user'?'/?view=user':'/';
    if (window.location.pathname+window.location.search!==url) window.history.pushState({},'',url);
  };

  const refreshUser = async (user:any) => {
    let result = await loadUserDashboard(user.id);
    if (!result.accounts.length) {
      await supabase.from('accounts').insert({ user_id: user.id, account_type: result.profile?.account_type || 'Private Checking', currency: result.profile?.preferred_currency || 'USD', balance: 0, is_simulated: true });
      result = await loadUserDashboard(user.id);
    }
    setDashboard(toLegacyDashboard(result));
    const pref = result.profile?.preferred_language;
    if (pref) setLanguage(pref as LanguageCode);
  };

  useEffect(() => {
    let active=true;
    supabase.auth.getSession().then(async ({data}) => {
      if (!active) return;
      const user=data.session?.user ?? null;
      setSessionUser(user);
      if (user) await refreshUser(user);
      setLoading(false);
    }).catch(()=>setLoading(false));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      setSessionUser(session?.user ?? null);
      if (!session?.user) { setDashboard(null); setAdminMode(false); }
      else { window.setTimeout(()=>refreshUser(session.user),0); }
    });
    const pop=()=>setViewMode(resolveViewModeFromLocation(window.location.pathname,window.location.search));
    window.addEventListener('popstate',pop);
    return ()=>{active=false;subscription.unsubscribe();window.removeEventListener('popstate',pop);};
  },[]);

  useEffect(()=>{document.documentElement.classList.toggle('dark',darkMode);},[darkMode]);

  const handleChangeLanguage=async (next:LanguageCode)=>{
    setLanguage(next);
    if(sessionUser) await supabase.from('user_profiles').update({preferred_language:next}).eq('id',sessionUser.id);
  };

  const signOut=async()=>{await supabase.auth.signOut();setSessionUser(null);setDashboard(null);setAdminMode(false);navigateToView('home');};

  const createAccount=async(payload:any)=>{
    const {data,error}=await supabase.auth.signUp({
      email:payload.email.trim().toLowerCase(),
      password:payload.password,
      options:{data:{full_name:payload.fullName,phone:payload.phone,country:payload.country,county:payload.county,home_address:payload.homeAddress,city:payload.city,state:payload.state,postal_code:payload.postalCode,account_type:payload.accountType,preferred_currency:payload.preferredCurrency,preferred_language:payload.preferredLanguage}}
    });
    if(error) return {ok:false,error:error.message};
    setLanguage(payload.preferredLanguage);
    if(!data.session || !data.user) return {ok:true,error:'Check your email to confirm your account, then sign in.'};
    const {error:accountError}=await supabase.from('accounts').insert({user_id:data.user.id,account_type:payload.accountType,currency:payload.preferredCurrency,balance:0,is_simulated:true});
    if(accountError) return {ok:false,error:'Your login was created, but the demo account could not be initialized: '+accountError.message};
    await refreshUser(data.user);
    navigateToView('user');
    return {ok:true};
  };

  const login=async({email,password}:{email:string;password:string})=>{
    const {data,error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
    if(error) return {ok:false,error:error.message};
    if(data.user) { await refreshUser(data.user); navigateToView('user'); }
    return {ok:true};
  };

  const loginAdmin=async({email,password}:{email:string;password:string})=>{
    const {data,error}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
    if(error || !data.user) return {ok:false,error:error?.message||'Administrator sign-in failed.'};
    const {data:role,error:roleError}=await supabase.from('user_roles').select('role').eq('user_id',data.user.id).eq('role','admin').maybeSingle();
    if(roleError || !role) { await supabase.auth.signOut(); return {ok:false,error:'This account has not been granted administrator access.'}; }
    const [{data:profiles},{data:txs}] = await Promise.all([
      supabase.from('user_profiles').select('id,email,full_name,status,created_at').order('created_at',{ascending:false}),
      supabase.from('transactions').select('id,user_id,reference,transaction_type,currency,amount,status,description,created_at').order('created_at',{ascending:false}).limit(100)
    ]);
    setAdminRows([{kind:'users',rows:profiles||[]},{kind:'transactions',rows:txs||[]}]);
    setAdminMode(true); navigateToView('admin'); return {ok:true};
  };

  const disabledDemoAction=async()=>({ok:false,error:'This action is disabled. The platform currently supports demo records only; no real money movement or payment processing is available.'});

  if(loading) return <div className="min-h-screen grid place-items-center bg-slate-950 text-white">Loading secure session…</div>;

  if(viewMode==='home') return <><div className="bg-amber-100 px-4 py-2 text-center text-xs font-semibold text-amber-950">DEMO SIMULATION ONLY · No real bank, deposits, custody, cards, payments or money transfers.</div><HomePage t={t} language={language} onChangeLanguage={handleChangeLanguage} darkMode={darkMode} onToggleDarkMode={()=>setDarkMode(v=>!v)} ratesData={ratesData} onOpenClientPortal={()=>navigateToView('user')} onOpenCreateAccount={()=>navigateToView('register')}/></>;

  if(viewMode==='register') return <><div className="bg-amber-100 px-4 py-2 text-center text-xs font-semibold text-amber-950">DEMO SIMULATION ONLY · Do not submit real financial or payment information.</div><CreateAccountView t={t} language={language} onChangeLanguage={handleChangeLanguage} darkMode={darkMode} onToggleDarkMode={()=>setDarkMode(v=>!v)} onBackHome={()=>navigateToView('home')} onOpenClientLogin={()=>navigateToView('user')} onSubmitCreateAccount={createAccount}/></>;

  if(viewMode==='admin' && !adminMode) return <AdminLogin onSubmit={loginAdmin} onBack={()=>navigateToView('home')}/>;

  if(viewMode==='admin' && adminMode) return <AdminPortal email={sessionUser?.email||''} rows={adminRows} onLogout={signOut}/>;

  if(!sessionUser || !dashboard) return <ClientLoginView t={t} language={language} onChangeLanguage={handleChangeLanguage} darkMode={darkMode} onToggleDarkMode={()=>setDarkMode(v=>!v)} onBackHome={()=>navigateToView('home')} onOpenCreateAccount={()=>navigateToView('register')} onLoginSubmit={login}/>;

  return <UserDashboard t={t} data={dashboard} ratesData={ratesData} language={language} onChangeLanguage={handleChangeLanguage} darkMode={darkMode} onToggleDarkMode={()=>setDarkMode(v=>!v)} onLogout={signOut}
    onSwitchCurrency={async(currency)=>{const {error}=await supabase.from('user_profiles').update({preferred_currency:currency}).eq('id',sessionUser.id);if(!error) await refreshUser(sessionUser);return {ok:!error,error:error?.message};}}
    onVerifyClearanceCode={disabledDemoAction} onWireTransfer={disabledDemoAction} onInternalTransfer={disabledDemoAction} onRequestDepositOrWithdraw={disabledDemoAction} onPayBill={disabledDemoAction}
    onApplyLoan={async(payload)=>{const {error}=await supabase.from('loans').insert({user_id:sessionUser.id,amount:payload.amount,currency:payload.currency,term_months:payload.termMonths,purpose:payload.purpose,is_simulated:true});if(!error)await refreshUser(sessionUser);return {ok:!error,error:error?.message};}}
    onInvest={async(payload)=>{const {error}=await supabase.from('investments').insert({user_id:sessionUser.id,plan_name:payload.planName,asset_class:payload.assetClass,currency:payload.currency,amount_invested:payload.amount,apy_percent:payload.apyPercent,is_simulated:true});if(!error)await refreshUser(sessionUser);return {ok:!error,error:error?.message};}}
    onRedeemInvestment={disabledDemoAction} onToggleCardFreeze={async()=>{}} onSubmitCompliancePayment={disabledDemoAction}
    onSendSupport={async(subject,message)=>{const {error}=await supabase.from('support_messages').insert({user_id:sessionUser.id,subject,message,sender_role:'user'});if(!error)await refreshUser(sessionUser);return {ok:!error,error:error?.message};}}
    onUpdateProfile={async(payload)=>{const {error}=await supabase.from('user_profiles').update({full_name:payload.fullName,phone:payload.phone,country:payload.country,county:payload.county,home_address:payload.homeAddress,city:payload.city,state:payload.state,postal_code:payload.postalCode,occupation:payload.occupation,account_type:payload.accountType,preferred_currency:payload.preferredCurrency,preferred_language:payload.preferredLanguage,profile_image:payload.profileImage}).eq('id',sessionUser.id);if(!error)await refreshUser(sessionUser);return {ok:!error,error:error?.message};}}
  />;
}
