import React, { useEffect, useState } from 'react';
import { ArrowLeft, Globe, KeyRound, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { AdminDashboardPayload, LanguageCode } from '../types/banking.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';

interface AdminLoginViewProps {
  t: TranslationKeys;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onBackHome: () => void;
  onAuthenticated: (payload: { token: string; overview: AdminDashboardPayload }) => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  t,
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onBackHome,
  onAuthenticated,
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [managedByEnv, setManagedByEnv] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status')
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || 'Could not check administrator console status.');
        }
        if (active) {
          setConfigured(Boolean(json?.configured));
          setManagedByEnv(Boolean(json?.managedByEnv));
          setStatusLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to reach administrator authentication service.'
          );
          setStatusLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!configured) {
      if (passcode.length < 8) {
        setErrorMsg('Administrator passcode must be at least 8 characters long.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrorMsg('Administrator passcodes do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/admin/login' : '/api/admin/claim';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.token || !json?.overview) {
        setErrorMsg(json?.error || 'Administrator authentication failed.');
        setSubmitting(false);
        return;
      }
      onAuthenticated({ token: json.token, overview: json.overview });
    } catch {
      setErrorMsg('Network error while contacting administrator console.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.backToWebsite}</span>
          </button>

          <div className="flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
            <img
              src="/assets/aistudio/ubs-bank-logo-glossy-rounded-square-icon-free-png_4d8fb573.png"
              alt="UBS-PROFORT Logo"
              className="h-8 w-8 rounded-lg object-contain shrink-0"
            />
            <span>{t.brand}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <Globe className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <select
                aria-label={t.language}
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeLabel}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? t.lightMode : t.darkMode}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{darkMode ? t.lightMode : t.darkMode}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-600 dark:text-amber-400">
            <ShieldCheck className="h-4 w-4" />
            <span>{t.adminConsole}</span>
          </div>

          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {configured ? 'Administrator Sign In' : 'Claim Administrator Passcode'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {configured
              ? 'Enter your administrator passcode to open the treasury, compliance, and client management console.'
              : 'Set the initial administrator passcode (minimum 8 characters) to lock and access this console.'}
          </p>

          {managedByEnv && configured && (
            <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              Administrator authentication is managed via server environment configuration.
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {statusLoading ? (
            <div className="mt-8 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Verifying administrator console status...
            </div>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
              <div>
                <label
                  htmlFor="admin-passcode-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Administrator Passcode
                </label>
                <div className="relative mt-1.5">
                  <KeyRound
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-passcode-input"
                    type="password"
                    required
                    minLength={configured ? 1 : 8}
                    autoComplete={configured ? 'current-password' : 'new-password'}
                    placeholder={configured ? 'Enter administrator passcode' : 'Minimum 8 characters'}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {!configured && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm Administrator Passcode
                  </label>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-passcode-confirm"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter administrator passcode"
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-3 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px] disabled:opacity-50"
              >
                {submitting
                  ? t.signingInLabel
                  : configured
                    ? 'Sign In to Admin Console'
                    : 'Set Passcode & Enter Console'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
