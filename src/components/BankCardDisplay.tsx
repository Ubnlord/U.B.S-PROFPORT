import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Unlock } from 'lucide-react';
import type { BankCard } from '../types/banking.ts';
import { formatMoney } from '../utils/bankingEngine.ts';
import type { TranslationKeys } from '../utils/i18n.ts';

interface BankCardDisplayProps {
  card: BankCard;
  t: TranslationKeys;
  onToggleFreeze: (cardId: number) => void;
  busy?: boolean;
}

export const BankCardDisplay: React.FC<BankCardDisplayProps> = ({
  card,
  t,
  onToggleFreeze,
  busy,
}) => {
  const [revealed, setRevealed] = useState(true);

  const label =
    card.cardType === 'debit'
      ? 'Debit'
      : card.cardType === 'credit'
        ? 'Credit'
        : 'ATM';

  const typeFullLabel =
    card.cardType === 'debit'
      ? t.debitCard
      : card.cardType === 'credit'
        ? t.creditCard
        : t.atmCard;

  const surfaceClass =
    card.cardType === 'debit'
      ? 'bg-gradient-to-br from-[#cf1717] via-[#b50e0e] to-[#7e0707] text-white border-[#df3b3b]/40'
      : card.cardType === 'credit'
        ? 'bg-gradient-to-br from-[#232936] via-[#131822] to-[#080b10] text-white border-slate-600/40'
        : 'bg-gradient-to-br from-[#8c1622] via-[#5e0d16] to-[#2c060b] text-white border-rose-400/30';

  const maskedNumber = card.cardNumber.replace(
    /^(\d{4})\s\d{4}\s\d{4}\s(\d{4})$/,
    '$1 •••• •••• $2'
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        className={`relative overflow-hidden rounded-2xl border p-6 shadow-md transition-opacity ${surfaceClass} ${
          card.status === 'frozen' ? 'opacity-70' : ''
        }`}
      >
        {/* Subtle crossed-keys emblem motif inspired by card sample */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 120"
          className="pointer-events-none absolute -right-4 top-2 h-44 w-44 text-black/15"
          fill="currentColor"
        >
          <path d="M58 14h4v68h-4z" />
          <path d="M34 28l4-2 36 62-4 2z" />
          <path d="M86 28l-4-2-36 62 4 2z" />
          <circle cx="60" cy="92" r="10" fill="none" stroke="currentColor" strokeWidth="5" />
          <circle cx="38" cy="86" r="8" fill="none" stroke="currentColor" strokeWidth="4" />
          <circle cx="82" cy="86" r="8" fill="none" stroke="currentColor" strokeWidth="4" />
        </svg>

        {/* Top Row: Brand Crest + Card Type */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <svg
              aria-hidden="true"
              viewBox="0 0 32 32"
              className="h-7 w-7 text-white shrink-0"
              fill="currentColor"
            >
              <path d="M15 4h2v18h-2z" />
              <path d="M8 8l1.6-1 10 16-1.6 1z" />
              <path d="M24 8l-1.6-1-10 16 1.6 1z" />
              <circle cx="16" cy="25" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <circle cx="10" cy="23" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="22" cy="23" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-white">
              UBS-PROFORT
            </span>
          </div>

          <span className="text-sm font-medium tracking-wide text-white/95">
            {label}
          </span>
        </div>

        {/* EMV Gold Chip & Contactless Wave */}
        <div className="relative z-10 mt-6 flex items-center gap-3">
          <svg
            aria-hidden="true"
            viewBox="0 0 44 32"
            className="h-8 w-11 rounded-md border border-amber-200/50 bg-gradient-to-br from-[#e7cf86] via-[#d3b35c] to-[#b59138] text-amber-950/60"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          >
            <rect x="1" y="1" width="42" height="30" rx="4" />
            <path d="M14 1v30M30 1v30M1 11h13M30 11h13M1 21h13M30 21h13M14 16h16" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-6 w-6 text-white/90"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <path d="M6 16.5a7 7 0 0 0 0-9" />
            <path d="M10 18.5a10 10 0 0 0 0-13" />
            <path d="M14 20.5a13 13 0 0 0 0-17" />
          </svg>
        </div>

        {/* Embossed Card Number */}
        <div className="relative z-10 mt-5">
          <div className="sr-only">{t.cardNumber}</div>
          <div className="font-mono text-lg sm:text-[21px] font-medium tracking-[0.12em] tabular-nums text-white drop-shadow-sm whitespace-nowrap">
            {revealed ? card.cardNumber : maskedNumber}
          </div>
        </div>

        {/* Front-of-Card Expiry Date & CVV */}
        <div className="relative z-10 mt-4 flex items-center gap-7">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/75">
              {t.expiryDate}
            </div>
            <div className="font-mono text-sm font-semibold tabular-nums text-white">
              {card.expiryDate}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/75">
              {t.cvvLabel}
            </div>
            <div
              data-testid={`card-front-cvv-${card.cardType}`}
              className="font-mono text-sm font-semibold tabular-nums text-white"
            >
              {revealed ? card.cvv : '•••'}
            </div>
          </div>
        </div>

        {/* Bottom Row: Cardholder Name + Dual-Circle Network Mark */}
        <div className="relative z-10 mt-4 flex items-end justify-between gap-4">
          <div className="font-mono text-xs sm:text-sm font-medium tracking-[0.08em] text-white uppercase truncate">
            {card.cardholderName}
          </div>

          <div className="flex items-center shrink-0" aria-hidden="true">
            <span className="h-7 w-7 rounded-full bg-[#eb001b]" />
            <span className="-ml-3 h-7 w-7 rounded-full bg-[#f79e1b]/90" />
          </div>
        </div>
      </div>

      {/* Unboxed Status & Limit Metadata */}
      <div className="flex items-center justify-between px-1 text-xs text-slate-600 dark:text-slate-300">
        <span>
          {typeFullLabel} ·{' '}
          <span
            className={
              card.status === 'frozen'
                ? 'font-semibold text-amber-600 dark:text-amber-400'
                : 'font-semibold text-emerald-700 dark:text-emerald-400'
            }
          >
            {card.status === 'frozen' ? 'FROZEN' : 'ACTIVE'}
          </span>
        </span>
        <span className="font-mono tabular-nums">
          Limit {formatMoney(card.dailyLimit, 'USD')}
        </span>
      </div>

      {/* Card Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
        >
          {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          <span>{revealed ? t.hideDetails : t.revealDetails}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleFreeze(card.id)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px] disabled:opacity-50"
        >
          {card.status === 'frozen' ? (
            <>
              <Unlock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t.unfreezeCard}</span>
            </>
          ) : (
            <>
              <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>{t.freezeCard}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
