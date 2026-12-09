import React, { useEffect, useState } from 'react';
import { ArrowLeft, Globe, KeyRound, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { LanguageCode } from '../types/banking.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';

interface AdminLoginViewProps {
  t: TranslationKeys;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onBackHome: () => void;
  onClaimAdmin: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  onAdminLogin: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  t,
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onBackHome,
  onClaimAdmin,
  onAdminLogin,
}) => {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [requiresClaim, setRequiresClaim] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((data: { requiresClaim?: boolean }) => {
        if (active) {
          setRequiresClaim(Boolean(data?.requiresClaim));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (requiresClaim) {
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
    const res = requiresClaim
      ? await onClaimAdmin(passcode)
      : await onAdminLogin(passcode);
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Administrator authentication failed.');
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
            <span>{t.brand} Admin</span>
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
            <KeyRound className="h-4 w-4" />
            <span>UBS-PROFORT Governance Desk</span>
          </div>

          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {requiresClaim ? 'Claim Administrator Access' : 'Administrator Sign In'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {checkingStatus
              ? 'Verifying administrator configuration...'
              : requiresClaim
                ? 'Set the private administrator passcode (min 8 characters) to initialize and secure the Admin Console.'
                : 'Enter your private administrator passcode to unlock client oversight, clearance billing, and messaging.'}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {!checkingStatus && (
            <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Administrator Passcode
                </label>
                <div className="relative mt-1.5">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    minLength={requiresClaim ? 8 : 1}
                    autoComplete={requiresClaim ? 'new-password' : 'current-password'}
                    placeholder={requiresClaim ? 'Create strong passcode (min 8 chars)' : 'Enter admin passcode'}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {requiresClaim && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm Administrator Passcode
                  </label>
                  <div className="relative mt-1.5">
                    <ShieldCheck
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-passcode-confirm"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter admin passcode"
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
                  ? 'Verifying...'
                  : requiresClaim
                    ? 'Claim & Open Admin Console'
                    : t.previewAdmin}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
