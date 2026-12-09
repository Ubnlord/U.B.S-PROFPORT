import React, { useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  Globe,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import type {
  AccountType,
  CreateAccountPayload,
  CurrencyCode,
  LanguageCode,
} from '../types/banking.ts';
import { ACCOUNT_TYPES, CURRENCY_META } from '../utils/bankingEngine.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';

interface CreateAccountViewProps {
  t: TranslationKeys;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onBackHome: () => void;
  onOpenClientLogin: () => void;
  onSubmitCreateAccount: (
    payload: CreateAccountPayload
  ) => Promise<{ ok: boolean; error?: string }>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'JPY', 'KRW'];

export const CreateAccountView: React.FC<CreateAccountViewProps> = ({
  t,
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onBackHome,
  onOpenClientLogin,
  onSubmitCreateAccount,
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [county, setCounty] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateProvince, setStateProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [occupation, setOccupation] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('Private Checking');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>('USD');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(language);
  const [kycAccepted, setKycAccepted] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (!kycAccepted) {
      setErrorMsg('Please confirm the private client identity & compliance declaration.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await onSubmitCreateAccount({
      fullName,
      phone,
      email,
      password,
      county,
      homeAddress,
      state: stateProvince,
      city,
      accountType,
      preferredCurrency,
      preferredLanguage,
      country: country || undefined,
      postalCode: postalCode || undefined,
      dateOfBirth: dateOfBirth || undefined,
      occupation: occupation || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not create account. Please review your details.');
    } else if (res.error) {
      setSuccessMsg(res.error);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{t.backToWebsite}</span>
            </button>
          </div>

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
                onChange={(e) => {
                  const next = e.target.value as LanguageCode;
                  setPreferredLanguage(next);
                  onChangeLanguage(next);
                }}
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

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Onboarding Form */}
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="text-xs font-medium text-amber-600 dark:text-amber-400">
                UBS-PROFORT Client Onboarding
              </div>
              <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.createAccountTitle}
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {t.createAccountSubtitle}
              </p>
            </div>

            {errorMsg && (
              <div className="mt-5 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200">
                {errorMsg}
              </div>
            )}

            {successMsg && <div role="status" className="mt-5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{successMsg}</div>}

            {successMsg && <div role="status" className="mt-5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">{successMsg}</div>}

            <form className="mt-6 space-y-6" onSubmit={handleSubmit}>
              {/* Personal & Contact Identity */}
              <div className="space-y-4">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Client Identity & Contact
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="reg-full-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.fullNameLabel} *
                    </label>
                    <input
                      id="reg-full-name"
                      type="text"
                      required
                      placeholder="e.g. Alexander Sterling"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-phone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.phoneLabel} *
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      placeholder="+41 44 555 0180"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.emailLabel} *
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      placeholder="client@domain.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-dob"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.dateOfBirthLabel}
                    </label>
                    <input
                      id="reg-dob"
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.passwordLabel} *
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Minimum 8 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.confirmPasswordLabel} *
                    </label>
                    <input
                      id="reg-confirm-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Residential Address */}
              <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Residential Address & Jurisdiction
                </h2>
                <div>
                  <label
                    htmlFor="reg-home-address"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {t.homeAddressLabel} *
                  </label>
                  <input
                    id="reg-home-address"
                    type="text"
                    required
                    placeholder="Street address, apartment or suite"
                    value={homeAddress}
                    onChange={(e) => setHomeAddress(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="reg-city"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.cityLabel} *
                    </label>
                    <input
                      id="reg-city"
                      type="text"
                      required
                      placeholder="e.g. Zurich"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-county"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.countyLabel} *
                    </label>
                    <input
                      id="reg-county"
                      type="text"
                      required
                      placeholder="e.g. Zurich District"
                      value={county}
                      onChange={(e) => setCounty(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-state"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.stateLabel} *
                    </label>
                    <input
                      id="reg-state"
                      type="text"
                      required
                      placeholder="e.g. ZH / California"
                      value={stateProvince}
                      onChange={(e) => setStateProvince(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="reg-postal-code"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.postalCodeLabel}
                    </label>
                    <input
                      id="reg-postal-code"
                      type="text"
                      placeholder="8001"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-country"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.countryLabel}
                    </label>
                    <input
                      id="reg-country"
                      type="text"
                      placeholder="e.g. Switzerland"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-occupation"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.occupationLabel}
                    </label>
                    <input
                      id="reg-occupation"
                      type="text"
                      placeholder="e.g. Managing Partner"
                      value={occupation}
                      onChange={(e) => setOccupation(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Account Configuration */}
              <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Account & Currency Preferences
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="reg-account-type"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.accountTypeLabel} *
                    </label>
                    <select
                      id="reg-account-type"
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value as AccountType)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                    >
                      {ACCOUNT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-currency"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.currency} *
                    </label>
                    <select
                      id="reg-currency"
                      value={preferredCurrency}
                      onChange={(e) => setPreferredCurrency(e.target.value as CurrencyCode)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {CURRENCY_META[c].symbol} {c} — {CURRENCY_META[c].name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-language"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.preferredLanguageLabel} *
                    </label>
                    <select
                      id="reg-language"
                      value={preferredLanguage}
                      onChange={(e) => {
                        const next = e.target.value as LanguageCode;
                        setPreferredLanguage(next);
                        onChangeLanguage(next);
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.nativeLabel} ({l.label})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  id="reg-kyc-consent"
                  type="checkbox"
                  checked={kycAccepted}
                  onChange={(e) => setKycAccepted(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm that the residential, contact, and account profile information provided
                  above is accurate for international private banking compliance.
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center rounded-lg bg-slate-900 dark:bg-amber-400 px-6 py-3 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px] disabled:opacity-50"
                >
                  {submitting ? 'Provisioning Account...' : t.submitCreateAccount}
                </button>

                <button
                  type="button"
                  onClick={onOpenClientLogin}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[44px]"
                >
                  Already registered? {t.previewUser}
                </button>
              </div>
            </form>
          </div>

          {/* Right Summary Column */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-slate-900 dark:text-amber-400">
                <UserCheck className="h-5 w-5" />
                <h2 className="font-display text-lg font-bold">Instant Provisioning</h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Every newly created UBS-PROFORT client profile automatically receives:
              </p>
              <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>Valid 10-digit International Account Number & Swiss IBAN</span>
                </li>
                <li className="flex items-start gap-2">
                  <CreditCard className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    Virtual Debit, Credit & ATM Cards with front-facing CVV, Expiry Date, and
                    instant freeze controls
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Globe className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    Dedicated primary currency ledger (USD, EUR, JPY, or KRW) opening at 0.00 balance
                    until you submit a deposit verified by an administrator
                  </span>
                </li>
              </ul>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900">
              <img
                src="/assets/aistudio/IMG-20261201-WA0009_b815f30a.jpg"
                alt="UBS-PROFORT Official Debit Card"
                referrerPolicy="no-referrer"
                className="w-full h-44 object-cover"
              />
              <div className="p-4 text-xs text-slate-300">
                <div className="font-semibold text-white">Issued on Account Activation</div>
                <div className="mt-1">
                  Your Debit, Credit, and ATM cards are embossed with your registered Full Name and
                  ready immediately inside Cards & ATM.
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};
