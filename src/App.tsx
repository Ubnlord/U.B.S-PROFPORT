import { useEffect, useState } from 'react';
import type { ExchangeRateData, LanguageCode, CreateAccountPayload } from './types/banking.ts';
import { DEFAULT_RATES, resolveViewModeFromLocation } from './utils/bankingEngine.ts';
import { getTranslator } from './utils/i18n.ts';
import { HomePage } from './components/HomePage.tsx';
import { CreateAccountView } from './components/CreateAccountView.tsx';
import { ClientLoginView } from './components/ClientLoginView.tsx';
import { SupabaseCustomerDashboard } from './components/SupabaseCustomerDashboard.tsx';
import { AdminAccessView } from './components/AdminAccessView.tsx';
import { supabase } from './lib/supabase.ts';

type ViewMode = 'home' | 'register' | 'user' | 'admin';
export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    resolveViewModeFromLocation(window.location.pathname, window.location.search)
  );
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [darkMode, setDarkMode] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [authMessage, setAuthMessage] = useState('');
  const [configError, setConfigError] = useState('');
  const [ratesData, setRatesData] = useState<ExchangeRateData>({
    base: 'USD', rates: DEFAULT_RATES, source: 'Reference Market Desk', updatedAt: new Date().toISOString(),
  });
  const t = getTranslator(language);
  const navigateToView = (next: ViewMode) => {
    setViewMode(next);
    const url = next === 'register' ? '/?view=register' : next === 'user' ? '/?view=user' : next === 'admin' ? '/?view=admin' : '/';
    window.history.pushState({}, '', url);
  };
  const loadProfile = async (authUser: any) => {
    if (!supabase || !authUser) return;
    const { data, error } = await supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle();
    if (error) throw error;
    setProfile(data ?? null);
    if (data?.preferred_language) setLanguage(data.preferred_language as LanguageCode);
  };
  useEffect(() => {
    if (!supabase) {
      setConfigError('Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the deployment environment.');
      return;
    }
    let active = true;
    supabase.auth.getSession().then(async ({ data, error }) => {
      if (error) setAuthMessage(error.message);
      if (!active) return;
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        try { await loadProfile(data.session.user); }
        catch (e) { setAuthMessage(e instanceof Error ? e.message : 'Could not load customer profile.'); }
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) setProfile(null);
      else queueMicrotask(() => loadProfile(session.user).catch(e => setAuthMessage(e instanceof Error ? e.message : 'Could not load customer profile.')));
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    const onPopState = () => {
      setViewMode(resolveViewModeFromLocation(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('dark', darkMode); }, [darkMode]);
  useEffect(() => {
    let active = true;
    fetch('/api/rates').then(r => r.json()).then((data: ExchangeRateData) => {
      if (active && data?.rates) setRatesData(data);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const saveProfile = async (authUser: any, payload: Partial<CreateAccountPayload>) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.from('profiles').upsert({
      id: authUser.id,
      full_name: payload.fullName?.trim() || authUser.user_metadata?.full_name || '',
      phone: payload.phone?.trim() || null,
      county: payload.county?.trim() || null,
      country: payload.country?.trim() || null,
      home_address: payload.homeAddress?.trim() || null,
      city: payload.city?.trim() || null,
      state: payload.state?.trim() || null,
      postal_code: payload.postalCode?.trim() || null,
      date_of_birth: payload.dateOfBirth || null,
      occupation: payload.occupation?.trim() || null,
      account_type: payload.accountType || null,
      preferred_currency: payload.preferredCurrency || 'USD',
      preferred_language: payload.preferredLanguage || 'en',
    }, { onConflict: 'id' });
    if (error) throw error;
    await loadProfile(authUser);
  };
  if (viewMode === 'home') return <HomePage t={t} language={language} onChangeLanguage={setLanguage}
    darkMode={darkMode} onToggleDarkMode={() => setDarkMode(v => !v)} ratesData={ratesData}
    onOpenClientPortal={() => { setAuthMessage(''); navigateToView('user'); }}
    onOpenCreateAccount={() => navigateToView('register')}
    onOpenAdminConsole={() => navigateToView('admin')} />;
  if (viewMode === 'register') return <CreateAccountView t={t} language={language}
    onChangeLanguage={setLanguage} darkMode={darkMode} onToggleDarkMode={() => setDarkMode(v => !v)}
    onBackHome={() => navigateToView('home')} onOpenClientLogin={() => navigateToView('user')}
    onSubmitCreateAccount={async (payload) => {
      if (!supabase) return { ok: false, error: configError || 'Supabase is not configured.' };
      try {
        const { data, error } = await supabase.auth.signUp({
          email: payload.email.trim().toLowerCase(), password: payload.password,
          options: { data: {
            full_name: payload.fullName.trim(), phone: payload.phone.trim(),
            county: payload.county.trim(), country: payload.country || null,
            home_address: payload.homeAddress.trim(), city: payload.city.trim(),
            state: payload.state.trim(), postal_code: payload.postalCode || null,
            date_of_birth: payload.dateOfBirth || null, occupation: payload.occupation || null,
            account_type: payload.accountType, preferred_currency: payload.preferredCurrency,
            preferred_language: payload.preferredLanguage,
          } },
        });
        if (error) return { ok: false, error: error.message };
        if (data.session && data.user) {
          await saveProfile(data.user, payload);
          setUser(data.user);
          navigateToView('user');
        } else {
          setAuthMessage('Registration received. Check your email to confirm your address, then sign in.');
          navigateToView('user');
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'Registration could not be completed.' };
      }
    }} />;
  if (viewMode === 'admin') return <AdminAccessView onBackHome={() => navigateToView('home')} />;
  if (!supabase) return <main className="min-h-screen bg-slate-950 p-8 text-white"><h1 className="text-xl font-semibold">Customer sign in</h1><p className="mt-3 text-amber-300">{configError}</p><button className="mt-6 underline" onClick={() => navigateToView('home')}>Back to website</button></main>;
  if (!user) return <ClientLoginView t={t} language={language} message={authMessage} onChangeLanguage={setLanguage}
    darkMode={darkMode} onToggleDarkMode={() => setDarkMode(v => !v)}
    onBackHome={() => navigateToView('home')} onOpenCreateAccount={() => navigateToView('register')}
    onLoginSubmit={async ({ email, password }) => {
      const client = supabase;
      if (!client) return { ok: false, error: configError || 'Supabase is not configured.' };
      let { data, error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) {
        if (error.message.toLowerCase().includes('email not confirmed')) {
          return { ok: false, error: error.message };
        }
        const migrationResponse = await fetch('/api/auth/migrate-legacy', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        });
        const migration = await migrationResponse.json().catch(() => ({}));
        if (!migrationResponse.ok && migrationResponse.status !== 202) {
          const fallbackMsg =
            migrationResponse.status === 503
              ? (error.message || 'Invalid email address or password.')
              : (migration.error || error.message || 'Sign-in failed. Please verify your email and password.');
          return { ok: false, error: fallbackMsg };
        }
        ({ data, error } = await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
        if (error) return { ok: false, error: 'Account migration was accepted, but sign-in could not be completed. Use password recovery or try again.' };
      }
      if (!data.user) return { ok: false, error: 'Supabase did not return an authenticated customer.' };
      setUser(data.user);
      try {
        const metadata = data.user.user_metadata ?? {};
        await saveProfile(data.user, {
          fullName: metadata.full_name, phone: metadata.phone, county: metadata.county,
          country: metadata.country, homeAddress: metadata.home_address, city: metadata.city,
          state: metadata.state, postalCode: metadata.postal_code, dateOfBirth: metadata.date_of_birth,
          occupation: metadata.occupation, accountType: metadata.account_type,
          preferredCurrency: metadata.preferred_currency, preferredLanguage: metadata.preferred_language,
        });
      }
      catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Could not load customer profile.' }; }
      setAuthMessage('');
      return { ok: true };
    }} />;
  return <SupabaseCustomerDashboard user={user} profile={profile}
    onSignOut={async () => { await supabase?.auth.signOut(); setUser(null); setProfile(null); navigateToView('home'); }} />;
}
