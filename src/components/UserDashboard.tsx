import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  Building2,
  Camera,
  Check,
  Copy,
  CreditCard,
  Download,
  FileText,
  Globe,
  Headphones,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Send,
  Settings,
  ShieldAlert,
  Sun,
  Trash2,
  TrendingUp,
  User as UserIcon,
  X,
} from 'lucide-react';
import type {
  AccountType,
  ComplianceCodeType,
  CurrencyCode,
  ExchangeRateData,
  ExternalCardInput,
  LanguageCode,
  UserDashboardPayload,
} from '../types/banking.ts';
import {
  ACCOUNT_TYPES,
  CURRENCY_META,
  calculateMonthlyLoanPayment,
  convertCurrency,
  formatMoney,
  getExchangeRateRatio,
  getUserActiveCurrencyBalance,
  validateExternalCardDetails,
  validateProfileImageDataUrl,
} from '../utils/bankingEngine.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';
import { BankCardDisplay } from './BankCardDisplay.tsx';
import { ExternalCardFields } from './ExternalCardFields.tsx';

export type UserTab =
  | 'overview'
  | 'wire'
  | 'internal'
  | 'deposit_withdraw'
  | 'statement'
  | 'loans'
  | 'bills'
  | 'cards'
  | 'investments'
  | 'support'
  | 'settings';

