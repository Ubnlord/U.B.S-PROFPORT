import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  Building2,
  CheckCircle2,
  Globe,
  Headphones,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Send,
  Sun,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AccountType,
  AdminDashboardPayload,
  ComplianceChargeSpec,
  ComplianceCodeType,
  CompliancePaymentStatus,
  CurrencyCode,
  LanguageCode,
  UserStatus,
} from '../types/banking.ts';
import {
  CURRENCY_META,
  formatMoney,
  getUserActiveCurrencyBalance,
} from '../utils/bankingEngine.ts';
import { LANGUAGES, type TranslationKeys } from '../utils/i18n.ts';
import { AdjustBalanceModal, CreateClientModal } from './AdminClientModals.tsx';

type AdminTab = 'overview' | 'users' | 'deposits' | 'loans' | 'codes' | 'support';
type UserFilter = 'all' | UserStatus;
type QueueFilter = 'pending' | 'completed' | 'rejected' | 'all';
type LoanFilter = 'pending' | 'approved' | 'rejected' | 'all';
type CodeSubView = 'ledger' | 'flags';
type CodeLedgerFilter = 'all' | 'action_needed' | 'paid' | 'used';
type SupportFilter = 'needs_reply' | 'all' | 'admin_sent';

interface AdminDashboardProps {
  t: TranslationKeys;
  data: AdminDashboardPayload;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
  onSwitchToUserDashboard: () => void;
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
  onUpdateStatus: (userId: number, status: UserStatus) => Promise<void>;
  onAdjustBalance: (payload: {
    userId: number;
    action: 'credit' | 'debit';
    currency: CurrencyCode;
    amount: number;
    note: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateComplianceFlags: (
    userId: number,
    flags: { requireTaxCode?: boolean; requireCotCode?: boolean; requireImfCode?: boolean }
  ) => Promise<void>;
  onChargeCompliance: (payload: {
    targetUserId: number | 'all';
    charges: ComplianceChargeSpec[];
    feeCurrency: CurrencyCode;
    paymentStatus: CompliancePaymentStatus;
    paymentBankName: string;
    paymentAccountName: string;
    paymentAccountNumber: string;
    paymentRoutingInfo?: string;
    paymentInstructions?: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onConfirmCompliancePayment: (
    codeId: number,
    decision: 'paid' | 'unpaid'
  ) => Promise<{ ok: boolean; error?: string }>;
  onProcessLoan: (loanId: number, decision: 'approved' | 'rejected') => Promise<void>;
  onProcessTransaction: (
    txId: number,
    decision: 'completed' | 'rejected'
  ) => Promise<{ ok: boolean; error?: string }>;
  onReplySupport: (ticketId: number, reply: string) => Promise<void>;
  onSendAdminMessage: (payload: {
    targetUserId: number | 'all';
    subject: string;
    message: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSyncToSupabase?: (confirm?: boolean, backupReference?: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'JPY', 'KRW'];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  t,
  data,
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onLogout,
  onSwitchToUserDashboard,
  onCreateUser,
  onUpdateStatus,
  onAdjustBalance,
  onUpdateComplianceFlags,
  onChargeCompliance,
  onConfirmCompliancePayment,
  onProcessLoan,
  onProcessTransaction,
  onReplySupport,
  onSendAdminMessage,
  onSyncToSupabase,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [syncingSupabase, setSyncingSupabase] = useState(false);

  // Modals on Clients / Header
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [adjustModalOpen, setAdjustModalOpen] = useState(false);
  const [adjustInitialUserId, setAdjustInitialUserId] = useState<number>(data.users[0]?.id || 1);

  // Filters & search
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('pending');
  const [queueSearch, setQueueSearch] = useState('');
  const [loanFilter, setLoanFilter] = useState<LoanFilter>('pending');
  const [codeSubView, setCodeSubView] = useState<CodeSubView>('ledger');
  const [codeLedgerFilter, setCodeLedgerFilter] = useState<CodeLedgerFilter>('all');
  const [codeSearch, setCodeSearch] = useState('');
  const [supportFilter, setSupportFilter] = useState<SupportFilter>('needs_reply');

  // Distinct COT / TAX / IMF Compliance Billing & Payment Account form
  const [chargeTarget, setChargeTarget] = useState<'all' | number>('all');
  const [selectedCodeTypes, setSelectedCodeTypes] = useState<ComplianceCodeType[]>([
    'COT',
    'TAX',
    'IMF',
  ]);
  const [cotFeeAmount, setCotFeeAmount] = useState('500');
  const [taxFeeAmount, setTaxFeeAmount] = useState('850');
  const [imfFeeAmount, setImfFeeAmount] = useState('1200');
  const [chargeFeeCurrency, setChargeFeeCurrency] = useState<CurrencyCode>('USD');
  const [chargePaymentStatus, setChargePaymentStatus] = useState<'unpaid' | 'paid'>('unpaid');
  const [paymentBankName, setPaymentBankName] = useState('UBS-PROFORT Treasury Clearing AG (Zurich)');
  const [paymentAccountName, setPaymentAccountName] = useState('UBS-PROFORT Compliance Escrow Trust');
  const [paymentAccountNumber, setPaymentAccountNumber] = useState('CH93 0076 2011 9900 4128 0011');
  const [paymentRoutingInfo, setPaymentRoutingInfo] = useState('SWIFT: UBSWCHZH80A · Clearing 00762');
  const [paymentInstructions, setPaymentInstructions] = useState(
    'Remit the clearance fee to the escrow account above with your client account number in the memo, then submit your payment reference to unlock your code.'
  );
  const [codeNote, setCodeNote] = useState('Mandatory international wire clearance fee');

  // Two-Way Support & Direct Messaging state
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [msgTargetUserId, setMsgTargetUserId] = useState<'all' | number>(
    data.users[0]?.id ?? 'all'
  );
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');

  // Derived counters & filtered collections
  const activeClientsCount = useMemo(
    () => data.users.filter((u) => u.status === 'active').length,
    [data.users]
  );
  const restrictedClientsCount = data.users.length - activeClientsCount;

  const pendingDepositsWithdrawals = useMemo(
    () =>
      data.transactions.filter(
        (tx) => tx.status === 'pending' && (tx.type === 'deposit' || tx.type === 'withdrawal')
      ),
    [data.transactions]
  );
  const pendingLoans = useMemo(
    () => data.loans.filter((l) => l.status === 'pending'),
    [data.loans]
  );
  const openTickets = useMemo(
    () =>
      data.supportMessages.filter(
        (s) => s.status === 'open' && (s.senderRole ?? 'user') === 'user' && !s.adminReply
      ),
    [data.supportMessages]
  );
  const unpaidComplianceCount = useMemo(
    () =>
      data.complianceCodes.filter(
        (c) => c.isActive && (c.paymentStatus ?? 'paid') !== 'paid'
      ).length,
    [data.complianceCodes]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return data.users.filter((u) => {
      const statusOk = userFilter === 'all' || u.status === userFilter;
      const searchOk =
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.accountNumber.toLowerCase().includes(q);
      return statusOk && searchOk;
    });
  }, [data.users, userFilter, userSearch]);

  const filteredQueueTransactions = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return [...data.transactions]
      .filter((tx) => tx.type === 'deposit' || tx.type === 'withdrawal')
      .filter((tx) => queueFilter === 'all' || tx.status === queueFilter)
      .filter((tx) => {
        if (!q) return true;
        const owner = data.users.find((u) => u.id === tx.userId);
        return (
          tx.reference.toLowerCase().includes(q) ||
          tx.description.toLowerCase().includes(q) ||
          (owner?.fullName.toLowerCase().includes(q) ?? false) ||
          (owner?.accountNumber.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return b.id - a.id;
      });
  }, [data.transactions, data.users, queueFilter, queueSearch]);

  const filteredLoans = useMemo(
    () => data.loans.filter((l) => loanFilter === 'all' || l.status === loanFilter),
    [data.loans, loanFilter]
  );

  const filteredCodes = useMemo(() => {
    const q = codeSearch.trim().toLowerCase();
    return data.complianceCodes.filter((c) => {
      const pStatus = c.paymentStatus || 'paid';
      const filterOk =
        codeLedgerFilter === 'all'
          ? true
          : codeLedgerFilter === 'used'
            ? !c.isActive
            : codeLedgerFilter === 'paid'
              ? c.isActive && pStatus === 'paid'
              : c.isActive && pStatus !== 'paid';
      if (!filterOk) return false;
      if (!q) return true;
      const owner = data.users.find((u) => u.id === c.userId);
      return (
        c.codeValue.toLowerCase().includes(q) ||
        c.codeType.toLowerCase().includes(q) ||
        (owner?.fullName.toLowerCase().includes(q) ?? false) ||
        (owner?.accountNumber.toLowerCase().includes(q) ?? false)
      );
    });
  }, [codeLedgerFilter, codeSearch, data.complianceCodes, data.users]);

  const filteredSupportMessages = useMemo(() => {
    return data.supportMessages.filter((m) => {
      const isAdmin = m.senderRole === 'admin';
      if (supportFilter === 'admin_sent') return isAdmin;
      if (supportFilter === 'needs_reply') return !isAdmin && !m.adminReply;
      return true;
    });
  }, [data.supportMessages, supportFilter]);

  const navItems: { id: AdminTab; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Activity className="h-4 w-4" /> },
    { id: 'users', label: t.adminUsers, count: data.users.length, icon: <Users className="h-4 w-4" /> },
    {
      id: 'deposits',
      label: t.adminDeposits,
      count: pendingDepositsWithdrawals.length,
      icon: <ArrowDownUp className="h-4 w-4" />,
    },
    { id: 'loans', label: t.adminLoans, count: pendingLoans.length, icon: <Building2 className="h-4 w-4" /> },
    {
      id: 'codes',
      label: t.adminCodes,
      count: data.complianceCodes.filter((c) => c.isActive).length,
      icon: <KeyRound className="h-4 w-4" />,
    },
    { id: 'support', label: t.adminSupport, count: openTickets.length, icon: <Headphones className="h-4 w-4" /> },
  ];

  const selectTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setFeedback(null);
  };

  const openAdjustForUser = (userId: number) => {
    setAdjustInitialUserId(userId);
    setAdjustModalOpen(true);
  };

  const feeByCodeType: Record<ComplianceCodeType, string> = {
    COT: cotFeeAmount,
    TAX: taxFeeAmount,
    IMF: imfFeeAmount,
  };

  const setFeeByCodeType = (type: ComplianceCodeType, value: string) => {
    if (type === 'COT') setCotFeeAmount(value);
    else if (type === 'TAX') setTaxFeeAmount(value);
    else setImfFeeAmount(value);
  };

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
              {t.brand} Admin
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close Admin Menu"
            className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Admin Navigation" className="mt-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors text-left min-h-[42px] ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="font-mono text-xs tabular-nums opacity-80">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-6 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
        <button
          type="button"
          onClick={onSwitchToUserDashboard}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 min-h-[40px]"
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>{t.clientPortal}</span>
        </button>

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
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{darkMode ? t.lightMode : t.darkMode}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 min-h-[40px]"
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
      <aside className="hidden lg:block w-[264px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen overflow-y-auto">
        <SidebarContent />
      </aside>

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

      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-8">
        {/* Strict Top Bar Contract: Breadcrumb on Left, Max 2 Primary Actions on Right */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-6 h-14">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open Admin Menu"
                className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
                {t.adminConsole} <span aria-hidden="true">/</span>{' '}
                <span className="text-slate-900 dark:text-white font-semibold">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openAdjustForUser(data.users[0]?.id || 1)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap min-h-[38px]"
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                <span>Adjust Balance</span>
              </button>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 whitespace-nowrap min-h-[38px]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>New Client</span>
              </button>
            </div>
          </div>
        </header>

        {feedback && (
          <div
            role="status"
            className={`mx-4 sm:mx-6 mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'ok'
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setFeedback(null)}
              className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-6">
          {/* 1. OVERVIEW TAB: EXECUTIVE TRIAGE & METRIC STRIP */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Single-elevation 4-column metric strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Registered Clients
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {data.users.length}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {activeClientsCount} active · {restrictedClientsCount} restricted
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab('users')}
                    className="self-start text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Manage Directory →
                  </button>
                </div>

                <div className="p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Pending Deposits &amp; Withdrawals
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {pendingDepositsWithdrawals.length}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Awaiting verification
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab('deposits')}
                    className="self-start text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Review Queue →
                  </button>
                </div>

                <div className="p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Pending Loan Reviews
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {pendingLoans.length}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {data.loans.length} total applications
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab('loans')}
                    className="self-start text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Underwrite Loans →
                  </button>
                </div>

                <div className="p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Open Tickets &amp; Unpaid Fees
                    </div>
                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {openTickets.length}{' '}
                      <span className="text-sm font-normal text-slate-400">
                        / {unpaidComplianceCount} fees
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Client messages &amp; clearance
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab('support')}
                    className="self-start text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    Open Inbox →
                  </button>
                </div>
              </div>

              {onSyncToSupabase && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Supabase Record Synchronization
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Sync client accounts, balances, cards, transactions, loans, investments, and
                      compliance records to Supabase.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={syncingSupabase}
                    onClick={async () => {
                      setSyncingSupabase(true);
                      setFeedback(null);
                      try {
                        const preview = await onSyncToSupabase(false);
                        if (!preview.ok) {
                          setFeedback({ type: 'err', text: preview.error || 'Sync preview failed.' });
                          return;
                        }
                        const approved = window.confirm(
                          `${preview.message || 'Review the synchronization preview.'}\n\nConfirm that you have created and tested a restorable backup of the original Cloud SQL database.`
                        );
                        if (!approved) {
                          setFeedback({ type: 'ok', text: 'Preview completed. No records were changed.' });
                          return;
                        }
                        const backupReference = window.prompt('Enter the verified Cloud SQL backup identifier or reference. Sync is blocked if this is blank.');
                        if (!backupReference?.trim()) {
                          setFeedback({ type: 'err', text: 'Sync cancelled: a verified backup reference is required. No records were changed.' });
                          return;
                        }
                        const result = await onSyncToSupabase(true, backupReference.trim());
                        setFeedback(
                          result.ok
                            ? { type: 'ok', text: result.message || 'Records synced to Supabase.' }
                            : { type: 'err', text: result.error || 'Sync did not complete cleanly. Review warnings before retrying.' }
                        );
                      } catch {
                        setFeedback({ type: 'err', text: 'Could not complete the Supabase sync request.' });
                      } finally {
                        setSyncingSupabase(false);
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap min-h-[38px] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncingSupabase ? 'animate-spin' : ''}`} />
                    <span>{syncingSupabase ? 'Syncing to Supabase...' : 'Sync to Supabase'}</span>
                  </button>
                </div>
              )}

              {/* Priority Operations Triage Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Deposit Verification Priority Queue */}
                <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Deposit &amp; Withdrawal Verification Queue
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        New client balances remain empty until deposits are verified below.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectTab('deposits')}
                      className="text-xs font-semibold text-slate-600 dark:text-amber-400 hover:underline whitespace-nowrap"
                    >
                      View All
                    </button>
                  </div>

                  {pendingDepositsWithdrawals.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
                      <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto" />
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        All deposit and withdrawal requests are cleared
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Submitted client funding requests will appear here immediately for verification.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pendingDepositsWithdrawals.slice(0, 6).map((tx) => {
                        const owner = data.users.find((u) => u.id === tx.userId);
                        return (
                          <div
                            key={tx.id}
                            className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {owner?.fullName || `Client #${tx.userId}`}{' '}
                                <span className="font-mono text-xs text-slate-500">
                                  ({owner?.accountNumber || '—'})
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                <span className="uppercase">{tx.type}</span> ·{' '}
                                <strong className="text-slate-900 dark:text-amber-400">
                                  {formatMoney(tx.amount, tx.currency)}
                                </strong>{' '}
                                · {tx.reference}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await onProcessTransaction(tx.id, 'completed');
                                  if (res.ok) {
                                    setFeedback({
                                      type: 'ok',
                                      text: `${
                                        tx.type === 'deposit' ? 'Verified and credited deposit' : 'Approved withdrawal'
                                      } of ${formatMoney(tx.amount, tx.currency)} for ${owner?.fullName || 'client'}.`,
                                    });
                                  } else {
                                    setFeedback({
                                      type: 'err',
                                      text: res.error || 'Failed to verify transaction.',
                                    });
                                  }
                                }}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px]"
                              >
                                {tx.type === 'deposit' ? 'Verify & Credit Deposit' : t.approve}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await onProcessTransaction(tx.id, 'rejected');
                                  if (res.ok) {
                                    setFeedback({
                                      type: 'ok',
                                      text: `Rejected ${tx.type} (${tx.reference}).`,
                                    });
                                  }
                                }}
                                className="rounded-lg border border-red-300 dark:border-red-800 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 min-h-[36px]"
                              >
                                {t.reject}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Right: Client Inbox & Loans Triage */}
                <section className="lg:col-span-5 space-y-6">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Open Client Messages
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab('support')}
                        className="text-xs font-semibold text-slate-600 dark:text-amber-400 hover:underline"
                      >
                        Open Inbox
                      </button>
                    </div>
                    {openTickets.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No unanswered client messages.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {openTickets.slice(0, 4).map((msg) => {
                          const owner = data.users.find((u) => u.id === msg.userId);
                          return (
                            <div key={msg.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-900 dark:text-white truncate">
                                  {msg.subject}
                                </span>
                                <span className="text-slate-500 shrink-0">
                                  {owner?.fullName}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                                {msg.message}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Pending Loans
                      </h2>
                      <button
                        type="button"
                        onClick={() => selectTab('loans')}
                        className="text-xs font-semibold text-slate-600 dark:text-amber-400 hover:underline"
                      >
                        All Loans
                      </button>
                    </div>
                    {pendingLoans.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No pending loan applications awaiting underwriting.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {pendingLoans.slice(0, 4).map((ln) => {
                          const owner = data.users.find((u) => u.id === ln.userId);
                          return (
                            <div
                              key={ln.id}
                              className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {owner?.fullName || `Client #${ln.userId}`}
                                </div>
                                <div className="font-mono text-xs text-slate-500 tabular-nums">
                                  {formatMoney(ln.amount, ln.currency)} · {ln.termMonths}m
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onProcessLoan(ln.id, 'approved')}
                                  className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                                >
                                  {t.approve}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onProcessLoan(ln.id, 'rejected')}
                                  className="rounded border border-red-300 dark:border-red-800 px-2.5 py-1 text-[11px] font-semibold text-red-600 dark:text-red-400"
                                >
                                  {t.reject}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* 2. CLIENT DIRECTORY TAB */}
          {activeTab === 'users' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    {t.adminUsers}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Manage registered clients, adjust balances, control status, or message clients directly.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openAdjustForUser(data.users[0]?.id || 1)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[38px]"
                  >
                    Adjust Balance
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[38px]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>{t.createUser}</span>
                  </button>
                </div>
              </div>

              {/* Filter Tabs & Search */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-200 dark:border-slate-800 py-3">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Client Status Filter">
                  {(
                    [
                      { id: 'all', label: `All (${data.users.length})` },
                      { id: 'active', label: `Active (${activeClientsCount})` },
                      {
                        id: 'suspended',
                        label: `Suspended (${data.users.filter((u) => u.status === 'suspended').length})`,
                      },
                      {
                        id: 'blocked',
                        label: `Blocked (${data.users.filter((u) => u.status === 'blocked').length})`,
                      },
                    ] as { id: UserFilter; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={userFilter === tab.id}
                      onClick={() => setUserFilter(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors min-h-[34px] ${
                        userFilter === tab.id
                          ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    placeholder="Search client, email, account..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs min-h-[36px]"
                  />
                </div>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    No client accounts match your current search or status filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setUserFilter('all');
                      setUserSearch('');
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="pb-2.5 font-medium">Client</th>
                        <th className="pb-2.5 font-medium">Account / Cards</th>
                        <th className="pb-2.5 text-right font-medium">Active Balance</th>
                        <th className="pb-2.5 pl-4 font-medium">Status</th>
                        <th className="pb-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredUsers.map((u) => {
                        const cardCount = data.cards.filter((c) => c.userId === u.id).length;
                        const activeBal = getUserActiveCurrencyBalance(u);
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-3 pr-3">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {u.fullName}
                              </div>
                              <div className="text-slate-500">{u.email}</div>
                              {(u.phone || u.city || u.state) && (
                                <div className="text-[11px] text-slate-400">
                                  {[u.phone, [u.city, u.county, u.state].filter(Boolean).join(', ')]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-3 font-mono">
                              <div>{u.accountNumber}</div>
                              <div className="text-slate-500 font-sans">
                                {u.accountType || 'Private Checking'} · {cardCount} cards
                              </div>
                            </td>
                            <td className="py-3 pr-3 text-right font-mono tabular-nums">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {formatMoney(activeBal.balance, activeBal.currency)}
                              </div>
                              <div className="text-[11px] text-slate-500">{activeBal.currency}</div>
                            </td>
                            <td className="py-3 pl-4 pr-3 font-semibold uppercase">
                              <span
                                className={
                                  u.status === 'active'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : u.status === 'suspended'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-red-600 dark:text-red-400'
                                }
                              >
                                {u.status}
                              </span>
                            </td>
                            <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                              <button
                                type="button"
                                onClick={() => openAdjustForUser(u.id)}
                                className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Fund / Debit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setChargeTarget(u.id);
                                  selectTab('codes');
                                }}
                                className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Codes
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMsgTargetUserId(u.id);
                                  selectTab('support');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <MessageSquare className="h-3 w-3" />
                                <span>Message</span>
                              </button>
                              {u.status !== 'active' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateStatus(u.id, 'active')}
                                  className="rounded border border-emerald-300 dark:border-emerald-700 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                >
                                  {t.activateUser}
                                </button>
                              )}
                              {u.status !== 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateStatus(u.id, 'suspended')}
                                  className="rounded border border-amber-300 dark:border-amber-700 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                                >
                                  {t.suspendUser}
                                </button>
                              )}
                              {u.status !== 'blocked' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateStatus(u.id, 'blocked')}
                                  className="rounded border border-red-300 dark:border-red-700 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
                                >
                                  {t.blockUser}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3. DEPOSITS & WITHDRAWALS QUEUE */}
          {activeTab === 'deposits' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    {t.adminDeposits}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Verify every client deposit before funds are credited to their account balance.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  Pending Verification: {pendingDepositsWithdrawals.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-slate-200 dark:border-slate-800 py-3">
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Deposit Queue Filter">
                  {(
                    [
                      { id: 'pending', label: `Pending (${pendingDepositsWithdrawals.length})` },
                      { id: 'completed', label: 'Completed' },
                      { id: 'rejected', label: 'Rejected' },
                      { id: 'all', label: 'All' },
                    ] as { id: QueueFilter; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={queueFilter === tab.id}
                      onClick={() => setQueueFilter(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium min-h-[34px] ${
                        queueFilter === tab.id
                          ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    placeholder="Filter by client or reference..."
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs min-h-[36px]"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQueueTransactions.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    No {queueFilter === 'all' ? '' : queueFilter} deposit or withdrawal requests found.
                  </div>
                ) : (
                  filteredQueueTransactions.map((tx) => {
                    const owner = data.users.find((u) => u.id === tx.userId);
                    return (
                      <div
                        key={tx.id}
                        className="py-4 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {owner?.fullName || `Client #${tx.userId}`}{' '}
                            <span className="font-mono text-xs text-slate-500">
                              ({owner?.accountNumber || '—'})
                            </span>{' '}
                            · <span className="uppercase text-xs">{tx.type}</span> ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatMoney(tx.amount, tx.currency)}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{tx.reference}</span> · {tx.description} ·{' '}
                            <strong
                              className={`uppercase ${
                                tx.status === 'pending'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : tx.status === 'completed'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {tx.status}
                            </strong>
                          </div>
                        </div>

                        {tx.status === 'pending' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onProcessTransaction(tx.id, 'completed');
                                if (res.ok) {
                                  setFeedback({
                                    type: 'ok',
                                    text: `${
                                      tx.type === 'deposit' ? 'Verified and credited deposit' : 'Approved withdrawal'
                                    } of ${formatMoney(tx.amount, tx.currency)} for ${owner?.fullName || 'client'}.`,
                                  });
                                } else {
                                  setFeedback({
                                    type: 'err',
                                    text: res.error || 'Failed to verify transaction.',
                                  });
                                }
                              }}
                              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 min-h-[38px]"
                            >
                              {tx.type === 'deposit' ? 'Verify & Credit Deposit' : t.approve}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onProcessTransaction(tx.id, 'rejected');
                                if (res.ok) {
                                  setFeedback({
                                    type: 'ok',
                                    text: `Rejected ${tx.type} (${tx.reference}).`,
                                  });
                                } else {
                                  setFeedback({
                                    type: 'err',
                                    text: res.error || 'Failed to reject transaction.',
                                  });
                                }
                              }}
                              className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 min-h-[38px]"
                            >
                              {t.reject}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 4. LOANS UNDERWRITING QUEUE */}
          {activeTab === 'loans' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.adminLoans}
                </h2>
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Loan Status Filter">
                  {(
                    [
                      { id: 'pending', label: `Pending (${pendingLoans.length})` },
                      { id: 'approved', label: 'Approved' },
                      { id: 'rejected', label: 'Rejected' },
                      { id: 'all', label: `All (${data.loans.length})` },
                    ] as { id: LoanFilter; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={loanFilter === tab.id}
                      onClick={() => setLoanFilter(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium min-h-[34px] ${
                        loanFilter === tab.id
                          ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLoans.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    No {loanFilter === 'all' ? '' : loanFilter} loan applications.
                  </div>
                ) : (
                  filteredLoans.map((ln) => {
                    const owner = data.users.find((u) => u.id === ln.userId);
                    return (
                      <div
                        key={ln.id}
                        className="py-4 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {owner?.fullName || `Client #${ln.userId}`} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatMoney(ln.amount, ln.currency)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            {ln.purpose} · {ln.termMonths} months @ {ln.interestRate}% APR ·{' '}
                            <strong
                              className={`uppercase ${
                                ln.status === 'pending'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : ln.status === 'approved'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {ln.status}
                            </strong>
                          </div>
                        </div>
                        {ln.status === 'pending' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onProcessLoan(ln.id, 'approved')}
                              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 min-h-[38px]"
                            >
                              {t.approve}
                            </button>
                            <button
                              type="button"
                              onClick={() => onProcessLoan(ln.id, 'rejected')}
                              className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 min-h-[38px]"
                            >
                              {t.reject}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 5. COT / TAX / IMF CLEARANCE CODES & BILLING */}
          {activeTab === 'codes' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Billing & Issuance Form (Single-elevation flat container) */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {t.clearanceBillingTitle}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Assign independent COT, TAX, and IMF clearance fees per client or globally, with escrow instructions.
                </p>

                <form
                  className="mt-4 space-y-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (selectedCodeTypes.length === 0) {
                      setFeedback({
                        type: 'err',
                        text: 'Select at least one code type (COT, TAX, or IMF).',
                      });
                      return;
                    }
                    const orderedSelected = (['COT', 'TAX', 'IMF'] as ComplianceCodeType[]).filter(
                      (c) => selectedCodeTypes.includes(c)
                    );
                    const charges: ComplianceChargeSpec[] = orderedSelected.map((codeType) => ({
                      codeType,
                      feeAmount: Math.max(0, Number(feeByCodeType[codeType]) || 0),
                      note: codeNote,
                    }));

                    const res = await onChargeCompliance({
                      targetUserId: chargeTarget,
                      charges,
                      feeCurrency: chargeFeeCurrency,
                      paymentStatus: chargePaymentStatus,
                      paymentBankName,
                      paymentAccountName,
                      paymentAccountNumber,
                      paymentRoutingInfo,
                      paymentInstructions,
                      note: codeNote,
                    });
                    if (res.ok) {
                      const summary = charges
                        .map((c) => `${c.codeType}: ${formatMoney(c.feeAmount, chargeFeeCurrency)}`)
                        .join(' · ');
                      setFeedback({
                        type: 'ok',
                        text: `Charged ${chargeTarget === 'all' ? 'all users' : 'selected client'} (${summary}) with escrow account details.`,
                      });
                    } else {
                      setFeedback({
                        type: 'err',
                        text: res.error || 'Failed to apply compliance charge.',
                      });
                    }
                  }}
                >
                  <div>
                    <label
                      htmlFor="charge-target-select"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      {t.chargeTargetLabel}
                    </label>
                    <select
                      id="charge-target-select"
                      value={chargeTarget === 'all' ? 'all' : String(chargeTarget)}
                      onChange={(e) =>
                        setChargeTarget(e.target.value === 'all' ? 'all' : Number(e.target.value))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="all">{t.allClientsOption}</option>
                      {data.users.map((u) => (
                        <option key={u.id} value={String(u.id)}>
                          {u.fullName} ({u.accountNumber})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Clearance Code Types (Sequential: COT → TAX → IMF)
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-2">
                      {(['COT', 'TAX', 'IMF'] as ComplianceCodeType[]).map((type) => {
                        const checked = selectedCodeTypes.includes(type);
                        return (
                          <label
                            key={type}
                            className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer ${
                              checked
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedCodeTypes((prev) =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, type]))
                                    : prev.filter((item) => item !== type)
                                );
                              }}
                              className="sr-only"
                            />
                            <span>{type}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['COT', 'TAX', 'IMF'] as ComplianceCodeType[]).map((codeType) => {
                      const active = selectedCodeTypes.includes(codeType);
                      return (
                        <div key={codeType} className={active ? '' : 'opacity-50'}>
                          <label
                            htmlFor={`fee-${codeType.toLowerCase()}`}
                            className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                          >
                            {codeType} Fee ({chargeFeeCurrency})
                          </label>
                          <input
                            id={`fee-${codeType.toLowerCase()}`}
                            type="number"
                            min="0"
                            step="any"
                            disabled={!active}
                            required={active}
                            value={feeByCodeType[codeType]}
                            onChange={(e) => setFeeByCodeType(codeType, e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono text-xs"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4">
                      <label
                        htmlFor="charge-fee-currency"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t.currency}
                      </label>
                      <select
                        id="charge-fee-currency"
                        value={chargeFeeCurrency}
                        onChange={(e) => setChargeFeeCurrency(e.target.value as CurrencyCode)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].symbol} {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-8">
                      <label
                        htmlFor="charge-settlement-status"
                        className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        Release Mode
                      </label>
                      <select
                        id="charge-settlement-status"
                        value={chargePaymentStatus}
                        onChange={(e) => setChargePaymentStatus(e.target.value as 'unpaid' | 'paid')}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
                      >
                        <option value="unpaid">Unpaid — Require Payment</option>
                        <option value="paid">Paid — Unlock Immediately</option>
                      </select>
                    </div>
                  </div>

                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800 dark:text-amber-400">
                      {t.paymentAccountTitle}
                    </div>
                    <div>
                      <label
                        htmlFor="payment-bank-name"
                        className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t.paymentBankLabel}
                      </label>
                      <input
                        id="payment-bank-name"
                        type="text"
                        required
                        value={paymentBankName}
                        onChange={(e) => setPaymentBankName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="payment-account-name"
                        className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t.paymentAccountNameLabel}
                      </label>
                      <input
                        id="payment-account-name"
                        type="text"
                        required
                        value={paymentAccountName}
                        onChange={(e) => setPaymentAccountName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="payment-routing-info"
                        className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t.paymentRoutingLabel}
                      </label>
                      <input
                        id="payment-routing-info"
                        type="text"
                        value={paymentRoutingInfo}
                        onChange={(e) => setPaymentRoutingInfo(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="payment-account-number"
                        className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t.paymentAccountNumberLabel}
                      </label>
                      <input
                        id="payment-account-number"
                        type="text"
                        required
                        value={paymentAccountNumber}
                        onChange={(e) => setPaymentAccountNumber(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="payment-instructions"
                        className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t.paymentInstructionsLabel}
                      </label>
                      <textarea
                        id="payment-instructions"
                        rows={3}
                        value={paymentInstructions}
                        onChange={(e) => setPaymentInstructions(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs leading-relaxed"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="compliance-charge-note"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Compliance Note
                    </label>
                    <input
                      id="compliance-charge-note"
                      type="text"
                      value={codeNote}
                      onChange={(e) => setCodeNote(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-950 min-h-[42px]"
                  >
                    {t.applyComplianceChargeBtn}
                  </button>
                </form>
              </div>

              {/* Right: Clean Tabbed Workspace (Issued Ledger vs Per-User Enforcement Flags) */}
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-2" role="tablist" aria-label="Clearance Management View">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={codeSubView === 'ledger'}
                      onClick={() => setCodeSubView('ledger')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold min-h-[36px] ${
                        codeSubView === 'ledger'
                          ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Issued Code Ledger ({data.complianceCodes.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={codeSubView === 'flags'}
                      onClick={() => setCodeSubView('flags')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold min-h-[36px] ${
                        codeSubView === 'flags'
                          ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Client Enforcement Switches ({data.users.length})
                    </button>
                  </div>
                </div>

                {codeSubView === 'ledger' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'action_needed', label: `Unpaid / Review (${unpaidComplianceCount})` },
                            { id: 'paid', label: 'Paid · Active' },
                            { id: 'used', label: 'Used' },
                          ] as { id: CodeLedgerFilter; label: string }[]
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setCodeLedgerFilter(f.id)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-medium min-h-[32px] ${
                              codeLedgerFilter === f.id
                                ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 font-semibold'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      <input
                        type="search"
                        placeholder="Search code or client..."
                        value={codeSearch}
                        onChange={(e) => setCodeSearch(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs w-full sm:w-48"
                      />
                    </div>

                    {filteredCodes.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        No compliance code records match this filter.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {filteredCodes.map((c) => {
                          const owner = data.users.find((u) => u.id === c.userId);
                          const pStatus = c.paymentStatus || 'paid';
                          return (
                            <div
                              key={c.id}
                              className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-bold text-slate-900 dark:text-amber-400">
                                    {c.codeValue}
                                  </span>
                                  <span className="text-slate-500">
                                    ({c.codeType}) · {owner?.fullName || `User #${c.userId}`}
                                  </span>
                                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                                    · Fee: {formatMoney(c.feeAmount ?? 0, c.feeCurrency || 'USD')}
                                  </span>
                                </div>
                                {c.paymentAccountNumber && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Pay To: {c.paymentBankName} ·{' '}
                                    <span className="font-mono">{c.paymentAccountNumber}</span>
                                  </div>
                                )}
                                {c.paymentReference && (
                                  <div className="text-[11px] text-amber-700 dark:text-amber-300 font-mono">
                                    Client Ref: {c.paymentReference}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-mono uppercase font-semibold ${
                                    !c.isActive
                                      ? 'text-slate-400'
                                      : pStatus === 'paid'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : pStatus === 'payment_submitted'
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  {!c.isActive
                                    ? 'USED'
                                    : pStatus === 'paid'
                                      ? 'PAID · ACTIVE'
                                      : pStatus === 'payment_submitted'
                                        ? 'PAYMENT SUBMITTED'
                                        : 'UNPAID'}
                                </span>

                                {c.isActive && pStatus !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await onConfirmCompliancePayment(c.id, 'paid');
                                      if (res.ok) {
                                        setFeedback({
                                          type: 'ok',
                                          text: `Confirmed payment and unlocked ${c.codeType} code (${c.codeValue}) for ${owner?.fullName || 'client'}.`,
                                        });
                                      } else {
                                        setFeedback({
                                          type: 'err',
                                          text: res.error || 'Failed to confirm payment.',
                                        });
                                      }
                                    }}
                                    className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-white min-h-[34px]"
                                  >
                                    {t.confirmPaymentUnlock}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {data.users.map((u) => (
                      <div
                        key={u.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {u.fullName}
                          </div>
                          <div className="font-mono text-slate-500">{u.accountNumber}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={u.requireCotCode}
                              onChange={(e) =>
                                onUpdateComplianceFlags(u.id, { requireCotCode: e.target.checked })
                              }
                            />
                            <span>Require COT</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={u.requireTaxCode}
                              onChange={(e) =>
                                onUpdateComplianceFlags(u.id, { requireTaxCode: e.target.checked })
                              }
                            />
                            <span>Require TAX</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={u.requireImfCode}
                              onChange={(e) =>
                                onUpdateComplianceFlags(u.id, { requireImfCode: e.target.checked })
                              }
                            />
                            <span>Require IMF</span>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. TWO-WAY SUPPORT & DIRECT CLIENT MESSAGING */}
          {activeTab === 'support' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Compose Direct / Broadcast Message */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <div className="flex items-center gap-2">
                  <Send className="h-5 w-5 text-slate-700 dark:text-amber-400" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Contact Client or Broadcast
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Send clearance instructions, wire updates, or direct notices to one client or all clients.
                </p>

                <form
                  className="mt-4 space-y-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await onSendAdminMessage({
                      targetUserId: msgTargetUserId,
                      subject: msgSubject,
                      message: msgBody,
                    });
                    if (res.ok) {
                      setFeedback({
                        type: 'ok',
                        text: `Message sent to ${
                          msgTargetUserId === 'all' ? 'all registered clients' : 'selected client'
                        }.`,
                      });
                      setMsgSubject('');
                      setMsgBody('');
                    } else {
                      setFeedback({ type: 'err', text: res.error || 'Failed to send message.' });
                    }
                  }}
                >
                  <div>
                    <label
                      htmlFor="admin-msg-target"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Recipient Client
                    </label>
                    <select
                      id="admin-msg-target"
                      value={msgTargetUserId === 'all' ? 'all' : String(msgTargetUserId)}
                      onChange={(e) =>
                        setMsgTargetUserId(
                          e.target.value === 'all' ? 'all' : Number(e.target.value)
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="all">All Registered Clients</option>
                      {data.users.map((u) => (
                        <option key={u.id} value={String(u.id)}>
                          {u.fullName} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="admin-msg-subject"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      {t.subject}
                    </label>
                    <input
                      id="admin-msg-subject"
                      type="text"
                      required
                      placeholder="e.g., Your COT / TAX / IMF Clearance Notice"
                      value={msgSubject}
                      onChange={(e) => setMsgSubject(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="admin-msg-body"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      {t.message}
                    </label>
                    <textarea
                      id="admin-msg-body"
                      rows={4}
                      required
                      placeholder="Write a direct message or clearance code notice to the client..."
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px]"
                  >
                    {msgTargetUserId === 'all' ? 'Send Broadcast to All Clients' : 'Send Message to Client'}
                  </button>
                </form>
              </div>

              {/* Right: Filtered Correspondence Thread */}
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {t.adminSupport}
                  </h2>
                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Support Filter">
                    {(
                      [
                        { id: 'needs_reply', label: `Needs Reply (${openTickets.length})` },
                        { id: 'all', label: `All (${data.supportMessages.length})` },
                        { id: 'admin_sent', label: 'Admin Sent' },
                      ] as { id: SupportFilter; label: string }[]
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        role="tab"
                        aria-selected={supportFilter === f.id}
                        onClick={() => setSupportFilter(f.id)}
                        className={`rounded-lg px-3 py-1 text-xs font-medium min-h-[32px] ${
                          supportFilter === f.id
                            ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 font-semibold'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredSupportMessages.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    No messages match this view.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredSupportMessages.map((msg) => {
                      const owner = data.users.find((u) => u.id === msg.userId);
                      const isAdminSent = msg.senderRole === 'admin';
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-xl border p-4 space-y-3 ${
                            isAdminSent
                              ? 'border-amber-300/60 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/10'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {msg.subject}
                              </div>
                              <div className="text-xs text-slate-500">
                                {isAdminSent ? 'To Client:' : 'From:'} {owner?.fullName} ({owner?.email})
                              </div>
                            </div>
                            <span className="font-mono text-xs uppercase text-slate-500">
                              {isAdminSent ? 'ADMIN SENT' : msg.status}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-300">{msg.message}</p>

                          {!isAdminSent &&
                            (msg.adminReply ? (
                              <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 text-xs text-slate-600 dark:text-slate-300">
                                <strong className="text-slate-900 dark:text-white">Admin Reply:</strong>{' '}
                                {msg.adminReply}
                              </div>
                            ) : (
                              <form
                                className="flex flex-col sm:flex-row gap-2"
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const replyText = replyDrafts[msg.id]?.trim();
                                  if (!replyText) return;
                                  await onReplySupport(msg.id, replyText);
                                  setReplyDrafts((prev) => ({ ...prev, [msg.id]: '' }));
                                  setFeedback({ type: 'ok', text: 'Reply sent to client.' });
                                }}
                              >
                                <input
                                  type="text"
                                  required
                                  placeholder="Write response to client..."
                                  value={replyDrafts[msg.id] || ''}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                                  }
                                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                                />
                                <button
                                  type="submit"
                                  className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 whitespace-nowrap min-h-[38px]"
                                >
                                  {t.sendReply}
                                </button>
                              </form>
                            ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Bar for Admin (6 concise operational destinations) */}
      <nav
        aria-label="Admin Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md grid grid-cols-6 items-center"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectTab(item.id)}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              activeTab === item.id
                ? 'text-slate-900 dark:text-amber-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {item.icon}
            <span className="text-[10px] mt-0.5 truncate max-w-[54px]">
              {item.id === 'overview'
                ? 'Home'
                : item.id === 'users'
                  ? 'Clients'
                  : item.id === 'deposits'
                    ? 'Queue'
                    : item.id === 'loans'
                      ? 'Loans'
                      : item.id === 'codes'
                        ? 'Codes'
                        : 'Inbox'}
            </span>
          </button>
        ))}
      </nav>

      <CreateClientModal
        open={createModalOpen}
        t={t}
        onClose={() => setCreateModalOpen(false)}
        onCreateUser={onCreateUser}
        onSuccess={(msg) => {
          setFeedback({ type: 'ok', text: msg });
          setActiveTab('users');
        }}
      />

      <AdjustBalanceModal
        open={adjustModalOpen}
        t={t}
        users={data.users}
        initialUserId={adjustInitialUserId}
        onClose={() => setAdjustModalOpen(false)}
        onAdjustBalance={onAdjustBalance}
        onSuccess={(msg) => setFeedback({ type: 'ok', text: msg })}
      />
    </div>
  );
};
