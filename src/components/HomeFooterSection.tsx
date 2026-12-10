import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Globe,
  HelpCircle,
  Landmark,
  Loader2,
  Map,
  MessageSquare,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  calculateMonthlyLoanPayment,
  formatMoney,
} from '../utils/bankingEngine.ts';
import type { LanguageCode } from '../types/banking.ts';
import type { TranslationKeys } from '../utils/i18n.ts';

export type FooterModalId =
  | 'call-us'
  | 'virtual-assistant'
  | 'book-appointment'
  | 'help-center'
  | 'give-feedback'
  | 'checking-savings'
  | 'credit-cards'
  | 'lending'
  | 'privacy'
  | 'terms'
  | 'security'
  | 'about'
  | 'accessibility'
  | 'careers'
  | 'site-map';

interface HomeFooterSectionProps {
  t: TranslationKeys;
  language?: LanguageCode;
  onOpenClientPortal: () => void;
  onOpenCreateAccount: () => void;
}

interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const INITIAL_ASSISTANT_MESSAGE: AssistantChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Welcome to the UBS-PROFORT AI Virtual Assistant. Ask me about opening an account, funding and deposits, multi-currency FX across USD, EUR, JPY, and KRW, cards, lending, or international wire transfers.',
};

const QUICK_PROMPTS: string[] = [
  'How do I open an account and fund my balance?',
  'How do single-currency FX conversions work?',
  'What cards and lending rates do you offer?',
  'How do international wire transfers work?',
];

interface HelpArticle {
  id: string;
  category: 'Accounts' | 'Deposits' | 'Wire Clearance' | 'FX & Cards';
  question: string;
  answer: string;
}

const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'h-1',
    category: 'Accounts',
    question: 'Who can sign in to the UBS-PROFORT Client Portal?',
    answer:
      'Only registered account holders may access the Client Portal using their registered email address and account password. Public guest or third-party social sign-ins are disabled for security compliance.',
  },
  {
    id: 'h-2',
    category: 'Deposits',
    question: 'Why does a newly created account open with a 0.00 balance?',
    answer:
      'All newly opened client accounts initialize at zero balance. After signing in, submit a deposit request in your dashboard; an administrator verifies and approves the deposit before funds are credited.',
  },
  {
    id: 'h-3',
    category: 'Wire Clearance',
    question: 'How are international wire clearance codes verified?',
    answer:
      'On the Wire Transfer screen, clicking Execute Transfer opens a responsive step-by-step verification message prompting for each active clearance code in sequence. Contact support or the administrator if a code has not been issued yet.',
  },
  {
    id: 'h-4',
    category: 'Wire Clearance',
    question: 'How do I contact an administrator for clearance codes?',
    answer:
      'Sign in to the Client Portal and open the Support / Admin Messages view to exchange direct messages with your compliance officer regarding wire clearance fees and deposit verifications.',
  },
  {
    id: 'h-5',
    category: 'FX & Cards',
    question: 'Can I change my account currency after registration?',
    answer:
      'Yes. Inside Client Portal Account Settings, select USD, EUR, JPY, or KRW to convert your entire active balance using the current exchange rate.',
  },
  {
    id: 'h-6',
    category: 'FX & Cards',
    question: 'How do I freeze a Debit, Credit, or ATM card?',
    answer:
      'Navigate to the Cards section in the Client Portal to inspect card numbers, CVV codes, daily limits, and toggle Freeze / Unfreeze status per card in real time.',
  },
];

