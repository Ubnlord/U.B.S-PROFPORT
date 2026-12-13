import React, { useState } from 'react';
import { ArrowLeft, Globe, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { LanguageCode } from '../types/banking.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';

interface ClientLoginViewProps {
  t: TranslationKeys;
  language: LanguageCode;
  message?: string;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onBackHome: () => void;
  onOpenCreateAccount: () => void;
  onLoginSubmit: (payload: {
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const ClientLoginView: React.FC<ClientLoginViewProps> = ({
  t,
  language,
  message,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onBackHome,
  onOpenCreateAccount,
  onLoginSubmit,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onLoginSubmit({ email, password });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Invalid email address or password.');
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
            <span>Registered Client Access Only</span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.clientSignInTitle}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            Sign in with your registered email address and password to access your multi-currency account, virtual cards, transfers, and statements.
          </p>

          {message && (
            <div role="status" className="mt-5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
              {message}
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

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label
                htmlFor="client-login-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.emailLabel}
              </label>
              <div className="relative mt-1.5">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="client-login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="client@domain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="client-login-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.passwordLabel}
              </label>
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="client-login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter your account password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-3 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px] disabled:opacity-50"
            >
              {submitting ? t.signingInLabel : t.previewUser}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-5 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Need a customer profile?
            </span>
            <button
              type="button"
              onClick={onOpenCreateAccount}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {t.createAccountBtn}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