interface UserDashboardProps {
  t: TranslationKeys;
  data: UserDashboardPayload;
  ratesData: ExchangeRateData;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
  onSwitchCurrency: (
    targetCurrency: CurrencyCode
  ) => Promise<{ ok: boolean; error?: string }>;
  onVerifyClearanceCode: (
    codeType: ComplianceCodeType,
    codeValue: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onWireTransfer: (payload: {
    currency: CurrencyCode;
    amount: number;
    recipientName: string;
    recipientAccount: string;
    bankName: string;
    description: string;
    codes: { TAX?: string; COT?: string; IMF?: string };
  }) => Promise<{ ok: boolean; error?: string }>;
  onInternalTransfer: (payload: {
    currency: CurrencyCode;
    amount: number;
    recipientName: string;
    recipientAccount: string;
    description: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRequestDepositOrWithdraw: (payload: {
    type: 'deposit' | 'withdrawal';
    currency: CurrencyCode;
    amount: number;
    description: string;
    externalCard?: ExternalCardInput;
  }) => Promise<{ ok: boolean; error?: string }>;
  onPayBill: (payload: {
    billerName: string;
    billReference: string;
    currency: CurrencyCode;
    amount: number;
    externalCard: ExternalCardInput;
  }) => Promise<{ ok: boolean; error?: string }>;
  onApplyLoan: (payload: {
    amount: number;
    currency: CurrencyCode;
    termMonths: number;
    purpose: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onInvest: (payload: {
    planName: string;
    assetClass: string;
    currency: CurrencyCode;
    amount: number;
    apyPercent: number;
    externalCard: ExternalCardInput;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRedeemInvestment: (investmentId: number) => Promise<{ ok: boolean; error?: string }>;
  onToggleCardFreeze: (cardId: number) => Promise<void>;
  onSubmitCompliancePayment: (
    codeId: number,
    paymentReference: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendSupport: (subject: string, message: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateProfile: (payload: {
    fullName?: string;
    phone?: string | null;
    county?: string | null;
    country?: string | null;
    homeAddress?: string | null;
    city?: string | null;
    state?: string | null;
    postalCode?: string | null;
    dateOfBirth?: string | null;
    occupation?: string | null;
    accountType?: AccountType;
    preferredCurrency?: CurrencyCode;
    preferredLanguage?: LanguageCode;
    profileImage?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'JPY', 'KRW'];

const INVESTMENT_PLANS = [
  {
    planName: 'Swiss Sovereign Treasury Yield',
    assetClass: 'Fixed Income',
    apyPercent: 5.4,
    minUsd: 1000,
    horizon: '6-12 Months',
  },
  {
    planName: 'Global Multi-Currency Reserve Fund',
    assetClass: 'FX Liquidity',
    apyPercent: 6.8,
    minUsd: 2500,
    horizon: '12 Months',
  },
  {
    planName: 'Zurich-Tokyo Equity Allocation',
    assetClass: 'Global Equities',
    apyPercent: 9.2,
    minUsd: 5000,
    horizon: '24+ Months',
  },
];

export const UserDashboard: React.FC<UserDashboardProps> = ({
  t,
  data,
  ratesData,
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onLogout,
  onSwitchCurrency,
  onVerifyClearanceCode,
  onWireTransfer,
  onInternalTransfer,
  onRequestDepositOrWithdraw,
  onPayBill,
  onApplyLoan,
  onInvest,
  onRedeemInvestment,
  onToggleCardFreeze,
  onSubmitCompliancePayment,
  onSendSupport,
  onUpdateProfile,
}) => {
  const { user, cards, transactions, loans, investments, complianceCodes, supportMessages } = data;
  const activeCurrency: CurrencyCode = user.preferredCurrency || 'USD';

  const [activeTab, setActiveTab] = useState<UserTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switchTargetCurrency, setSwitchTargetCurrency] = useState<CurrencyCode>(activeCurrency);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Wire transfer form + sequential COT -> TAX -> IMF verification modal
  const [wireCurrency, setWireCurrency] = useState<CurrencyCode>(activeCurrency);
  const [wireAmount, setWireAmount] = useState('1500');
  const [wireRecipient, setWireRecipient] = useState('');
  const [wireAccount, setWireAccount] = useState('');
  const [wireBank, setWireBank] = useState('');
  const [wireNote, setWireNote] = useState('');
  const [paymentRefDrafts, setPaymentRefDrafts] = useState<Record<number, string>>({});
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);

  const copyCodeValue = async (key: string, value: string) => {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      try {
        const el = document.createElement('textarea');
        el.value = value;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.left = '-9999px';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.focus();
        el.select();
        copied = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedCodeKey(key);
      setTimeout(() => {
        setCopiedCodeKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } else {
      setFeedback({
        type: 'err',
        text: 'Unable to copy code automatically. Please select and copy it manually.',
      });
    }
  };

  const [wireModalOpen, setWireModalOpen] = useState(false);
  const [wireModalStep, setWireModalStep] = useState<ComplianceCodeType>('COT');
  const [wireModalInput, setWireModalInput] = useState('');
  const [wireModalError, setWireModalError] = useState<string | null>(null);
  const [verifiedWireCodes, setVerifiedWireCodes] = useState<{
    COT?: string;
    TAX?: string;
    IMF?: string;
  }>({});

  // Internal transfer form
  const [intCurrency, setIntCurrency] = useState<CurrencyCode>(activeCurrency);
  const [intAmount, setIntAmount] = useState('500');
  const [intRecipient, setIntRecipient] = useState('');
  const [intAccount, setIntAccount] = useState('');
  const [intNote, setIntNote] = useState('');

  // Deposit / Withdraw form
  const [dwType, setDwType] = useState<'deposit' | 'withdrawal'>('deposit');
  const [dwCurrency, setDwCurrency] = useState<CurrencyCode>(activeCurrency);
  const [dwAmount, setDwAmount] = useState('5000');
  const [dwDesc, setDwDesc] = useState('Wire Deposit Settlement');
  const [depositCard, setDepositCard] = useState<ExternalCardInput>({
    cardNumber: '',
    expiryDate: '',
    cvv: '',
    pin: '',
  });

  // Statement filters
  const [stmtFilterType, setStmtFilterType] = useState<string>('all');
  const [stmtFilterCurrency, setStmtFilterCurrency] = useState<string>('all');

  // Loan form
  const [loanAmount, setLoanAmount] = useState('25000');
  const [loanCurrency, setLoanCurrency] = useState<CurrencyCode>(activeCurrency);
  const [loanTerm, setLoanTerm] = useState('24');
  const [loanPurpose, setLoanPurpose] = useState('Business liquidity expansion');

  // Bill Pay form
  const [billerName, setBillerName] = useState('Swisscom Enterprise Fiber');
  const [billRef, setBillRef] = useState('SC-882910');
  const [billCurrency, setBillCurrency] = useState<CurrencyCode>(activeCurrency);
  const [billAmount, setBillAmount] = useState('240');
  const [billCard, setBillCard] = useState<ExternalCardInput>({
    cardNumber: '',
    expiryDate: '',
    cvv: '',
    pin: '',
  });

  // Investment form
  const [selectedPlanIdx, setSelectedPlanIdx] = useState(0);
  const [investCurrency, setInvestCurrency] = useState<CurrencyCode>(activeCurrency);
  const [investAmount, setInvestAmount] = useState('5000');
  const [investCard, setInvestCard] = useState<ExternalCardInput>({
    cardNumber: '',
    expiryDate: '',
    cvv: '',
    pin: '',
  });

  // Support form
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');

  // Account Settings form
  const [settingsFullName, setSettingsFullName] = useState(user.fullName);
  const [settingsPhone, setSettingsPhone] = useState(user.phone || '');
  const [settingsCounty, setSettingsCounty] = useState(user.county || '');
  const [settingsCountry, setSettingsCountry] = useState(user.country || '');
  const [settingsHomeAddress, setSettingsHomeAddress] = useState(user.homeAddress || '');
  const [settingsCity, setSettingsCity] = useState(user.city || '');
  const [settingsState, setSettingsState] = useState(user.state || '');
  const [settingsPostalCode, setSettingsPostalCode] = useState(user.postalCode || '');
  const [settingsDob, setSettingsDob] = useState(user.dateOfBirth || '');
  const [settingsOccupation, setSettingsOccupation] = useState(user.occupation || '');
  const [settingsAccountType, setSettingsAccountType] = useState<AccountType>(
    (user.accountType as AccountType) || 'Private Checking'
  );
  const [settingsCurrency, setSettingsCurrency] = useState<CurrencyCode>(activeCurrency);
  const [settingsLanguage, setSettingsLanguage] = useState<LanguageCode>(
    user.preferredLanguage || language
  );
  const [settingsPhoto, setSettingsPhoto] = useState<string | null>(user.profileImage || null);

  useEffect(() => {
    setSettingsFullName(user.fullName);
    setSettingsPhone(user.phone || '');
    setSettingsCounty(user.county || '');
    setSettingsCountry(user.country || '');
    setSettingsHomeAddress(user.homeAddress || '');
    setSettingsCity(user.city || '');
    setSettingsState(user.state || '');
    setSettingsPostalCode(user.postalCode || '');
    setSettingsDob(user.dateOfBirth || '');
    setSettingsOccupation(user.occupation || '');
    setSettingsAccountType((user.accountType as AccountType) || 'Private Checking');
    setSettingsCurrency(user.preferredCurrency || 'USD');
    setSwitchTargetCurrency(user.preferredCurrency || 'USD');
    setWireCurrency(user.preferredCurrency || 'USD');
    setIntCurrency(user.preferredCurrency || 'USD');
    setDwCurrency(user.preferredCurrency || 'USD');
    setLoanCurrency(user.preferredCurrency || 'USD');
    setBillCurrency(user.preferredCurrency || 'USD');
    setInvestCurrency(user.preferredCurrency || 'USD');
    setSettingsLanguage(user.preferredLanguage || language);
    setSettingsPhoto(user.profileImage || null);
  }, [
    user.id,
    user.fullName,
    user.phone,
    user.county,
    user.country,
    user.homeAddress,
    user.city,
    user.state,
    user.postalCode,
    user.dateOfBirth,
    user.occupation,
    user.accountType,
    user.preferredCurrency,
    user.preferredLanguage,
    user.profileImage,
  ]);

  const activeAccount = useMemo(
    () => getUserActiveCurrencyBalance(user, ratesData.rates),
    [user, ratesData.rates]
  );

  const fxSwitchRate = useMemo(
    () => getExchangeRateRatio(activeAccount.currency, switchTargetCurrency, ratesData.rates),
    [activeAccount.currency, switchTargetCurrency, ratesData.rates]
  );

  const fxConvertedPreview = useMemo(
    () =>
      convertCurrency(
        activeAccount.balance,
        activeAccount.currency,
        switchTargetCurrency,
        ratesData.rates
      ),
    [activeAccount.balance, activeAccount.currency, switchTargetCurrency, ratesData.rates]
  );

  const loanPreview = useMemo(
    () => calculateMonthlyLoanPayment(Number(loanAmount) || 0, 5.25, Number(loanTerm) || 12),
    [loanAmount, loanTerm]
  );

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (stmtFilterType !== 'all' && tx.type !== stmtFilterType) return false;
      if (stmtFilterCurrency !== 'all' && tx.currency !== stmtFilterCurrency) return false;
      return true;
    });
  }, [transactions, stmtFilterType, stmtFilterCurrency]);

  const navItems: { id: UserTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: t.menuOverview, icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'wire', label: t.menuWire, icon: <Send className="h-4 w-4" /> },
    { id: 'internal', label: t.menuInternal, icon: <ArrowLeftRight className="h-4 w-4" /> },
    { id: 'deposit_withdraw', label: t.menuDepositWithdraw, icon: <ArrowDownUp className="h-4 w-4" /> },
    { id: 'statement', label: t.menuStatement, icon: <FileText className="h-4 w-4" /> },
    { id: 'loans', label: t.menuLoans, icon: <Building2 className="h-4 w-4" /> },
    { id: 'bills', label: t.menuBills, icon: <Receipt className="h-4 w-4" /> },
    { id: 'cards', label: t.menuCards, icon: <CreditCard className="h-4 w-4" /> },
    { id: 'investments', label: t.menuInvestments, icon: <TrendingUp className="h-4 w-4" /> },
    { id: 'support', label: t.menuSupport, icon: <Headphones className="h-4 w-4" /> },
    { id: 'settings', label: t.menuSettings, icon: <Settings className="h-4 w-4" /> },
  ];

  const handleProfileImageSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setFeedback({ type: 'err', text: 'Please select a PNG, JPG, WEBP, or GIF image.' });
      return;
    }

    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    }).catch(() => '');

    if (!rawDataUrl) {
      setFeedback({ type: 'err', text: 'Unable to read selected image file.' });
      return;
    }

    let finalDataUrl = rawDataUrl;
    if (file.type !== 'image/gif' && rawDataUrl.length > 160_000) {
      try {
        finalDataUrl = await new Promise<string>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 320;
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawDataUrl);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.86));
          };
          img.onerror = () => resolve(rawDataUrl);
          img.src = rawDataUrl;
        });
      } catch {
        finalDataUrl = rawDataUrl;
      }
    }

    const validation = validateProfileImageDataUrl(finalDataUrl);
    if (!validation.valid) {
      setFeedback({ type: 'err', text: validation.error || 'Invalid profile image.' });
      return;
    }
    setSettingsPhoto(finalDataUrl);
    setFeedback(null);
  };

  const selectTab = (tab: UserTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setFeedback(null);
  };

  const handleExportCsv = () => {
    const header = 'Date,Reference,Type,Currency,Amount,Status,Description\n';
    const rows = filteredTransactions
      .map(
        (tx) =>
          `"${tx.createdAt || ''}","${tx.reference}","${tx.type}","${tx.currency}",${tx.amount},"${tx.status}","${tx.description.replace(/"/g, '""')}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `UBS-PROFORT-Statement-${user.accountNumber}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusText =
    user.status === 'active'
      ? t.active
      : user.status === 'suspended'
        ? t.suspended
        : t.blocked;

  const statusTone =
    user.status === 'active'
      ? 'text-emerald-700 dark:text-emerald-400'
      : user.status === 'suspended'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-red-700 dark:text-red-400';

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between px-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/ubs-bank-logo-glossy-rounded-square-icon-free-png_4d8fb573.png"
              alt="UBS-PROFORT Logo"
              className="h-8 w-8 rounded-lg object-contain shrink-0"
            />
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
              {t.brand}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close Menu"
            className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Dashboard Navigation" className="mt-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors text-left min-h-[42px] ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-6 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">

        <label className="block">
          <span className="sr-only">{t.language}</span>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2">
            <Globe className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              aria-label={t.language}
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
              className="w-full bg-transparent text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} className="bg-white dark:bg-slate-900">
                  {l.nativeLabel}
                </option>
              ))}
            </select>
          </div>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? t.lightMode : t.darkMode}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span className="truncate">{darkMode ? t.lightMode : t.darkMode}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 min-h-[40px]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.logout}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen overflow-y-auto">
        <SidebarContent />
      </aside>

      {/* Mobile Slide-Over Side Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full overflow-y-auto border-r border-slate-200 dark:border-slate-800">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Workspace Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-6 h-14">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open Side Menu"
                className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
                {t.brand} <span aria-hidden="true">/</span>{' '}
                <span className="text-slate-900 dark:text-white font-semibold">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => selectTab('settings')}
                aria-label={t.menuSettings}
                className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="text-right text-xs hidden sm:block">
                  <div className="font-semibold text-slate-900 dark:text-white">{user.fullName}</div>
                  <div className={`font-medium ${statusTone}`}>
                    {statusText} · {user.accountNumber}
                  </div>
                </div>
                {user.profileImage ? (
                  <img
                    src={user.profileImage}
                    alt={user.fullName}
                    className="h-8 w-8 rounded-full object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <span className="h-8 w-8 rounded-full bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold flex items-center justify-center shrink-0">
                    {user.fullName
                      .split(' ')
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Account Status / Sandbox Notice */}
        {user.status !== 'active' && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200 flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              Your account is currently <strong>{user.status.toUpperCase()}</strong>. Outgoing
              transfers, withdrawals, and bill settlements are restricted until cleared by an
              administrator.
            </span>
          </div>
        )}

        {feedback && (
          <div
            className={`mx-4 sm:mx-6 mt-4 rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'ok'
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Active Account Balance ({CURRENCY_META[activeAccount.currency].name})
                      </div>
                      <div
                        data-testid="active-currency-balance"
                        className="mt-1 font-mono text-3xl sm:text-4xl font-bold tabular-nums text-slate-900 dark:text-white"
                      >
                        {formatMoney(activeAccount.balance, activeAccount.currency)}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Single-Currency Account · {activeAccount.currency} ({user.accountType || 'Private Checking'})
                      </div>
                      {activeAccount.balance <= 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                          <span>
                            Account balance is empty until you submit a deposit and an administrator verifies it.
                          </span>
                          <button
                            type="button"
                            onClick={() => selectTab('deposit_withdraw')}
                            className="rounded-md bg-slate-900 dark:bg-amber-400 px-3 py-1 font-semibold text-white dark:text-slate-950 whitespace-nowrap"
                          >
                            {t.depositFunds}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Accurate Live FX Currency Switcher */}
                  <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {t.switchCurrencyLabel} (Live Market FX)
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {ratesData.source}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {CURRENCIES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSwitchTargetCurrency(c)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors ${
                            switchTargetCurrency === c
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {CURRENCY_META[c].symbol} {c}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {switchTargetCurrency === activeAccount.currency ? (
                          <span>
                            Currently holding <strong className="font-mono">{activeAccount.currency}</strong>. Select another currency above to preview live FX conversion.
                          </span>
                        ) : (
                          <span>
                            Spot Rate: <strong className="font-mono">1 {activeAccount.currency} = {fxSwitchRate.toFixed(switchTargetCurrency === 'JPY' || switchTargetCurrency === 'KRW' ? 2 : 4)} {switchTargetCurrency}</strong>
                            {' · '}Converted Balance:{' '}
                            <strong className="font-mono text-slate-900 dark:text-amber-400">
                              {formatMoney(fxConvertedPreview, switchTargetCurrency)}
                            </strong>
                          </span>
                        )}
                      </div>

                      {switchTargetCurrency !== activeAccount.currency && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setFeedback(null);
                            const res = await onSwitchCurrency(switchTargetCurrency);
                            setBusy(false);
                            if (res.ok) {
                              setFeedback({
                                type: 'ok',
                                text: `Account currency converted from ${activeAccount.currency} to ${switchTargetCurrency} at live FX rate.`,
                              });
                            } else {
                              setFeedback({
                                type: 'err',
                                text: res.error || 'Failed to switch currency.',
                              });
                            }
                          }}
                          className="rounded-lg bg-slate-900 dark:bg-amber-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors disabled:opacity-50 whitespace-nowrap"
                        >
                          Convert &amp; Switch to {switchTargetCurrency}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {t.accountNumber}
                      </span>
                      <span className={`text-xs font-semibold ${statusTone}`}>{statusText}</span>
                    </div>
                    <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {user.accountNumber}
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.ibanLabel}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {user.iban}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => selectTab('wire')}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-3 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[42px]"
                    >
                      {t.menuWire}
                    </button>
                    <button
                      type="button"
                      onClick={() => selectTab('cards')}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[42px]"
                    >
                      {t.menuCards}
                    </button>
                  </div>
                </div>
              </div>

              {/* Overview Quick Navigation Grid (3-column square tiles) */}
              <div
                aria-label="Account Quick Services"
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6"
              >
                <div className="mx-auto grid w-full sm:max-w-xl grid-cols-3 gap-3 sm:gap-4">
                  {navItems
                    .filter((item) => item.id !== 'overview')
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        className="group aspect-square flex flex-col items-center justify-center gap-1.5 sm:gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-2 sm:p-4 text-center hover:border-slate-900 dark:hover:border-amber-400 hover:bg-white dark:hover:bg-slate-900 transition-colors"
                      >
                        <span className="flex h-9 w-9 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-amber-400 group-hover:border-slate-900 dark:group-hover:border-amber-400 transition-colors">
                          {item.icon}
                        </span>
                        <span className="text-[11px] sm:text-sm font-semibold leading-tight text-slate-900 dark:text-white">
                          {item.label}
                        </span>
                      </button>
                    ))}
                </div>
              </div>

              {/* Recent Transactions */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {t.menuStatement}
                  </h2>
                  <button
                    type="button"
                    onClick={() => selectTab('statement')}
                    className="text-xs font-semibold text-slate-600 dark:text-amber-400 hover:underline"
                  >
                    {t.viewAll}
                  </button>
                </div>

                {transactions.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">{t.noTransactions}</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                          <th className="pb-2 font-medium">{t.referenceCol}</th>
                          <th className="pb-2 font-medium">{t.descriptionCol}</th>
                          <th className="pb-2 font-medium">{t.statusCol}</th>
                          <th className="pb-2 text-right font-medium">{t.amountCol}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {transactions.slice(0, 6).map((tx) => (
                          <tr key={tx.id} className="h-11">
                            <td className="py-2 pr-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {tx.reference}
                            </td>
                            <td className="py-2 pr-3 text-slate-800 dark:text-slate-200">
                              {tx.description}
                            </td>
                            <td className="py-2 pr-3 text-xs font-medium capitalize text-slate-600 dark:text-slate-300">
                              {tx.status}
                            </td>
                            <td className="py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                              {formatMoney(tx.amount, tx.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* WIRE TRANSFER (SEQUENTIAL COT -> TAX -> IMF POP-UPS + CLEARANCE PAYMENT DETAILS) */}
          {activeTab === 'wire' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.wireTransferTitle}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Available ({wireCurrency} equiv.):{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatMoney(
                      convertCurrency(
                        activeAccount.balance,
                        activeAccount.currency,
                        wireCurrency,
                        ratesData.rates
                      ),
                      wireCurrency
                    )}
                  </span>
                </p>

                <form
                  className="mt-6 space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setFeedback(null);
                    if (user.status !== 'active') {
                      setFeedback({
                        type: 'err',
                        text: `Account is ${user.status}. Outgoing wire transfers are disabled.`,
                      });
                      return;
                    }
                    const parsedAmt = Number(wireAmount);
                    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
                      setFeedback({
                        type: 'err',
                        text: 'Transfer amount must be greater than zero.',
                      });
                      return;
                    }
                    const availableInWireCurrency = convertCurrency(
                      activeAccount.balance,
                      activeAccount.currency,
                      wireCurrency,
                      ratesData.rates
                    );
                    if (parsedAmt > availableInWireCurrency) {
                      setFeedback({
                        type: 'err',
                        text: `Insufficient ${activeAccount.currency} balance for this ${wireCurrency} transfer.`,
                      });
                      return;
                    }
                    setVerifiedWireCodes({});
                    setWireModalStep('COT');
                    setWireModalInput('');
                    setWireModalError(null);
                    setWireModalOpen(true);
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="wire-currency"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.currency}
                      </label>
                      <select
                        id="wire-currency"
                        value={wireCurrency}
                        onChange={(e) => setWireCurrency(e.target.value as CurrencyCode)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].symbol} {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="wire-amount"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.amount}
                      </label>
                      <input
                        id="wire-amount"
                        type="number"
                        min="1"
                        step="any"
                        required
                        value={wireAmount}
                        onChange={(e) => setWireAmount(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="wire-recipient"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      {t.recipientName}
                    </label>
                    <input
                      id="wire-recipient"
                      type="text"
                      required
                      placeholder="e.g. Alpine Holdings AG"
                      value={wireRecipient}
                      onChange={(e) => setWireRecipient(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="wire-account"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.recipientAccount}
                      </label>
                      <input
                        id="wire-account"
                        type="text"
                        required
                        placeholder="CH93 0076 2011..."
                        value={wireAccount}
                        onChange={(e) => setWireAccount(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="wire-bank"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.recipientBank}
                      </label>
                      <input
                        id="wire-bank"
                        type="text"
                        required
                        placeholder="Correspondent Bank"
                        value={wireBank}
                        onChange={(e) => setWireBank(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="wire-note"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Reference Note
                    </label>
                    <input
                      id="wire-note"
                      type="text"
                      placeholder="Invoice or settlement memo"
                      value={wireNote}
                      onChange={(e) => setWireNote(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px] disabled:opacity-50"
                  >
                    {busy ? 'Processing...' : t.submitTransfer}
                  </button>
                </form>
              </div>

              {/* Clearance & Admin Settlement Desk */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Clearance &amp; Admin Settlement Desk
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Active clearance codes issued for your account appear below with one-click copy, or contact Support / Admin for assistance.
                  </p>
                </div>

                <div className="space-y-3">
                  {complianceCodes.filter((c) => c.isActive).length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-3">
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        If you need clearance assistance before initiating an international wire, message our compliance desk directly inside your account.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSupportSubject('Request Wire Clearance Assistance');
                          selectTab('support');
                        }}
                        className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
                      >
                        {t.contactSupportAdminBtn}
                      </button>
                    </div>
                  ) : (
                    (['COT', 'TAX', 'IMF'] as ComplianceCodeType[]).map((codeType) => {
                      const activeCode = complianceCodes.find(
                        (c) => c.isActive && c.codeType === codeType
                      );
                      if (!activeCode) {
                        return null;
                      }

                      const pStatus = activeCode.paymentStatus ?? 'paid';
                      const copyKey = `wire-${activeCode.id}`;
                      const isCopied = copiedCodeKey === copyKey;
                      const label =
                        codeType === 'COT'
                          ? t.cotCode
                          : codeType === 'TAX'
                            ? t.taxCode
                            : t.imfCode;

                      return (
                        <div
                          key={activeCode.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {label}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {pStatus === 'paid'
                                ? 'Available in Account'
                                : pStatus === 'payment_submitted'
                                  ? 'Pending Verification'
                                  : 'Settlement Required'}
                            </span>
                          </div>

                          {pStatus === 'paid' ? (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3 py-2">
                              <span className="font-mono text-sm font-bold text-emerald-900 dark:text-emerald-300 select-all">
                                {activeCode.codeValue}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyCodeValue(copyKey, activeCode.codeValue)}
                                aria-label={`Copy ${codeType} code`}
                                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 min-h-[30px]"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                                <div className="font-semibold text-slate-800 dark:text-amber-400">
                                  {t.paymentAccountTitle}
                                </div>
                                <div>
                                  <span className="text-slate-500">{t.paymentBankLabel}:</span>{' '}
                                  <span className="font-medium text-slate-900 dark:text-slate-100">
                                    {activeCode.paymentBankName || 'UBS-PROFORT Treasury Clearing'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500">{t.paymentAccountNameLabel}:</span>{' '}
                                  <span className="font-medium text-slate-900 dark:text-slate-100">
                                    {activeCode.paymentAccountName || 'UBS-PROFORT Compliance Escrow'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500">{t.paymentAccountNumberLabel}:</span>{' '}
                                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                    {activeCode.paymentAccountNumber || 'CH93 0076 2011 9900 4128 0011'}
                                  </span>
                                </div>
                                {activeCode.paymentRoutingInfo && (
                                  <div>
                                    <span className="text-slate-500">{t.paymentRoutingLabel}:</span>{' '}
                                    <span className="font-mono text-slate-800 dark:text-slate-200">
                                      {activeCode.paymentRoutingInfo}
                                    </span>
                                  </div>
                                )}
                                {activeCode.paymentInstructions && (
                                  <p className="pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                                    {activeCode.paymentInstructions}
                                  </p>
                                )}
                              </div>

                              {pStatus === 'payment_submitted' ? (
                                <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                                  Payment Reference Submitted:{' '}
                                  <strong className="font-mono">{activeCode.paymentReference}</strong>.
                                  Awaiting Admin verification to release your {codeType} code to your account.
                                </div>
                              ) : (
                                <form
                                  className="flex flex-col gap-2"
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    const draft = (paymentRefDrafts[activeCode.id] || '').trim();
                                    if (!draft) return;
                                    setBusy(true);
                                    setFeedback(null);
                                    const res = await onSubmitCompliancePayment(activeCode.id, draft);
                                    setBusy(false);
                                    if (res.ok) {
                                      setPaymentRefDrafts((prev) => ({
                                        ...prev,
                                        [activeCode.id]: '',
                                      }));
                                      setFeedback({
                                        type: 'ok',
                                        text: `Submitted payment reference for ${codeType} clearance. Admin verification will release your code to your account.`,
                                      });
                                    } else {
                                      setFeedback({
                                        type: 'err',
                                        text: res.error || 'Failed to submit payment reference.',
                                      });
                                    }
                                  }}
                                >
                                  <input
                                    type="text"
                                    required
                                    aria-label={`${codeType} Payment Reference`}
                                    placeholder="Payment / receipt reference ID"
                                    value={paymentRefDrafts[activeCode.id] || ''}
                                    onChange={(e) =>
                                      setPaymentRefDrafts((prev) => ({
                                        ...prev,
                                        [activeCode.id]: e.target.value,
                                      }))
                                    }
                                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs"
                                  />
                                  <button
                                    type="submit"
                                    disabled={busy}
                                    className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-3 py-2 text-[11px] font-semibold text-white dark:text-slate-950 whitespace-nowrap"
                                  >
                                    {t.submitPaymentRefLabel}
                                  </button>
                                </form>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* INTERNAL TRANSFER */}
          {activeTab === 'internal' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-w-2xl">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {t.internalTransferTitle}
              </h2>
              <form
                className="mt-6 space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setFeedback(null);
                  const res = await onInternalTransfer({
                    currency: intCurrency,
                    amount: Number(intAmount),
                    recipientName: intRecipient,
                    recipientAccount: intAccount,
                    description: intNote,
                  });
                  setBusy(false);
                  if (res.ok) {
                    setFeedback({ type: 'ok', text: 'Internal transfer completed.' });
                  } else {
                    setFeedback({ type: 'err', text: res.error || 'Transfer failed.' });
                  }
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.currency}
                    </label>
                    <select
                      value={intCurrency}
                      onChange={(e) => setIntCurrency(e.target.value as CurrencyCode)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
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
                      {t.amount}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={intAmount}
                      onChange={(e) => setIntAmount(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.recipientName}
                    </label>
                    <input
                      type="text"
                      required
                      value={intRecipient}
                      onChange={(e) => setIntRecipient(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      UBS-PROFORT {t.accountNumber}
                    </label>
                    <input
                      type="text"
                      required
                      value={intAccount}
                      onChange={(e) => setIntAccount(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Note
                  </label>
                  <input
                    type="text"
                    value={intNote}
                    onChange={(e) => setIntNote(e.target.value)}
                    placeholder="Internal treasury allocation"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px]"
                >
                  {t.submitTransfer}
                </button>
              </form>
            </div>
          )}

          {/* DEPOSIT & WITHDRAWAL */}
          {activeTab === 'deposit_withdraw' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.menuDepositWithdraw}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Every deposit enters Pending status and is credited to your balance only after administrator verification.
                </p>

                <div className="mt-5 flex gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
                  <button
                    type="button"
                    onClick={() => setDwType('deposit')}
                    className={`rounded-md px-4 py-1.5 text-xs font-semibold ${
                      dwType === 'deposit'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.depositFunds}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDwType('withdrawal')}
                    className={`rounded-md px-4 py-1.5 text-xs font-semibold ${
                      dwType === 'withdrawal'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.withdrawFunds}
                  </button>
                </div>

                <form
                  className="mt-5 space-y-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setFeedback(null);
                    if (dwType === 'deposit') {
                      const cardCheck = validateExternalCardDetails(depositCard);
                      if (!cardCheck.valid) {
                        setFeedback({ type: 'err', text: cardCheck.error });
                        return;
                      }
                    }
                    setBusy(true);
                    const res = await onRequestDepositOrWithdraw({
                      type: dwType,
                      currency: dwCurrency,
                      amount: Number(dwAmount),
                      description: dwDesc,
                      ...(dwType === 'deposit' ? { externalCard: depositCard } : {}),
                    });
                    setBusy(false);
                    if (res.ok) {
                      if (dwType === 'deposit') {
                        setDepositCard({ cardNumber: '', expiryDate: '', cvv: '', pin: '' });
                      }
                      setFeedback({
                        type: 'ok',
                        text:
                          dwType === 'deposit'
                            ? 'Deposit request submitted. Balance will be credited once verified by an administrator.'
                            : 'Withdrawal request submitted for admin review.',
                      });
                    } else {
                      setFeedback({ type: 'err', text: res.error || 'Request failed.' });
                    }
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="dw-currency"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.currency}
                      </label>
                      <select
                        id="dw-currency"
                        value={dwCurrency}
                        onChange={(e) => setDwCurrency(e.target.value as CurrencyCode)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].symbol} {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="dw-amount"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.amount}
                      </label>
                      <input
                        id="dw-amount"
                        type="number"
                        min="1"
                        step="any"
                        required
                        value={dwAmount}
                        onChange={(e) => setDwAmount(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="dw-description"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Method / Reference
                    </label>
                    <input
                      id="dw-description"
                      type="text"
                      required
                      value={dwDesc}
                      onChange={(e) => setDwDesc(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>
                  {dwType === 'deposit' && (
                    <ExternalCardFields
                      idPrefix="deposit"
                      value={depositCard}
                      onChange={setDepositCard}
                    />
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 min-h-[44px]"
                  >
                    {dwType === 'deposit' ? t.depositFunds : t.withdrawFunds}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Deposit &amp; Withdrawal Verification Status
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Pending deposits remain uncredited until reviewed and approved by the Admin Treasury desk.
                  </p>
                </div>

                {transactions.filter((tx) => tx.type === 'deposit' || tx.type === 'withdrawal')
                  .length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No deposit or withdrawal requests submitted yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {transactions
                      .filter((tx) => tx.type === 'deposit' || tx.type === 'withdrawal')
                      .map((tx) => (
                        <div
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              <span className="uppercase">{tx.type}</span> ·{' '}
                              <span className="font-mono">
                                {formatMoney(tx.amount, tx.currency)}
                              </span>
                            </div>
                            <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                              <span className="font-mono">{tx.reference}</span> · {tx.description}
                            </div>
                          </div>
                          <span
                            className={`font-mono font-semibold uppercase ${
                              tx.status === 'completed'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : tx.status === 'rejected'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {tx.status === 'pending' ? 'PENDING VERIFICATION' : tx.status}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ACCOUNT STATEMENT */}
          {activeTab === 'statement' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.menuStatement}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by type"
                    value={stmtFilterType}
                    onChange={(e) => setStmtFilterType(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  >
                    <option value="all">{t.allTypes}</option>
                    <option value="wire_transfer">{t.menuWire}</option>
                    <option value="internal_transfer">{t.menuInternal}</option>
                    <option value="deposit">Deposit</option>
                    <option value="withdrawal">Withdrawal</option>
                    <option value="bill_pay">{t.menuBills}</option>
                    <option value="loan_disbursement">{t.menuLoans}</option>
                    <option value="investment">{t.menuInvestments}</option>
                    <option value="fx_conversion">Currency FX Switch</option>
                  </select>
                  <select
                    aria-label="Filter by currency"
                    value={stmtFilterCurrency}
                    onChange={(e) => setStmtFilterCurrency(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  >
                    <option value="all">{t.allCurrencies}</option>
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t.exportCsv}</span>
                  </button>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="pb-2.5 font-medium">{t.referenceCol}</th>
                      <th className="pb-2.5 font-medium">{t.typeCol}</th>
                      <th className="pb-2.5 font-medium">{t.descriptionCol}</th>
                      <th className="pb-2.5 font-medium">{t.statusCol}</th>
                      <th className="pb-2.5 text-right font-medium">{t.amountCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="h-11">
                        <td className="py-2 pr-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {tx.reference}
                        </td>
                        <td className="py-2 pr-3 text-xs capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {tx.type.replace('_', ' ')}
                        </td>
                        <td className="py-2 pr-3 text-slate-800 dark:text-slate-200">
                          {tx.description}
                        </td>
                        <td className="py-2 pr-3 text-xs font-medium capitalize text-slate-600 dark:text-slate-300">
                          {tx.status}
                        </td>
                        <td className="py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatMoney(tx.amount, tx.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* LOANS */}
          {activeTab === 'loans' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.applyLoan}
                </h2>
                <form
                  className="mt-5 space-y-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setFeedback(null);
                    const res = await onApplyLoan({
                      amount: Number(loanAmount),
                      currency: loanCurrency,
                      termMonths: Number(loanTerm),
                      purpose: loanPurpose,
                    });
                    setBusy(false);
                    if (res.ok) {
                      setFeedback({
                        type: 'ok',
                        text: 'Loan application submitted for credit committee approval.',
                      });
                    } else {
                      setFeedback({ type: 'err', text: res.error || 'Submission failed.' });
                    }
                  }}
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.currency}
                      </label>
                      <select
                        value={loanCurrency}
                        onChange={(e) => setLoanCurrency(e.target.value as CurrencyCode)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.termMonths}
                      </label>
                      <select
                        value={loanTerm}
                        onChange={(e) => setLoanTerm(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        <option value="12">12 Months</option>
                        <option value="24">24 Months</option>
                        <option value="36">36 Months</option>
                        <option value="60">60 Months</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.loanAmount}
                    </label>
                    <input
                      type="number"
                      min="100"
                      required
                      value={loanAmount}
                      onChange={(e) => setLoanAmount(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.purpose}
                    </label>
                    <input
                      type="text"
                      required
                      value={loanPurpose}
                      onChange={(e) => setLoanPurpose(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Fixed APR</span>
                      <span className="font-mono font-semibold">5.25%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Est. Monthly Payment</span>
                      <span className="font-mono font-semibold">
                        {formatMoney(loanPreview.monthlyPayment, loanCurrency)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-950 min-h-[44px]"
                  >
                    {t.applyLoan}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {t.creditFacilities}
                </h3>
                <div className="mt-4 space-y-3">
                  {loans.length === 0 ? (
                    <p className="text-sm text-slate-500">No credit facilities applied yet.</p>
                  ) : (
                    loans.map((ln) => (
                      <div
                        key={ln.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4"
                      >
                        <div>
                          <div className="font-mono text-lg font-bold tabular-nums">
                            {formatMoney(ln.amount, ln.currency)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {ln.purpose} · {ln.termMonths} months @ {ln.interestRate}% APR
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold uppercase ${
                            ln.status === 'approved'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : ln.status === 'rejected'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {ln.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PAY BILL */}
          {activeTab === 'bills' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-w-xl">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {t.payBillTitle}
              </h2>
              <form
                className="mt-5 space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setFeedback(null);
                  const cardCheck = validateExternalCardDetails(billCard);
                  if (!cardCheck.valid) {
                    setFeedback({ type: 'err', text: cardCheck.error });
                    return;
                  }
                  setBusy(true);
                  const res = await onPayBill({
                    billerName,
                    billReference: billRef,
                    currency: billCurrency,
                    amount: Number(billAmount),
                    externalCard: billCard,
                  });
                  setBusy(false);
                  if (res.ok) {
                    setBillCard({ cardNumber: '', expiryDate: '', cvv: '', pin: '' });
                    setFeedback({ type: 'ok', text: `Paid ${billerName} successfully.` });
                  } else {
                    setFeedback({ type: 'err', text: res.error || 'Bill payment failed.' });
                  }
                }}
              >
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t.billerName}
                  </label>
                  <input
                    type="text"
                    required
                    value={billerName}
                    onChange={(e) => setBillerName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t.billRef}
                  </label>
                  <input
                    type="text"
                    required
                    value={billRef}
                    onChange={(e) => setBillRef(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.currency}
                    </label>
                    <select
                      value={billCurrency}
                      onChange={(e) => setBillCurrency(e.target.value as CurrencyCode)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.amount}
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      required
                      value={billAmount}
                      onChange={(e) => setBillAmount(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                    />
                  </div>
                </div>
                <ExternalCardFields
                  idPrefix="bill"
                  value={billCard}
                  onChange={setBillCard}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 min-h-[44px]"
                >
                  {t.payNow}
                </button>
              </form>
            </div>
          )}

          {/* DEBIT, CREDIT & ATM CARDS */}
          {activeTab === 'cards' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.menuCards}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {t.cardSummaryNote}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {cards.map((card) => (
                  <BankCardDisplay
                    key={card.id}
                    card={card}
                    t={t}
                    onToggleFreeze={onToggleCardFreeze}
                  />
                ))}
              </div>
            </div>
          )}

          {/* INVESTMENTS */}
          {activeTab === 'investments' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.menuInvestments}
                </h2>
                <form
                  className="mt-5 space-y-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setFeedback(null);
                    const cardCheck = validateExternalCardDetails(investCard);
                    if (!cardCheck.valid) {
                      setFeedback({ type: 'err', text: cardCheck.error });
                      return;
                    }
                    const plan = INVESTMENT_PLANS[selectedPlanIdx];
                    setBusy(true);
                    const res = await onInvest({
                      planName: plan.planName,
                      assetClass: plan.assetClass,
                      currency: investCurrency,
                      amount: Number(investAmount),
                      apyPercent: plan.apyPercent,
                      externalCard: investCard,
                    });
                    setBusy(false);
                    if (res.ok) {
                      setInvestCard({ cardNumber: '', expiryDate: '', cvv: '', pin: '' });
                      setFeedback({ type: 'ok', text: `Allocated to ${plan.planName}.` });
                    } else {
                      setFeedback({ type: 'err', text: res.error || 'Allocation failed.' });
                    }
                  }}
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.portfolioMandate}
                    </label>
                    <select
                      value={selectedPlanIdx}
                      onChange={(e) => setSelectedPlanIdx(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    >
                      {INVESTMENT_PLANS.map((p, idx) => (
                        <option key={p.planName} value={idx}>
                          {p.planName} ({p.apyPercent}% APY)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.currency}
                      </label>
                      <select
                        value={investCurrency}
                        onChange={(e) => setInvestCurrency(e.target.value as CurrencyCode)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.amount}
                      </label>
                      <input
                        type="number"
                        min="100"
                        required
                        value={investAmount}
                        onChange={(e) => setInvestAmount(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                  </div>
                  <ExternalCardFields
                    idPrefix="invest"
                    value={investCard}
                    onChange={setInvestCard}
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-sm font-semibold text-white dark:text-slate-950 min-h-[44px]"
                  >
                    {t.investNow}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {t.activePositions}
                </h3>
                <div className="mt-4 space-y-3">
                  {investments.length === 0 ? (
                    <p className="text-sm text-slate-500">No active investment allocations.</p>
                  ) : (
                    investments.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {inv.planName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {inv.assetClass} · {inv.apyPercent}% APY · {inv.status}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold tabular-nums">
                            {formatMoney(inv.amountInvested, inv.currency)}
                          </span>
                          {inv.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => onRedeemInvestment(inv.id)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {t.redeemLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SUPPORT MESSAGES */}
          {activeTab === 'support' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.supportTitle}
                </h2>
                <form
                  className="mt-5 space-y-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setFeedback(null);
                    const res = await onSendSupport(supportSubject, supportMessage);
                    setBusy(false);
                    if (res.ok) {
                      setSupportSubject('');
                      setSupportMessage('');
                      setFeedback({ type: 'ok', text: 'Message delivered to Private Admin Desk.' });
                    } else {
                      setFeedback({ type: 'err', text: res.error || 'Failed to send message.' });
                    }
                  }}
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.subject}
                    </label>
                    <input
                      type="text"
                      required
                      value={supportSubject}
                      onChange={(e) => setSupportSubject(e.target.value)}
                      placeholder="e.g. Request emergency COT clearance code"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.message}
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={supportMessage}
                      onChange={(e) => setSupportMessage(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 min-h-[44px]"
                  >
                    {t.sendMessage}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                {complianceCodes.some((c) => c.isActive && (c.paymentStatus ?? 'paid') === 'paid') && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                      Issued Clearance Codes (Click Copy)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(['COT', 'TAX', 'IMF'] as ComplianceCodeType[]).map((codeType) => {
                        const codeRow = complianceCodes.find(
                          (c) =>
                            c.isActive &&
                            c.codeType === codeType &&
                            (c.paymentStatus ?? 'paid') === 'paid'
                        );
                        if (!codeRow) return null;
                        const copyKey = `inbox-${codeRow.id}`;
                        const isCopied = copiedCodeKey === copyKey;
                        return (
                          <div
                            key={codeRow.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="text-[10px] font-semibold uppercase text-slate-500">
                                {codeType}
                              </div>
                              <div className="font-mono text-xs font-bold text-slate-900 dark:text-emerald-300 truncate select-all">
                                {codeRow.codeValue}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyCodeValue(copyKey, codeRow.codeValue)}
                              aria-label={`Copy ${codeType} code from account`}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-500" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {t.messageHistory}
                  </h3>
                  <div className="mt-4 space-y-4">
                    {supportMessages.length === 0 ? (
                      <p className="text-sm text-slate-500">No support messages yet.</p>
                    ) : (
                      supportMessages.map((msg) => {
                        const isAdminInitiated = msg.senderRole === 'admin';
                        const extractedCodes = Array.from(
                          new Set(
                            `${msg.message} ${msg.adminReply || ''}`.match(
                              /\b(?:COT|TAX|IMF)-[A-Z0-9]+\b/gi
                            ) || []
                          )
                        );
                        return (
                          <div
                            key={msg.id}
                            className={`rounded-xl border p-4 space-y-2 ${
                              isAdminInitiated
                                ? 'border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/20'
                                : 'border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded ${
                                    isAdminInitiated
                                      ? 'bg-amber-200/80 dark:bg-amber-400/20 text-amber-900 dark:text-amber-300'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {isAdminInitiated ? 'Message from Admin Desk' : 'Your Inquiry'}
                                </span>
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {msg.subject}
                                </span>
                              </div>
                              <span className="text-xs font-mono uppercase text-slate-500">
                                {msg.status}
                              </span>
                            </div>
                            <p className="text-sm text-slate-700 dark:text-slate-200">{msg.message}</p>
                            {extractedCodes.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {extractedCodes.map((codeStr) => {
                                  const msgCopyKey = `msg-${msg.id}-${codeStr}`;
                                  const copied = copiedCodeKey === msgCopyKey;
                                  return (
                                    <button
                                      key={codeStr}
                                      type="button"
                                      onClick={() => copyCodeValue(msgCopyKey, codeStr)}
                                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono text-xs font-semibold text-slate-900 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <span>{codeStr}</span>
                                      {copied ? (
                                        <Check className="h-3 w-3 text-emerald-500" />
                                      ) : (
                                        <Copy className="h-3 w-3 text-slate-400" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            {msg.adminReply && (
                              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-3 text-xs text-slate-800 dark:text-slate-200">
                                <span className="font-semibold">Admin Desk Reply:</span> {msg.adminReply}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ACCOUNT SETTINGS & PROFILE IMAGE UPLOAD */}
          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    {t.profilePhoto}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.photoHint}</p>
                </div>

                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-6 gap-4">
                  {settingsPhoto ? (
                    <img
                      src={settingsPhoto}
                      alt={settingsFullName}
                      data-testid="profile-avatar-preview"
                      className="h-28 w-28 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700 shadow-sm"
                    />
                  ) : (
                    <div
                      data-testid="profile-avatar-placeholder"
                      className="h-28 w-28 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-300"
                    >
                      <UserIcon className="h-12 w-12" />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[40px]">
                      <Camera className="h-4 w-4" />
                      <span>{t.uploadPhoto}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void handleProfileImageSelected(f);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {settingsPhoto && (
                      <button
                        type="button"
                        onClick={() => setSettingsPhoto(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 min-h-[40px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t.removePhoto}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{t.accountTypeLabel}</span>
                    <span className="font-semibold text-slate-900 dark:text-amber-400">
                      {user.accountType || 'Private Checking'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{t.accountNumber}</span>
                    <span className="font-mono font-semibold">{user.accountNumber}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{t.ibanLabel}</span>
                    <span className="font-mono text-right">{user.iban}</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      {t.settingsTitle}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      {t.settingsSubtitle}
                    </p>
                  </div>
                </div>

                <form
                  className="mt-6 space-y-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setFeedback(null);
                    const res = await onUpdateProfile({
                      fullName: settingsFullName,
                      phone: settingsPhone,
                      county: settingsCounty,
                      country: settingsCountry,
                      homeAddress: settingsHomeAddress,
                      city: settingsCity,
                      state: settingsState,
                      postalCode: settingsPostalCode,
                      dateOfBirth: settingsDob,
                      occupation: settingsOccupation,
                      accountType: settingsAccountType,
                      preferredCurrency: settingsCurrency,
                      preferredLanguage: settingsLanguage,
                      profileImage: settingsPhoto,
                    });
                    setBusy(false);
                    if (res.ok) {
                      setSwitchTargetCurrency(settingsCurrency);
                      setFeedback({ type: 'ok', text: t.settingsSaved });
                    } else {
                      setFeedback({
                        type: 'err',
                        text: res.error || 'Failed to update account settings.',
                      });
                    }
                  }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.fullNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={settingsFullName}
                        onChange={(e) => setSettingsFullName(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.emailLabel}
                      </label>
                      <input
                        type="email"
                        readOnly
                        disabled
                        value={user.email}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/60 px-3 py-2.5 text-sm text-slate-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.phoneLabel}
                      </label>
                      <input
                        type="tel"
                        placeholder="+41 44 555 0192"
                        value={settingsPhone}
                        onChange={(e) => setSettingsPhone(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.dateOfBirthLabel}
                      </label>
                      <input
                        type="date"
                        value={settingsDob}
                        onChange={(e) => setSettingsDob(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.occupationLabel}
                      </label>
                      <input
                        type="text"
                        placeholder="Occupation"
                        value={settingsOccupation}
                        onChange={(e) => setSettingsOccupation(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t.homeAddressLabel}
                    </label>
                    <input
                      type="text"
                      placeholder="Street address"
                      value={settingsHomeAddress}
                      onChange={(e) => setSettingsHomeAddress(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.cityLabel}
                      </label>
                      <input
                        type="text"
                        placeholder="City"
                        value={settingsCity}
                        onChange={(e) => setSettingsCity(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.countyLabel}
                      </label>
                      <input
                        type="text"
                        placeholder="County"
                        value={settingsCounty}
                        onChange={(e) => setSettingsCounty(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.stateLabel}
                      </label>
                      <input
                        type="text"
                        placeholder="State"
                        value={settingsState}
                        onChange={(e) => setSettingsState(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.postalCodeLabel}
                      </label>
                      <input
                        type="text"
                        placeholder="Postal Code"
                        value={settingsPostalCode}
                        onChange={(e) => setSettingsPostalCode(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.countryLabel}
                      </label>
                      <input
                        type="text"
                        placeholder="Switzerland"
                        value={settingsCountry}
                        onChange={(e) => setSettingsCountry(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.accountTypeLabel}
                      </label>
                      <select
                        value={settingsAccountType}
                        onChange={(e) => setSettingsAccountType(e.target.value as AccountType)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {ACCOUNT_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.defaultCurrencyLabel}
                      </label>
                      <select
                        value={settingsCurrency}
                        onChange={(e) => setSettingsCurrency(e.target.value as CurrencyCode)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].symbol} {c} — {CURRENCY_META[c].name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {t.language}
                      </label>
                      <select
                        value={settingsLanguage}
                        onChange={(e) => setSettingsLanguage(e.target.value as LanguageCode)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm"
                      >
                        {LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.nativeLabel} ({l.label})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-sm font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px] disabled:opacity-50"
                  >
                    {t.saveSettings}
                  </button>
                </form>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Bar (<= 15% mobile viewport height) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => selectTab('overview')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'overview'
              ? 'text-slate-900 dark:text-amber-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span className="text-[10px] mt-0.5 truncate max-w-[64px]">{t.menuOverview}</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab('wire')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'wire'
              ? 'text-slate-900 dark:text-amber-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Send className="h-5 w-5" />
          <span className="text-[10px] mt-0.5 truncate max-w-[64px]">Wire</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab('cards')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'cards'
              ? 'text-slate-900 dark:text-amber-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CreditCard className="h-5 w-5" />
          <span className="text-[10px] mt-0.5 truncate max-w-[64px]">Cards</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab('loans')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'loans'
              ? 'text-slate-900 dark:text-amber-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Building2 className="h-5 w-5" />
          <span className="text-[10px] mt-0.5 truncate max-w-[64px]">{t.menuLoans}</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center min-h-[44px] text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-5 w-5" />
          <span className="text-[10px] mt-0.5">Menu</span>
        </button>
      </nav>

      {/* Sequential Wire Transfer Clearance Pop-Up Modal (COT -> TAX -> IMF) */}
      {wireModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wire-clearance-modal-title"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Clearance Step {wireModalStep === 'COT' ? '1' : wireModalStep === 'TAX' ? '2' : '3'} of 3
                </div>
                <h3
                  id="wire-clearance-modal-title"
                  className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white"
                >
                  {wireModalStep === 'COT'
                    ? t.cotCode
                    : wireModalStep === 'TAX'
                      ? t.taxCode
                      : t.imfCode}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close Verification Modal"
                onClick={() => setWireModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm font-medium text-amber-900 dark:text-amber-200">
              {wireModalStep === 'COT'
                ? t.cotPromptMsg
                : wireModalStep === 'TAX'
                  ? t.taxPromptMsg
                  : t.imfPromptMsg}
            </div>

            {wireModalError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {wireModalError}
              </div>
            )}

            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmed = wireModalInput.trim();
                if (!trimmed) {
                  setWireModalError(
                    wireModalStep === 'COT'
                      ? t.cotPromptMsg
                      : wireModalStep === 'TAX'
                        ? t.taxPromptMsg
                        : t.imfPromptMsg
                  );
                  return;
                }
                setBusy(true);
                setWireModalError(null);

                const verifyRes = await onVerifyClearanceCode(wireModalStep, trimmed);
                if (!verifyRes.ok) {
                  setBusy(false);
                  setWireModalError(verifyRes.error || `Invalid ${wireModalStep} code.`);
                  return;
                }

                if (wireModalStep === 'COT') {
                  setVerifiedWireCodes((prev) => ({ ...prev, COT: trimmed }));
                  setWireModalStep('TAX');
                  setWireModalInput('');
                  setBusy(false);
                  return;
                }

                if (wireModalStep === 'TAX') {
                  setVerifiedWireCodes((prev) => ({ ...prev, TAX: trimmed }));
                  setWireModalStep('IMF');
                  setWireModalInput('');
                  setBusy(false);
                  return;
                }

                const finalCodes = {
                  COT: verifiedWireCodes.COT,
                  TAX: verifiedWireCodes.TAX,
                  IMF: trimmed,
                };
                const res = await onWireTransfer({
                  currency: wireCurrency,
                  amount: Number(wireAmount),
                  recipientName: wireRecipient,
                  recipientAccount: wireAccount,
                  bankName: wireBank,
                  description: wireNote,
                  codes: finalCodes,
                });
                setBusy(false);

                if (res.ok) {
                  setWireModalOpen(false);
                  setWireModalInput('');
                  setVerifiedWireCodes({});
                  setWireRecipient('');
                  setWireAccount('');
                  setWireBank('');
                  setWireNote('');
                  setFeedback({ type: 'ok', text: 'Wire transfer executed successfully.' });
                } else {
                  setWireModalError(res.error || 'Wire transfer failed.');
                }
              }}
            >
              <div>
                <label
                  htmlFor="wire-modal-code-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Enter {wireModalStep} Clearance Code
                </label>
                <input
                  id="wire-modal-code-input"
                  type="text"
                  autoFocus
                  placeholder={`${wireModalStep}-XXXXXX`}
                  value={wireModalInput}
                  onChange={(e) => setWireModalInput(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setWireModalOpen(false);
                    setSupportSubject(`Request ${wireModalStep} Clearance Code`);
                    selectTab('support');
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.contactSupportAdminBtn}
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[40px] disabled:opacity-50"
                >
                  {busy ? 'Verifying...' : t.submitTransfer}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