const OFFICE_NUMBERS = [
  {
    city: 'Zurich — Global Headquarters',
    address: 'Bahnhofstrasse 45, 8001 Zurich, Switzerland',
    phone: '+41 44 555 0100',
    hours: 'Mon–Fri 07:00–20:00 CET · 24/7 Wire & Card Desk',
  },
  {
    city: 'Geneva — Private Wealth Office',
    address: 'Rue du Rhône 28, 1204 Geneva, Switzerland',
    phone: '+41 22 555 0140',
    hours: 'Mon–Fri 08:00–19:00 CET',
  },
  {
    city: 'Tokyo — Asia-Pacific Custody',
    address: 'Otemachi Financial City 1-9-7, Chiyoda-ku, Tokyo',
    phone: '+81 3 5555 0190',
    hours: 'Mon–Fri 08:30–18:30 JST',
  },
  {
    city: 'Seoul — Institutional Treasury Desk',
    address: 'Yeouido-dong 23-7, Yeongdeungpo-gu, Seoul',
    phone: '+82 2 555 0180',
    hours: 'Mon–Fri 09:00–18:30 KST',
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const HomeFooterSection: React.FC<HomeFooterSectionProps> = ({
  t,
  language = 'en',
  onOpenClientPortal,
  onOpenCreateAccount,
}) => {
  const [activeModal, setActiveModal] = useState<FooterModalId | null>(null);

  // AI Virtual Assistant state
  const [assistantMessages, setAssistantMessages] = useState<AssistantChatMessage[]>([
    INITIAL_ASSISTANT_MESSAGE,
  ]);
  const [assistantInput, setAssistantInput] = useState<string>('');
  const [assistantLoading, setAssistantLoading] = useState<boolean>(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Appointment form state
  const [apptOffice, setApptOffice] = useState<string>('Zurich Private Desk');
  const [apptTopic, setApptTopic] = useState<string>('Multi-Currency Wealth Onboarding');
  const [apptDate, setApptDate] = useState<string>('');
  const [apptName, setApptName] = useState<string>('');
  const [apptEmail, setApptEmail] = useState<string>('');
  const [apptError, setApptError] = useState<string | null>(null);
  const [apptConfirmationRef, setApptConfirmationRef] = useState<string | null>(null);

  // Help Center state
  const [helpQuery, setHelpQuery] = useState<string>('');
  const [helpCategory, setHelpCategory] = useState<'All' | HelpArticle['category']>('All');

  // Feedback form state
  const [feedbackCategory, setFeedbackCategory] = useState<string>('Client Portal Experience');
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<boolean>(false);

  // Lending calculator state
  const [loanPrincipalInput, setLoanPrincipalInput] = useState<string>('150000');
  const [loanTermMonths, setLoanTermMonths] = useState<number>(36);

  useEffect(() => {
    if (!activeModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal]);

  useEffect(() => {
    if (activeModal === 'virtual-assistant') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeModal, assistantMessages, assistantLoading]);

  const sendAssistantMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || assistantLoading) return;

    const userMsg: AssistantChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const priorTurns = assistantMessages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, content: m.content }));

    setAssistantMessages((prev) => [...prev, userMsg]);
    setAssistantInput('');
    setAssistantError(null);
    setAssistantLoading(true);

    try {
      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: priorTurns,
          language,
        }),
      });
      const rawText = await response.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { reply?: string; error?: string }) : {};
      } catch {
        data = {};
      }
      if (!response.ok || !data.reply) {
        setAssistantError(
          data.error || 'The AI Virtual Assistant could not complete that request. Please try again.'
        );
      } else {
        const replyMsg: AssistantChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply,
        };
        setAssistantMessages((prev) => [...prev, replyMsg]);
      }
    } catch {
      setAssistantError(
        'Unable to reach the UBS-PROFORT AI Virtual Assistant right now. Please try again.'
      );
    } finally {
      setAssistantLoading(false);
    }
  };

  const filteredHelpArticles = useMemo(() => {
    const q = helpQuery.trim().toLowerCase();
    return HELP_ARTICLES.filter((article) => {
      const categoryMatch = helpCategory === 'All' || article.category === helpCategory;
      const queryMatch =
        !q ||
        article.question.toLowerCase().includes(q) ||
        article.answer.toLowerCase().includes(q) ||
        article.category.toLowerCase().includes(q);
      return categoryMatch && queryMatch;
    });
  }, [helpCategory, helpQuery]);

  const numericPrincipal = Math.max(0, Number.parseFloat(loanPrincipalInput) || 0);
  const loanSummary = useMemo(
    () => calculateMonthlyLoanPayment(numericPrincipal, 5.25, loanTermMonths),
    [numericPrincipal, loanTermMonths]
  );

  const openModal = (id: FooterModalId) => {
    setApptError(null);
    setFeedbackError(null);
    setActiveModal(id);
  };

  const scrollToSection = (sectionId: string) => {
    setActiveModal(null);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubmitAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!apptName.trim() || apptName.trim().length < 2) {
      setApptError('Please enter your full name.');
      return;
    }
    if (!EMAIL_PATTERN.test(apptEmail.trim())) {
      setApptError('Please provide a valid email address for confirmation.');
      return;
    }
    if (!apptDate) {
      setApptError('Please select a preferred consultation date.');
      return;
    }
    setApptError(null);
    const ref = `UBS-APT-${Math.floor(100000 + Math.random() * 899999)}`;
    setApptConfirmationRef(ref);
  };

  const handleSubmitFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (feedbackMessage.trim().length < 8) {
      setFeedbackError('Please share at least a brief comment so our team can review your feedback.');
      return;
    }
    setFeedbackError(null);
    setFeedbackSubmitted(true);
  };

  const modalMeta: Record<FooterModalId, { title: string; subtitle: string }> = {
    'call-us': {
      title: 'Call Us',
      subtitle: 'Direct regional telephone access to UBS-PROFORT private banking and compliance desks.',
    },
    'virtual-assistant': {
      title: 'UBS-PROFORT AI Virtual Assistant',
      subtitle: 'Ask questions about private accounts, deposits, live FX rates, cards, lending, or transfers.',
    },
    'book-appointment': {
      title: 'Book an Appointment',
      subtitle: 'Schedule a private consultation with a Zurich, Geneva, Tokyo, or Seoul relationship advisor.',
    },
    'help-center': {
      title: 'UBS-PROFORT Help Center',
      subtitle: 'Search account registration, deposit verification, wire clearance codes, and card controls.',
    },
    'give-feedback': {
      title: 'Give Feedback',
      subtitle: 'Help us improve client onboarding, support responsiveness, and digital banking tools.',
    },
    'checking-savings': {
      title: 'Checking & Savings',
      subtitle: 'Private multi-currency checking, savings, corporate treasury, and escrow structures.',
    },
    'credit-cards': {
      title: 'Credit Cards & Card Program',
      subtitle: 'Dedicated Debit, Credit, and ATM card credentials provisioned upon account activation.',
    },
    lending: {
      title: 'Private Lending',
      subtitle: 'Structured fixed-rate liquidity facilities at 5.25% APR for qualified account holders.',
    },
    privacy: {
      title: 'Privacy',
      subtitle: 'Swiss and international banking confidentiality standards protecting client identity and ledger records.',
    },
    terms: {
      title: 'Terms of Use',
      subtitle: 'Governing rules for registered Client Portal access, deposits, and international wire clearance.',
    },
    security: {
      title: 'Security',
      subtitle: 'Multi-stage wire clearance verification, salted password authentication, and audit logging.',
    },
    about: {
      title: 'About Us',
      subtitle: 'UBS-PROFORT institutional private banking spanning Switzerland and Asia-Pacific financial hubs.',
    },
    accessibility: {
      title: 'Accessibility',
      subtitle: 'Commitment to clear contrast, keyboard navigation, and multilingual accessibility across all devices.',
    },
    careers: {
      title: 'Careers',
      subtitle: 'Advisory, treasury engineering, and compliance analyst roles across our regional offices.',
    },
    'site-map': {
      title: 'Site Map',
      subtitle: 'Complete directory of UBS-PROFORT sections, services, client onboarding, and support channels.',
    },
  };

  return (
    <>
      <footer
        id="contact-directory"
        className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 transition-colors"
      >
        <div className="mx-auto max-w-7xl px-6 pt-14 pb-20">
          <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand Column */}
            <div className="lg:col-span-4 space-y-4">
              <a
                href="#overview"
                className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white"
              >
                <img
                  src="/assets/aistudio/ubs-bank-logo-glossy-rounded-square-icon-free-png_4d8fb573.png"
                  alt="UBS-PROFORT Logo"
                  className="h-8 w-8 rounded-lg object-contain shrink-0"
                />
                <span>{t.brand}</span>
              </a>
              <p className="max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {t.footerSummary}
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenCreateAccount}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
                >
                  {t.createAccountBtn}
                </button>
                <button
                  type="button"
                  onClick={onOpenClientPortal}
                  className="inline-flex items-center justify-center rounded-lg bg-slate-900 dark:bg-amber-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[40px]"
                >
                  {t.clientPortal}
                </button>
              </div>
            </div>

            {/* Contact Us Column */}
            <div className="lg:col-span-3">
              <h3 className="font-display text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                Contact Us
              </h3>
              <ul className="mt-3 space-y-1 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('call-us')}
                    className="inline-flex items-center gap-2 py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span>Call us</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('virtual-assistant')}
                    className="inline-flex items-center gap-2 py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span>Ask our virtual assistant</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('book-appointment')}
                    className="inline-flex items-center gap-2 py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span>Book an appointment</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('help-center')}
                    className="inline-flex items-center gap-2 py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    <HelpCircle className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span>Ask the UBS-PROFORT Help Center</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('give-feedback')}
                    className="inline-flex items-center gap-2 py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <span>Give feedback</span>
                  </button>
                </li>
              </ul>
            </div>

            {/* Banking Products & Portal Column */}
            <div className="lg:col-span-2">
              <h3 className="font-display text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                Banking Services
              </h3>
              <ul className="mt-3 space-y-1 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('checking-savings')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Checking &amp; Savings
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('credit-cards')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Credit Cards
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('lending')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Lending
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenClientPortal}
                    className="inline-flex items-center gap-1.5 py-1.5 text-left font-medium text-slate-900 dark:text-amber-400 hover:underline transition-colors min-h-[40px]"
                  >
                    <span>Manage Your Account</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </li>
              </ul>
            </div>

            {/* Institutional & Governance Column */}
            <div className="lg:col-span-3">
              <h3 className="font-display text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                Governance &amp; Information
              </h3>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('privacy')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Privacy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('terms')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Terms of Use
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('security')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Security
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('about')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    About Us
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('accessibility')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Accessibility
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('careers')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Careers
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openModal('site-map')}
                    className="inline-flex items-center py-1.5 text-left text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-amber-300 transition-colors min-h-[40px]"
                  >
                    Site Map
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Quiet Legal Bottom Bar */}
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 pt-6 text-xs text-slate-500 dark:text-slate-400">
            <div>{t.footerPortal}</div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => openModal('privacy')}
                className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => openModal('terms')}
                className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
              >
                Terms of Use
              </button>
              <button
                type="button"
                onClick={() => openModal('security')}
                className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
              >
                Security
              </button>
              <button
                type="button"
                onClick={() => openModal('site-map')}
                className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
              >
                Site Map
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Interactive Modal Overlay */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setActiveModal(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="footer-modal-title"
            className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-6 py-5 backdrop-blur-sm">
              <div>
                <h2
                  id="footer-modal-title"
                  className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white"
                >
                  {modalMeta[activeModal].title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {modalMeta[activeModal].subtitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setActiveModal(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              {activeModal === 'call-us' && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {OFFICE_NUMBERS.map((office) => (
                      <div
                        key={office.city}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {office.city}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {office.address}
                        </div>
                        <a
                          href={`tel:${office.phone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-slate-900 dark:text-amber-400 hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          <span>{office.phone}</span>
                        </a>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {office.hours}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      Registered clients can also send encrypted messages directly to our compliance desk inside the Client Portal.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenClientPortal();
                      }}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[40px]"
                    >
                      Open Client Portal
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'virtual-assistant' && (
                <div className="flex flex-col gap-4">
                  {/* Quick Starter Questions */}
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PROMPTS.map((promptText) => (
                      <button
                        key={promptText}
                        type="button"
                        disabled={assistantLoading}
                        onClick={() => void sendAssistantMessage(promptText)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 px-3 py-1.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                      >
                        {promptText}
                      </button>
                    ))}
                  </div>

                  {/* Conversation Transcript */}
                  <div className="max-h-72 overflow-y-auto space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    {assistantMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 font-medium'
                              : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {msg.content}
                        </div>
                      </div>
                    ))}
                    {assistantLoading && (
                      <div className="flex justify-start">
                        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-500 dark:text-slate-300">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                          <span>UBS-PROFORT AI is thinking...</span>
                        </div>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {assistantError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                    >
                      {assistantError}
                    </div>
                  )}

                  {/* Message Input Form */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendAssistantMessage(assistantInput);
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={assistantInput}
                      onChange={(e) => setAssistantInput(e.target.value)}
                      placeholder="Ask the UBS-PROFORT AI Virtual Assistant..."
                      aria-label="Ask the UBS-PROFORT AI Virtual Assistant"
                      maxLength={1500}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400 min-h-[44px]"
                    />
                    <button
                      type="submit"
                      disabled={assistantLoading || !assistantInput.trim()}
                      aria-label="Send message"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors disabled:opacity-50 min-h-[44px] shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Send</span>
                    </button>
                  </form>

                  {/* Quick Portal Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenCreateAccount();
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[36px]"
                      >
                        {t.createAccountBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenClientPortal();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 min-h-[36px]"
                      >
                        <span>{t.clientPortal}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {assistantMessages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssistantMessages([INITIAL_ASSISTANT_MESSAGE]);
                          setAssistantError(null);
                        }}
                        className="text-xs text-slate-500 dark:text-slate-400 hover:underline"
                      >
                        New conversation
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activeModal === 'book-appointment' && (
                <div>
                  {apptConfirmationRef ? (
                    <div className="rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 p-5 space-y-3">
                      <div className="flex items-center gap-2 font-display text-base font-semibold text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="h-5 w-5 shrink-0" />
                        <span>Consultation Request Confirmed</span>
                      </div>
                      <p className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
                        Reference <span className="font-mono font-semibold">{apptConfirmationRef}</span> registered for{' '}
                        <strong>{apptName}</strong> ({apptEmail}) at <strong>{apptOffice}</strong> on{' '}
                        <strong>{apptDate}</strong> regarding <strong>{apptTopic}</strong>.
                      </p>
                      <div className="flex flex-wrap gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setApptConfirmationRef(null);
                            setApptName('');
                            setApptEmail('');
                            setApptDate('');
                          }}
                          className="rounded-lg border border-emerald-700/30 dark:border-emerald-500/40 px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 min-h-[40px]"
                        >
                          Schedule Another Appointment
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveModal(null)}
                          className="rounded-lg bg-slate-900 dark:bg-amber-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px]"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitAppointment} className="space-y-4">
                      {apptError && (
                        <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                          {apptError}
                        </div>
                      )}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            Regional Desk
                          </label>
                          <select
                            value={apptOffice}
                            onChange={(e) => setApptOffice(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                          >
                            <option value="Zurich Private Desk">Zurich Private Desk</option>
                            <option value="Geneva Wealth Office">Geneva Wealth Office</option>
                            <option value="Tokyo Asia-Pacific Custody">Tokyo Asia-Pacific Custody</option>
                            <option value="Seoul Treasury Desk">Seoul Treasury Desk</option>
                            <option value="Virtual Encrypted Advisory">Virtual Encrypted Advisory</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            Advisory Topic
                          </label>
                          <select
                            value={apptTopic}
                            onChange={(e) => setApptTopic(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                          >
                            <option value="Multi-Currency Wealth Onboarding">Multi-Currency Wealth Onboarding</option>
                            <option value="Corporate Treasury & Escrow">Corporate Treasury &amp; Escrow</option>
                            <option value="Wire Clearance & Compliance">Wire Clearance &amp; Compliance</option>
                            <option value="Private Lending & Credit Lines">Private Lending &amp; Credit Lines</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            Full Name
                          </label>
                          <input
                            type="text"
                            value={apptName}
                            onChange={(e) => setApptName(e.target.value)}
                            placeholder="Elena Vance"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            Email Address
                          </label>
                          <input
                            type="email"
                            value={apptEmail}
                            onChange={(e) => setApptEmail(e.target.value)}
                            placeholder="client@example.com"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                            Preferred Date
                          </label>
                          <input
                            type="date"
                            value={apptDate}
                            onChange={(e) => setApptDate(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[42px]"
                        >
                          Confirm Appointment Request
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {activeModal === 'help-center' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={helpQuery}
                        onChange={(e) => setHelpQuery(e.target.value)}
                        placeholder="Search wire clearance, deposit verification, currency..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                      />
                    </div>
                    <select
                      value={helpCategory}
                      onChange={(e) => setHelpCategory(e.target.value as 'All' | HelpArticle['category'])}
                      aria-label="Filter help category"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                    >
                      <option value="All">All Topics</option>
                      <option value="Accounts">Accounts</option>
                      <option value="Deposits">Deposits</option>
                      <option value="Wire Clearance">Wire Clearance</option>
                      <option value="FX & Cards">FX &amp; Cards</option>
                    </select>
                  </div>

                  <div className="space-y-3">
                    {filteredHelpArticles.length === 0 ? (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                        No articles matched your search. Try searching for &ldquo;wire clearance&rdquo;, &ldquo;deposit&rdquo;, or &ldquo;currency&rdquo;.
                      </div>
                    ) : (
                      filteredHelpArticles.map((article) => (
                        <div
                          key={article.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                            {article.category}
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {article.question}
                          </div>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {article.answer}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {activeModal === 'give-feedback' && (
                <div>
                  {feedbackSubmitted ? (
                    <div className="rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 p-5 space-y-3">
                      <div className="flex items-center gap-2 font-display text-base font-semibold text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="h-5 w-5 shrink-0" />
                        <span>Thank You for Your Feedback</span>
                      </div>
                      <p className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
                        Your {feedbackRating}/5 rating on <strong>{feedbackCategory}</strong> has been recorded for our client service quality review.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setFeedbackSubmitted(false);
                          setFeedbackMessage('');
                        }}
                        className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px]"
                      >
                        Submit Additional Feedback
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitFeedback} className="space-y-4">
                      {feedbackError && (
                        <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                          {feedbackError}
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                          Service Area
                        </label>
                        <select
                          value={feedbackCategory}
                          onChange={(e) => setFeedbackCategory(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                        >
                          <option value="Client Portal Experience">Client Portal Experience</option>
                          <option value="Deposit & Compliance Support">Deposit &amp; Compliance Support</option>
                          <option value="International Wire Transfers">International Wire Transfers</option>
                          <option value="Currency Conversion & FX Desk">Currency Conversion &amp; FX Desk</option>
                        </select>
                      </div>
                      <div>
                        <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                          Experience Rating
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {[1, 2, 3, 4, 5].map((rating) => (
                            <button
                              key={rating}
                              type="button"
                              onClick={() => setFeedbackRating(rating)}
                              className={`rounded-lg border px-4 py-2 text-xs font-semibold transition-colors min-h-[42px] ${
                                feedbackRating === rating
                                  ? 'border-slate-900 bg-slate-900 text-white dark:border-amber-400 dark:bg-amber-400 dark:text-slate-950'
                                  : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {rating} / 5
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                          Comments
                        </label>
                        <textarea
                          rows={4}
                          value={feedbackMessage}
                          onChange={(e) => setFeedbackMessage(e.target.value)}
                          placeholder="Share how our banking or advisory desk can serve you better..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="rounded-lg bg-slate-900 dark:bg-amber-400 px-5 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[42px]"
                        >
                          Submit Feedback
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {activeModal === 'checking-savings' && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <Landmark className="h-4 w-4 text-amber-500" />
                        <span>Private Checking</span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        Everyday private liquidity with IBAN routing, instant internal settlements, and compliance-verified international wires.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <Globe className="h-4 w-4 text-amber-500" />
                        <span>Multi-Currency Savings</span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        Single active account currency chosen from USD, EUR, JPY, or KRW with live FX conversion inside Account Settings.
                      </p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    All newly registered accounts initialize at a zero opening balance and are funded once an administrator verifies your submitted deposit.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenCreateAccount();
                      }}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[42px]"
                    >
                      Open Checking or Savings Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenClientPortal();
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-white min-h-[42px]"
                    >
                      Manage Your Account
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'credit-cards' && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      { name: 'Private Debit', limit: '$10,000 / day', detail: 'Direct balance settlement with instant lock control.' },
                      { name: 'Signature Credit', limit: '$25,000 / day', detail: 'Global travel & corporate procurement settlement.' },
                      { name: 'Global ATM Card', limit: '$5,000 / day', detail: 'Worldwide multi-currency cash access.' },
                    ].map((card) => (
                      <div
                        key={card.name}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5"
                      >
                        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                          <CreditCard className="h-4 w-4 text-amber-500" />
                          <span>{card.name}</span>
                        </div>
                        <div className="font-mono text-xs text-amber-600 dark:text-amber-400">
                          {card.limit}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {card.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Registered account holders view full card numbers, expiry dates, and front-facing CVV codes inside the Cards section of the Client Portal, with one-click freeze protection.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenClientPortal();
                      }}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[42px]"
                    >
                      View Cards in Client Portal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenCreateAccount();
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-white min-h-[42px]"
                    >
                      Create Account
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'lending' && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                        Facility Principal (USD)
                      </label>
                      <input
                        type="number"
                        min="1000"
                        step="1000"
                        value={loanPrincipalInput}
                        onChange={(e) => setLoanPrincipalInput(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm text-slate-900 dark:text-white min-h-[42px]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                        Repayment Term (5.25% Fixed APR)
                      </label>
                      <select
                        value={loanTermMonths}
                        onChange={(e) => setLoanTermMonths(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white min-h-[42px]"
                      >
                        <option value={12}>12 Months</option>
                        <option value={24}>24 Months</option>
                        <option value={36}>36 Months</option>
                        <option value={48}>48 Months</option>
                        <option value={60}>60 Months</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Est. Monthly Payment</div>
                      <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-amber-400">
                        {formatMoney(loanSummary.monthlyPayment, 'USD')}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Total Interest</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white">
                        {formatMoney(loanSummary.totalInterest, 'USD')}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Total Repayment</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white">
                        {formatMoney(loanSummary.totalRepayment, 'USD')}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Registered clients can submit formal credit facility applications inside the Loans tab.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenClientPortal();
                      }}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[42px]"
                    >
                      Apply in Client Portal
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'privacy' && (
                <div className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    UBS-PROFORT processes client identity profiles, residential verification fields, transaction ledgers, and compliance verification records strictly for authorized private banking custody and regulatory screening.
                  </p>
                  <p>
                    Client Portal authentication is restricted exclusively to registered account holders using salted cryptographic password hashes. No third-party social login tokens or unverified guest sessions are permitted.
                  </p>
                  <p>
                    Account holders may update contact metadata or request an administrative review directly via the Support / Admin messaging desk inside the Client Portal.
                  </p>
                </div>
              )}

              {activeModal === 'terms' && (
                <div className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    1. <strong>Account Activation &amp; Deposits:</strong> New profiles initialize at zero balance. Incoming deposits require administrative review and verification before settlement funds become available for transfer.
                  </p>
                  <p>
                    2. <strong>Sequential Wire Clearance:</strong> All external wire transfers require active paid compliance clearance verified step-by-step during transfer execution.
                  </p>
                  <p>
                    3. <strong>Single-Currency Custody:</strong> Each account maintains one active currency (USD, EUR, JPY, or KRW), convertible on demand using published live reference rates.
                  </p>
                </div>
              )}

              {activeModal === 'security' && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <ShieldCheck className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      <p>
                        Every outbound wire execution enforces server-verified sequential compliance checks, paired with per-user salted password authentication, instant card freeze controls, and auditable admin-verified deposits.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onOpenClientPortal();
                      }}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px]"
                    >
                      Enter Client Portal
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'about' && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <Building2 className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      <p>
                        UBS-PROFORT Private Bank combines Swiss private custody governance with real-time international treasury corridors across Zurich, Geneva, Tokyo, and Seoul.
                      </p>
                      <p>
                        Our executive advisory teams deliver dedicated deposit verification, structured lending, card custody, and transparent multi-currency conversion in USD, EUR, JPY, and KRW.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => scrollToSection('leadership')}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-white min-h-[40px]"
                    >
                      View Leadership &amp; Regional Desks
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal('book-appointment')}
                      className="rounded-lg bg-slate-900 dark:bg-amber-400 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 min-h-[40px]"
                    >
                      Book an Appointment
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'accessibility' && (
                <div className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    UBS-PROFORT is designed for clear visual contrast in both dark and light modes, keyboard-accessible dialog navigation (`Escape` key and focusable controls), legible tabular financial numerals, and 9-language translation support.
                  </p>
                  <p>
                    If you require assistive consultation or accessible account documentation formats, contact our Zurich Accessibility Desk on <span className="font-mono">+41 44 555 0100</span> or book an advisory appointment.
                  </p>
                </div>
              )}

              {activeModal === 'careers' && (
                <div className="space-y-3">
                  {[
                    {
                      role: 'Senior Private Wealth Advisor',
                      location: 'Zurich · Full-Time',
                      team: 'Cross-Border Private Banking',
                    },
                    {
                      role: 'AML & Wire Clearance Compliance Specialist',
                      location: 'Geneva · Full-Time',
                      team: 'Treasury Clearance & Risk',
                    },
                    {
                      role: 'Asia-Pacific FX & Liquidity Strategist',
                      location: 'Tokyo / Seoul · Full-Time',
                      team: 'Institutional Markets',
                    },
                  ].map((job) => (
                    <div
                      key={job.role}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{job.role}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {job.team} · {job.location}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setApptTopic('Multi-Currency Wealth Onboarding');
                          openModal('book-appointment');
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
                      >
                        Request Interview
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeModal === 'site-map' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                      <Map className="h-4 w-4 text-amber-500" />
                      <span>Homepage Sections</span>
                    </div>
                    <div className="flex flex-col items-start gap-1 text-xs">
                      <button type="button" onClick={() => scrollToSection('overview')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Overview &amp; Private Banking
                      </button>
                      <button type="button" onClick={() => scrollToSection('currencies')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Live Multi-Currency Exchange
                      </button>
                      <button type="button" onClick={() => scrollToSection('capabilities')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Capabilities, Cards &amp; Treasury
                      </button>
                      <button type="button" onClick={() => scrollToSection('leadership')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Leadership &amp; Advisory Desks
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Accounts, Services &amp; Support
                    </div>
                    <div className="flex flex-col items-start gap-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenCreateAccount();
                        }}
                        className="py-1 text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        Create New Account
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenClientPortal();
                        }}
                        className="py-1 text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                      >
                        Manage Your Account (Client Portal)
                      </button>
                      <button type="button" onClick={() => openModal('checking-savings')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Checking &amp; Savings
                      </button>
                      <button type="button" onClick={() => openModal('credit-cards')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Credit Cards
                      </button>
                      <button type="button" onClick={() => openModal('lending')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        Lending Calculator
                      </button>
                      <button type="button" onClick={() => openModal('help-center')} className="py-1 text-slate-600 dark:text-slate-300 hover:underline">
                        UBS-PROFORT Help Center
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating AI Virtual Assistant Launcher */}
      {!activeModal && (
        <button
          type="button"
          onClick={() => openModal('virtual-assistant')}
          aria-label="Open UBS-PROFORT AI Virtual Assistant"
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-xl border border-slate-200/20 bg-slate-900 dark:bg-amber-400 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-950 shadow-lg hover:bg-slate-800 dark:hover:bg-amber-300 transition-colors min-h-[44px]"
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>AI Virtual Assistant</span>
        </button>
      )}
    </>
  );
};
