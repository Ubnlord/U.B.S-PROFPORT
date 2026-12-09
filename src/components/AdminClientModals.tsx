import React, { useEffect, useState } from 'react';
import { ArrowDownUp, UserPlus, X } from 'lucide-react';
import type {
  AccountType,
  BankUser,
  CurrencyCode,
  LanguageCode,
} from '../types/banking.ts';
import {
  ACCOUNT_TYPES,
  CURRENCY_META,
  formatMoney,
} from '../utils/bankingEngine.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'JPY', 'KRW'];

interface CreateClientModalProps {
  open: boolean;
  t: TranslationKeys;
  onClose: () => void;
  onCreateUser: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    county?: string;
    homeAddress?: string;
    city?: string;
    state?: string;
    accountType?: AccountType;
    preferredCurrency?: CurrencyCode;
    preferredLanguage?: LanguageCode;
    initialBalance: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSuccess: (message: string) => void;
}

export const CreateClientModal: React.FC<CreateClientModalProps> = ({
  open,
  t,
  onClose,
  onCreateUser,
  onSuccess,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [county, setCounty] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('Private Checking');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-create-client-title"
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-slate-700 dark:text-amber-400 shrink-0" />
            <div>
              <h2
                id="admin-create-client-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                {t.createUser}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Provisions a single-currency account with 0.00 balance, IBAN, and Debit, Credit, and ATM cards.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Create Client Modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            setSubmitting(true);
            const res = await onCreateUser({
              fullName,
              email,
              password,
              phone,
              county,
              homeAddress,
              city,
              state: stateVal,
              accountType,
              preferredCurrency: currency,
              preferredLanguage: language,
              initialBalance: 0,
            });
            setSubmitting(false);
            if (res.ok) {
              const msg = `Created client ${fullName} (${currency}) with 0.00 opening balance and Debit, Credit, and ATM cards.`;
              setFullName('');
              setEmail('');
              setPassword('');
              setPhone('');
              setCounty('');
              setHomeAddress('');
              setCity('');
              setStateVal('');
              onSuccess(msg);
              onClose();
            } else {
              setError(res.error || 'Failed to create user.');
            }
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            />
            <input
              type="email"
              required
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              required
              minLength={8}
              placeholder="Account Password (min 8 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            />
            <input
              type="tel"
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono min-h-[40px]"
            />
          </div>
          <input
            type="text"
            placeholder="Home Address"
            value={homeAddress}
            onChange={(e) => setHomeAddress(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
            />
            <input
              type="text"
              placeholder="County"
              value={county}
              onChange={(e) => setCounty(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
            />
            <input
              type="text"
              placeholder="State / Province"
              value={stateVal}
              onChange={(e) => setStateVal(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              aria-label="Account Type"
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as AccountType)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs min-h-[38px]"
            >
              {ACCOUNT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <select
              aria-label="Primary Currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs min-h-[38px]"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {CURRENCY_META[c].symbol} {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Client Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs min-h-[38px]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px] disabled:opacity-50"
            >
              {submitting ? 'Creating...' : t.createUser}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AdjustBalanceModalProps {
  open: boolean;
  t: TranslationKeys;
  users: BankUser[];
  initialUserId: number;
  onClose: () => void;
  onAdjustBalance: (payload: {
    userId: number;
    action: 'credit' | 'debit';
    currency: CurrencyCode;
    amount: number;
    note: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSuccess: (message: string) => void;
}

export const AdjustBalanceModal: React.FC<AdjustBalanceModalProps> = ({
  open,
  t,
  users,
  initialUserId,
  onClose,
  onAdjustBalance,
  onSuccess,
}) => {
  const [userId, setUserId] = useState<number>(initialUserId);
  const [action, setAction] = useState<'credit' | 'debit'>('credit');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [amount, setAmount] = useState('5000');
  const [note, setNote] = useState('Treasury adjustment');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      const target = users.find((u) => u.id === initialUserId) ?? users[0];
      if (target) {
        setUserId(target.id);
        setCurrency((target.preferredCurrency as CurrencyCode) || 'USD');
      }
      setError(null);
    }
  }, [open, initialUserId, users]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-adjust-balance-title"
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <ArrowDownUp className="h-5 w-5 text-slate-700 dark:text-amber-400 shrink-0" />
            <div>
              <h2
                id="admin-adjust-balance-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                {t.fundUser} / {t.withdrawUser}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Credits or debits convert cleanly at live FX rates into the client&apos;s active currency.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Balance Adjustment Modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            setSubmitting(true);
            const res = await onAdjustBalance({
              userId,
              action,
              currency,
              amount: Number(amount),
              note,
            });
            setSubmitting(false);
            if (res.ok) {
              onSuccess(
                `Successfully ${action === 'credit' ? 'funded' : 'debited'} ${formatMoney(Number(amount), currency)}.`
              );
              onClose();
            } else {
              setError(res.error || 'Operation failed.');
            }
          }}
        >
          <div className="space-y-3">
            <select
              aria-label="Select Client"
              value={userId}
              onChange={(e) => {
                const id = Number(e.target.value);
                setUserId(id);
                const selected = users.find((u) => u.id === id);
                if (selected?.preferredCurrency) {
                  setCurrency(selected.preferredCurrency);
                }
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.preferredCurrency} · {u.accountNumber})
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-3">
              <select
                aria-label="Credit or Debit"
                value={action}
                onChange={(e) => setAction(e.target.value as 'credit' | 'debit')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
              >
                <option value="credit">{t.fundUser} (+)</option>
                <option value="debit">{t.withdrawUser} (-)</option>
              </select>

              <select
                aria-label="Currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {CURRENCY_META[c].symbol} {c}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="number"
              min="1"
              step="any"
              required
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-sm min-h-[40px]"
            />

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ledger note"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px] disabled:opacity-50"
            >
              {submitting ? 'Applying...' : 'Apply Balance Adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
