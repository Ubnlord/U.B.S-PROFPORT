import React from 'react';
import { CreditCard, Lock } from 'lucide-react';
import type { ExternalCardInput } from '../types/banking.ts';

interface ExternalCardFieldsProps {
  idPrefix: string;
  value: ExternalCardInput;
  onChange: (next: ExternalCardInput) => void;
}

function formatCardNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) {
    return digits;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export const ExternalCardFields: React.FC<ExternalCardFieldsProps> = ({
  idPrefix,
  value,
  onChange,
}) => {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
            <CreditCard className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Other Bank ATM Card Details</span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Enter your external bank ATM card number, expiry date, CVV, and card PIN to authorize this transaction.
          </p>
        </div>
        <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" aria-hidden="true" />
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-card-number`}
          className="block text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          Card Number
        </label>
        <input
          id={`${idPrefix}-card-number`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          required
          maxLength={23}
          placeholder="4532 1234 5678 9010"
          value={value.cardNumber}
          onChange={(e) =>
            onChange({
              ...value,
              cardNumber: formatCardNumberInput(e.target.value),
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label
            htmlFor={`${idPrefix}-card-expiry`}
            className="block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Card Expiry Date
          </label>
          <input
            id={`${idPrefix}-card-expiry`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            required
            maxLength={5}
            placeholder="09/26"
            value={value.expiryDate}
            onChange={(e) =>
              onChange({
                ...value,
                expiryDate: formatExpiryInput(e.target.value),
              })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-card-cvv`}
            className="block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            CVV
          </label>
          <input
            id={`${idPrefix}-card-cvv`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            required
            maxLength={4}
            placeholder="123"
            value={value.cvv}
            onChange={(e) =>
              onChange({
                ...value,
                cvv: e.target.value.replace(/\D/g, '').slice(0, 4),
              })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-card-pin`}
            className="block text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Card PIN
          </label>
          <input
            id={`${idPrefix}-card-pin`}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            required
            maxLength={6}
            placeholder="••••"
            value={value.pin}
            onChange={(e) =>
              onChange({
                ...value,
                pin: e.target.value.replace(/\D/g, '').slice(0, 6),
              })
            }
            className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
          />
        </div>
      </div>
    </div>
  );
};
