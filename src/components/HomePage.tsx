import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Globe,
  Moon,
  Sun,
} from 'lucide-react';
import type {
  CurrencyCode,
  ExchangeRateData,
  LanguageCode,
} from '../types/banking.ts';
import {
  CURRENCY_META,
  convertCurrency,
  formatMoney,
} from '../utils/bankingEngine.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';
import { HomeFooterSection } from './HomeFooterSection.tsx';

interface HomePageProps {
  t: TranslationKeys;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  ratesData: ExchangeRateData;
  onOpenClientPortal: () => void;
  onOpenCreateAccount: () => void;
  onOpenAdminConsole: () => void;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'JPY', 'KRW'];

export const HomePage: React.FC<HomePageProps> = ({
  t,
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  ratesData,
  onOpenClientPortal,
  onOpenCreateAccount,
  onOpenAdminConsole,
}) => {
  const [amountInput, setAmountInput] = useState<string>('10000');
  const [fromCurrency, setFromCurrency] = useState<CurrencyCode>('USD');
  const [toCurrency, setToCurrency] = useState<CurrencyCode>('EUR');

  const numericAmount = parseFloat(amountInput) || 0;
  const convertedAmount = convertCurrency(
    numericAmount,
    fromCurrency,
    toCurrency,
    ratesData.rates
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 sm:gap-8 px-4 sm:px-6 py-3.5 sm:py-4">
          <a
            href="#overview"
            className="inline-flex items-center gap-2 sm:gap-2.5 font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/ubs-bank-logo-glossy-rounded-square-icon-free-png_4d8fb573.png"
              alt="UBS-PROFORT Logo"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-contain shrink-0"
            />
            <span>{t.brand}</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#overview"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navOverview}
            </a>
            <a
              href="#currencies"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navCurrencies}
            </a>
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navCapabilities}
            </a>
            <a
              href="#leadership"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.navLeadership}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAdminConsole}
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
            >
              Admin
            </button>
            <button
              type="button"
              onClick={onOpenCreateAccount}
              className="hidden sm:inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {t.createAccountBtn}
            </button>
            <button
              type="button"
              onClick={onOpenClientPortal}
              className="rounded-lg bg-slate-900 dark:bg-amber-400 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {t.clientPortal}
            </button>
          </div>
        </div>
      </header>

      {/* Utility Strip below header: 9-Language Translator & Dark Mode */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-2.5 text-xs">
          <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300">
            <span>{t.headerRegionStrip}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              $1 USD = €{ratesData.rates.EUR.toFixed(4)} / ¥{ratesData.rates.JPY.toFixed(2)} / ₩
              {ratesData.rates.KRW.toFixed(0)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
              <Globe className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span className="sr-only">{t.language}</span>
              <select
                aria-label={t.language}
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeLabel} ({l.label})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? t.lightMode : t.darkMode}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? t.lightMode : t.darkMode}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hero Section */}
      <section id="overview" className="mx-auto max-w-7xl px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between gap-8">
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
                {t.heroEyebrow}
              </p>
              <h1
                className="mt-4 font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                {t.heroTitle}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                {t.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenCreateAccount}
                  className="inline-flex items-center justify-center rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-3 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors whitespace-nowrap min-h-[44px]"
                >
                  {t.createAccountBtn}
                </button>
                <button
                  type="button"
                  onClick={onOpenClientPortal}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[44px]"
                >
                  {t.previewUser}
                </button>
              </div>
            </div>

            {/* Clean inline proof row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 border-t border-slate-200 dark:border-slate-800 pt-6">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.statCurrencies}</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {t.statCurrenciesVal}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.statCards}</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {t.statCardsVal}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.statClearance}</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {t.statClearanceVal}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.statLanguages}</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                  {t.statLanguagesVal}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[340px] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900">
              <img
                src="/src/assets/images/ubs_marble_lounge_hero_1796734886359.jpg"
                alt="UBS-PROFORT Private Wealth Marble Reception Lounge"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-white">
                <div>
                  <div className="text-xs text-slate-200">{t.heroCardBadge}</div>
                  <div className="mt-1 font-display text-lg font-semibold">
                    {t.heroCardTitle}
                  </div>
                </div>
                <span className="font-mono text-xs text-amber-300 whitespace-nowrap">
                  SWIFT: UBSPCHZH
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live 4-Currency FX Board & Converter */}
      <section
        id="currencies"
        className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-14"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.liveFxBoard}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {ratesData.source} · {t.fxSubtitle} ·{' '}
                {new Date(ratesData.updatedAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {CURRENCIES.map((code) => {
                const meta = CURRENCY_META[code];
                const rate = ratesData.rates[code];
                return (
                  <div
                    key={code}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {meta.symbol} {meta.code}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {meta.name}
                      </span>
                    </div>
                    <div className="mt-4 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                      {meta.symbol}
                      {rate.toLocaleString('en-US', {
                        minimumFractionDigits: code === 'USD' ? 2 : meta.decimals,
                        maximumFractionDigits: code === 'EUR' ? 4 : 2,
                      })}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {t.perUsdSpot}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {t.currencyConverter}
                </h3>
                <ArrowLeftRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t.amount}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.from}
                    </label>
                    <select
                      value={fromCurrency}
                      onChange={(e) => setFromCurrency(e.target.value as CurrencyCode)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {CURRENCY_META[c].symbol} {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.to}
                    </label>
                    <select
                      value={toCurrency}
                      onChange={(e) => setToCurrency(e.target.value as CurrencyCode)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {CURRENCY_META[c].symbol} {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t.convertedValue}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-amber-400">
                    {formatMoney(convertedAmount, toCurrency)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Grid */}
      <section id="capabilities" className="mx-auto max-w-7xl px-6 py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900">
            <img
              src="/assets/aistudio/IMG-20261201-WA0009_b815f30a.jpg"
              alt="UBS-PROFORT Official Debit Card Sample"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover min-h-[280px]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 text-white">
              <div className="text-xs text-slate-200">{t.signatureCardLabel}</div>
              <div className="mt-0.5 font-display text-base font-semibold">
                {t.signatureCardTitle}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">01</div>
              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.cap1Title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t.cap1Desc}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">02</div>
              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.cap2Title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t.cap2Desc}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">03</div>
              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.cap3Title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t.cap3Desc}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-center gap-4">
              <img
                src="/src/assets/images/avatar_advisor_elena_1796731866866.jpg"
                alt="Elena Vance, Managing Director"
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <div>
                <div className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {t.cap4Title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {t.cap4Desc}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Global Leadership, Summits & Private Advisory Teams */}
      <section
        id="leadership"
        className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/30 py-14"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-3xl">
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              {t.leadershipSectionTitle}
            </h2>
            <p className="mt-2 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              {t.leadershipSectionSubtitle}
            </p>
          </div>

          {/* Row 1: Executive Summit Feature + Leadership Quartet & Client Reception */}
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <article className="lg:col-span-7 flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              <div className="relative flex-1 min-h-[320px] w-full overflow-hidden bg-slate-900">
                <img
                  src="/src/assets/images/ubs_summit_keynote_1796734886047.jpg"
                  alt="UBS-PROFORT Family Business Summit Keynote"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className="shrink-0 flex flex-col justify-between p-6 sm:p-7">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t.summitKicker}
                  </div>
                  <h3
                    className="mt-2 font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
                    style={{ textWrap: 'balance' }}
                  >
                    {t.summitTitle}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {t.summitDesc}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 pt-5">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/assets/aistudio/ubs-bank-logo-glossy-rounded-square-icon-free-png_4d8fb573.png"
                      alt="UBS-PROFORT Crest"
                      referrerPolicy="no-referrer"
                      className="h-7 w-7 rounded object-contain shrink-0"
                    />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {t.summitRoleNote}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenClientPortal}
                    className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors whitespace-nowrap"
                  >
                    {t.heroCta}
                  </button>
                </div>
              </div>
            </article>

            <div className="lg:col-span-5 flex flex-col gap-6">
              <article className="flex-1 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col">
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                  <img
                    src="/src/assets/images/ubs_executive_quartet_1796734887230.jpg"
                    alt="UBS-PROFORT Executive Investment Council"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{t.quartetLabel}</div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {t.quartetTitle}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {t.quartetDesc}
                  </p>
                </div>
              </article>

              <article className="flex-1 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col">
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                  <img
                    src="/src/assets/images/ubs_directors_reception_1796734888291.jpg"
                    alt="UBS-PROFORT Private Banking Managing Directors"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div className="p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t.receptionLabel}
                  </div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {t.receptionTitle}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {t.receptionDesc}
                  </p>
                </div>
              </article>
            </div>
          </div>

          {/* Row 2: Global Treasury Atrium Team & Asia-Pacific Advisory Associates */}
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <article className="lg:col-span-7 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col">
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900">
                <img
                  src="/src/assets/images/ubs_atrium_team_group_1796734889465.jpg"
                  alt="UBS-PROFORT Global Treasury Atrium Team"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center"
                />
              </div>
              <div className="p-6">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.atriumLabel}</div>
                <h3 className="mt-1 font-display text-xl font-semibold text-slate-900 dark:text-white">
                  {t.atriumTitle}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {t.atriumDesc}
                </p>
              </div>
            </article>

            <article className="lg:col-span-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col">
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                <img
                  src="/src/assets/images/ubs_advisory_cohort_1796734887483.jpg"
                  alt="UBS-PROFORT Asia-Pacific Private Wealth Associates"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className="flex-1 p-6">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.cohortLabel}</div>
                <h3 className="mt-1 font-display text-xl font-semibold text-slate-900 dark:text-white">
                  {t.cohortTitle}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {t.cohortDesc}
                </p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <HomeFooterSection
        t={t}
        language={language}
        onOpenClientPortal={onOpenClientPortal}
        onOpenCreateAccount={onOpenCreateAccount}
      />
    </div>
  );
};
