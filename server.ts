import express from 'express';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  requireAdminSession,
  requireAuth,
  requireUserSession,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  adminAdjustUserBalance,
  adminChargeComplianceCodes,
  adminConfirmCompliancePayment,
  adminCreateUserAccount,
  adminIssueComplianceCode,
  adminProcessLoan,
  adminProcessPendingTransaction,
  adminReplySupportMessage,
  adminSendMessage,
  adminUpdateComplianceFlags,
  adminUpdateUserStatus,
  authenticateClientUser,
  createDepositOrWithdrawalRequest,
  createInvestmentPosition,
  createLoanApplication,
  createSupportTicket,
  executeUserTransfer,
  getAdminOverviewData,
  getUserById,
  getUserDashboardData,
  payUserBill,
  redeemInvestmentPosition,
  registerUserAccount,
  submitCompliancePayment,
  switchUserCurrency,
  toggleUserCardStatus,
  updateUserPreferences,
  updateUserProfile,
  verifyAdminLogin,
  verifyUserClearanceCode,
} from './src/db/bankingRepo.ts';
import {
  ACCOUNT_TYPES,
  DEFAULT_RATES,
  validateNewAccountInput,
  validateProfileImageDataUrl,
} from './src/utils/bankingEngine.ts';
import { signSessionToken } from './src/utils/passwordAuth.ts';
import {
  generateAssistantReply,
  type AssistantChatTurn,
} from './src/utils/geminiAssistant.ts';
import type {
  AccountType,
  ComplianceChargeSpec,
  ComplianceCodeType,
  CompliancePaymentStatus,
  CreateAccountPayload,
  CurrencyCode,
  ExchangeRateData,
  LanguageCode,
  UserStatus,
} from './src/types/banking.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '4mb' }));

// Cached live FX rates (5-minute TTL)
let cachedRates: ExchangeRateData | null = null;
let lastFetchedAt = 0;

async function fetchLiveRates(): Promise<ExchangeRateData> {
  const now = Date.now();
  if (cachedRates && now - lastFetchedAt < 5 * 60 * 1000) {
    return cachedRates;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (resp.ok) {
      const json = (await resp.json()) as {
        rates?: Record<string, number>;
        time_last_update_utc?: string;
      };
      if (json.rates?.EUR && json.rates?.JPY && json.rates?.KRW) {
        cachedRates = {
          base: 'USD',
          rates: {
            USD: 1,
            EUR: Number(json.rates.EUR.toFixed(4)),
            JPY: Number(json.rates.JPY.toFixed(2)),
            KRW: Number(json.rates.KRW.toFixed(2)),
          },
          source: 'Global FX Spot Feed',
          updatedAt: json.time_last_update_utc || new Date().toISOString(),
        };
        lastFetchedAt = now;
        return cachedRates;
      }
    }
  } catch {
    // Fallback to cached or reference rates
  }

  return (
    cachedRates || {
      base: 'USD',
      rates: DEFAULT_RATES,
      source: 'Reference Market Desk',
      updatedAt: new Date().toISOString(),
    }
  );
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'UBS-PROFORT' });
});

app.get('/api/rates', async (_req, res) => {
  const data = await fetchLiveRates();
  res.json(data);
});

app.post('/api/assistant/chat', async (req, res) => {
  try {
    const { message, history, language } = req.body as {
      message?: string;
      history?: AssistantChatTurn[];
      language?: string;
    };
    const result = await generateAssistantReply({
      message: typeof message === 'string' ? message : '',
      history,
      language: typeof language === 'string' ? language : undefined,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json({ reply: result.reply });
  } catch (error) {
    console.error('POST /api/assistant/chat failed:', error);
    res.status(500).json({ error: 'Unable to process AI assistant request.' });
  }
});

// One-time identity migration: validate the submitted password against the legacy scrypt hash,
 // then create a Supabase Auth identity. Only verified profile fields are copied; legacy
 // balances, cards, transactions, loans, investments, and fee records are never imported.
const legacyMigrationAttempts = new Map<string, { count: number; resetAt: number }>();
app.post('/api/auth/migrate-legacy', async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const current = legacyMigrationAttempts.get(ip);
  if (current && current.resetAt > now && current.count >= 5) {
    return res.status(429).json({ error: 'Too many migration attempts. Please try again later.' });
  }
  if (!current || current.resetAt <= now) legacyMigrationAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  else current.count += 1;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password || email.length > 320 || password.length > 256) {
    return res.status(400).json({ error: 'Enter your existing email address and password.' });
  }

  try {
    const legacy = await authenticateClientUser(email, password);
    if (!legacy.ok) return res.status(401).json({ error: 'The existing account credentials could not be verified.' });
    const oldUser = legacy.user;
    if (oldUser.status !== 'active') return res.status(403).json({ error: 'This legacy account is not active. Contact support.' });

    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return res.status(503).json({ error: 'Secure account migration is not configured on the server yet.' });
    }
    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const metadata = {
      full_name: oldUser.fullName,
      phone: oldUser.phone,
      county: oldUser.county,
      country: oldUser.country,
      home_address: oldUser.homeAddress,
      city: oldUser.city,
      state: oldUser.state,
      postal_code: oldUser.postalCode,
      date_of_birth: oldUser.dateOfBirth,
      occupation: oldUser.occupation,
      account_type: oldUser.accountType,
      preferred_currency: oldUser.preferredCurrency,
      preferred_language: oldUser.preferredLanguage,
    };
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: metadata,
    });
    let authUser = created.user;
    if (createError) {
      const { data: existingSignIn } = await adminClient.auth.signInWithPassword({ email, password });
      if (existingSignIn.user) {
        authUser = existingSignIn.user;
      } else {
        return res.status(409).json({ error: 'This email already has a Supabase account. Try signing in directly or use account recovery.' });
      }
    }
    if (!authUser) return res.status(500).json({ error: 'Supabase did not return the migrated customer identity.' });

    const { error: profileError } = await adminClient.from('profiles').upsert({
      id: authUser.id,
      full_name: oldUser.fullName || '',
      phone: oldUser.phone,
      county: oldUser.county,
      country: oldUser.country,
      home_address: oldUser.homeAddress,
      city: oldUser.city,
      state: oldUser.state,
      postal_code: oldUser.postalCode,
      date_of_birth: oldUser.dateOfBirth,
      occupation: oldUser.occupation,
      account_type: oldUser.accountType,
      preferred_currency: oldUser.preferredCurrency,
      preferred_language: oldUser.preferredLanguage,
    }, { onConflict: 'id' });
    if (profileError) {
      console.error('Legacy customer profile migration failed:', profileError.message);
      return res.status(202).json({ ok: true, profilePending: true, message: 'Your identity was migrated. Sign in to complete profile synchronization.' });
    }
    return res.json({ ok: true, migrated: true });
  } catch (error) {
    console.error('Legacy customer migration failed:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ error: 'The existing account could not be migrated. Please try again later.' });
  }
});

// Only health, FX-rate, assistant, and verified one-time identity migration endpoints remain on the legacy server.
// All customer records now go directly through Supabase Auth + RLS; legacy banking/admin APIs are disabled.
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/rates' || req.path === '/assistant/chat' || req.path === '/auth/migrate-legacy') return next();
  return res.status(410).json({ error: 'This legacy endpoint has been retired.' });
});

function isValidCurrency(val: unknown): val is CurrencyCode {
  return val === 'USD' || val === 'EUR' || val === 'JPY' || val === 'KRW';
}

function isValidLanguage(val: unknown): val is LanguageCode {
  return (
    val === 'en' ||
    val === 'es' ||
    val === 'it' ||
    val === 'pt' ||
    val === 'nl' ||
    val === 'fr' ||
    val === 'ja' ||
    val === 'ko' ||
    val === 'zh'
  );
}

function isValidCodeType(val: unknown): val is ComplianceCodeType {
  return val === 'COT' || val === 'TAX' || val === 'IMF';
}

async function resolveAuthenticatedClient(req: AuthRequest) {
  const userId = req.user?.userId;
  if (typeof userId !== 'number') {
    throw new Error('Missing client identity');
  }
  const user = await getUserById(userId);
  if (!user) {
    throw new Error('Client account not found');
  }
  return user;
}

// Legacy customer login, registration, admin login, and public admin-claim routes retired. Supabase Auth + RLS now own customer access.

// --- REGISTERED CLIENT PORTAL ROUTES ---

app.get('/api/me', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json(dashboard);
  } catch (error: unknown) {
    console.error('GET /api/me failed:', error);
    res.status(500).json({ error: 'Unable to load account dashboard.' });
  }
});

app.post('/api/me/switch-currency', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { targetCurrency } = req.body as { targetCurrency?: CurrencyCode };
    if (!isValidCurrency(targetCurrency)) {
      return res.status(400).json({ error: 'Please select a valid target currency.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await switchUserCurrency(dbUser.id, targetCurrency, ratesData.rates);
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({
      user: result.user,
      fromCurrency: result.fromCurrency,
      toCurrency: result.toCurrency,
      convertedAmount: result.convertedAmount,
      rate: result.rate,
      dashboard,
    });
  } catch (error) {
    console.error('POST /api/me/switch-currency failed:', error);
    res.status(500).json({ error: 'Failed to convert account currency.' });
  }
});

app.patch('/api/me/preferences', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { preferredCurrency, preferredLanguage } = req.body as {
      preferredCurrency?: CurrencyCode;
      preferredLanguage?: LanguageCode;
    };
    const ratesData = await fetchLiveRates();
    const updated = await updateUserPreferences(
      dbUser.id,
      isValidCurrency(preferredCurrency) ? preferredCurrency : undefined,
      isValidLanguage(preferredLanguage) ? preferredLanguage : undefined,
      ratesData.rates
    );
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ user: updated, dashboard });
  } catch (error) {
    console.error('PATCH /api/me/preferences failed:', error);
    res.status(500).json({ error: 'Failed to save preferences.' });
  }
});

app.patch('/api/me/profile', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const {
      fullName,
      phone,
      county,
      country,
      homeAddress,
      city,
      state,
      postalCode,
      dateOfBirth,
      occupation,
      accountType,
      preferredCurrency,
      preferredLanguage,
      profileImage,
    } = req.body as {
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
    };

    if (typeof fullName === 'string' && !fullName.trim()) {
      return res.status(400).json({ error: 'Full name cannot be empty.' });
    }
    if (typeof fullName === 'string' && fullName.trim().length > 120) {
      return res.status(400).json({ error: 'Full name is too long.' });
    }
    if (typeof phone === 'string' && phone.trim().length > 40) {
      return res.status(400).json({ error: 'Phone number is too long.' });
    }
    if (typeof homeAddress === 'string' && homeAddress.trim().length > 200) {
      return res.status(400).json({ error: 'Home address is too long.' });
    }

    if (profileImage !== undefined) {
      const imgCheck = validateProfileImageDataUrl(profileImage);
      if (!imgCheck.valid) {
        return res.status(400).json({ error: imgCheck.error });
      }
    }

    const ratesData = await fetchLiveRates();
    const updated = await updateUserProfile(
      dbUser.id,
      {
        fullName,
        phone,
        county,
        country,
        homeAddress,
        city,
        state,
        postalCode,
        dateOfBirth,
        occupation,
        accountType: accountType && ACCOUNT_TYPES.includes(accountType) ? accountType : undefined,
        preferredCurrency: isValidCurrency(preferredCurrency) ? preferredCurrency : undefined,
        preferredLanguage: isValidLanguage(preferredLanguage) ? preferredLanguage : undefined,
        profileImage,
      },
      ratesData.rates
    );
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ user: updated, dashboard });
  } catch (error) {
    console.error('PATCH /api/me/profile failed:', error);
    res.status(500).json({ error: 'Failed to update account settings.' });
  }
});

app.post(
  '/api/transfers/verify-clearance',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const { codeType, codeValue } = req.body as {
        codeType?: ComplianceCodeType;
        codeValue?: string;
      };
      if (!isValidCodeType(codeType)) {
        return res.status(400).json({ error: 'Valid clearance code type (COT, TAX, IMF) is required.' });
      }
      const result = await verifyUserClearanceCode(dbUser.id, codeType, codeValue || '');
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      res.json({ ok: true, codeType });
    } catch (error) {
      console.error('POST /api/transfers/verify-clearance failed:', error);
      res.status(500).json({ error: 'Failed to verify clearance code.' });
    }
  }
);

app.post('/api/transfers/wire', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { currency, amount, recipientName, recipientAccount, bankName, description, codes } =
      req.body as {
        currency: CurrencyCode;
        amount: number;
        recipientName: string;
        recipientAccount: string;
        bankName: string;
        description?: string;
        codes?: { TAX?: string; COT?: string; IMF?: string };
      };
    if (!isValidCurrency(currency) || !recipientName?.trim() || !recipientAccount?.trim()) {
      return res
        .status(400)
        .json({ error: 'Valid currency, recipient name, and account are required.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await executeUserTransfer(
      {
        userId: dbUser.id,
        mode: 'wire_transfer',
        currency,
        amount: Number(amount),
        recipientName: recipientName.trim(),
        recipientAccount: recipientAccount.trim(),
        bankName: bankName?.trim() || 'International Correspondent Bank',
        description: description?.trim(),
        providedCodes: codes,
      },
      ratesData.rates
    );
    if (!result.ok) {
      return res.status(400).json({
        error: result.error,
        missingCodeTypes: result.missingCodeTypes,
        nextRequiredCode: result.nextRequiredCode,
      });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ transaction: result.transaction, dashboard });
  } catch (error) {
    console.error('POST /api/transfers/wire failed:', error);
    res.status(500).json({ error: 'Wire transfer failed.' });
  }
});

app.post(
  '/api/transfers/internal',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const { currency, amount, recipientName, recipientAccount, description, codes } =
        req.body as {
          currency: CurrencyCode;
          amount: number;
          recipientName: string;
          recipientAccount: string;
          description?: string;
          codes?: { TAX?: string; COT?: string; IMF?: string };
        };
      if (!isValidCurrency(currency) || !recipientAccount?.trim()) {
        return res
          .status(400)
          .json({ error: 'Valid currency and target account number are required.' });
      }
      const ratesData = await fetchLiveRates();
      const result = await executeUserTransfer(
        {
          userId: dbUser.id,
          mode: 'internal_transfer',
          currency,
          amount: Number(amount),
          recipientName: recipientName?.trim() || 'Internal Beneficiary',
          recipientAccount: recipientAccount.trim(),
          description: description?.trim(),
          providedCodes: codes,
        },
        ratesData.rates
      );
      if (!result.ok) {
        return res.status(400).json({
          error: result.error,
          missingCodeTypes: result.missingCodeTypes,
          nextRequiredCode: result.nextRequiredCode,
        });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ transaction: result.transaction, dashboard });
    } catch (error) {
      console.error('POST /api/transfers/internal failed:', error);
      res.status(500).json({ error: 'Internal transfer failed.' });
    }
  }
);

app.post(
  '/api/transactions/request',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const { type, currency, amount, description } = req.body as {
        type: 'deposit' | 'withdrawal';
        currency: CurrencyCode;
        amount: number;
        description: string;
      };
      if ((type !== 'deposit' && type !== 'withdrawal') || !isValidCurrency(currency)) {
        return res.status(400).json({ error: 'Invalid transaction type or currency.' });
      }
      const ratesData = await fetchLiveRates();
      const result = await createDepositOrWithdrawalRequest(
        {
          userId: dbUser.id,
          type,
          currency,
          amount: Number(amount),
          description: description?.trim() || `${type} request`,
        },
        ratesData.rates
      );
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ transaction: result.transaction, dashboard });
    } catch (error) {
      console.error('POST /api/transactions/request failed:', error);
      res.status(500).json({ error: 'Failed to submit request.' });
    }
  }
);

app.post('/api/bills', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { billerName, billReference, currency, amount } = req.body as {
      billerName: string;
      billReference: string;
      currency: CurrencyCode;
      amount: number;
    };
    if (!billerName?.trim() || !billReference?.trim() || !isValidCurrency(currency)) {
      return res.status(400).json({ error: 'Biller details and valid currency are required.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await payUserBill(
      {
        userId: dbUser.id,
        billerName: billerName.trim(),
        billReference: billReference.trim(),
        currency,
        amount: Number(amount),
      },
      ratesData.rates
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ transaction: result.transaction, dashboard });
  } catch (error) {
    console.error('POST /api/bills failed:', error);
    res.status(500).json({ error: 'Bill payment failed.' });
  }
});

app.post('/api/loans', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { amount, currency, termMonths, purpose } = req.body as {
      amount: number;
      currency: CurrencyCode;
      termMonths: number;
      purpose: string;
    };
    if (
      !isValidCurrency(currency) ||
      Number(amount) <= 0 ||
      Number(termMonths) <= 0 ||
      !purpose?.trim()
    ) {
      return res
        .status(400)
        .json({ error: 'Valid loan amount, term, currency, and purpose required.' });
    }
    const result = await createLoanApplication({
      userId: dbUser.id,
      amount: Number(amount),
      currency,
      termMonths: Number(termMonths),
      purpose: purpose.trim(),
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ loan: result.loan, dashboard });
  } catch (error) {
    console.error('POST /api/loans failed:', error);
    res.status(500).json({ error: 'Loan submission failed.' });
  }
});

app.post('/api/investments', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { planName, assetClass, currency, amount, apyPercent } = req.body as {
      planName: string;
      assetClass: string;
      currency: CurrencyCode;
      amount: number;
      apyPercent: number;
    };
    if (!planName?.trim() || !assetClass?.trim() || !isValidCurrency(currency)) {
      return res.status(400).json({ error: 'Valid plan details required.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await createInvestmentPosition(
      {
        userId: dbUser.id,
        planName: planName.trim(),
        assetClass: assetClass.trim(),
        currency,
        amount: Number(amount),
        apyPercent: Number(apyPercent) || 6.5,
      },
      ratesData.rates
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ investment: result.investment, dashboard });
  } catch (error) {
    console.error('POST /api/investments failed:', error);
    res.status(500).json({ error: 'Investment allocation failed.' });
  }
});

app.post(
  '/api/investments/:id/redeem',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const invId = Number(req.params.id);
      const ratesData = await fetchLiveRates();
      const result = await redeemInvestmentPosition(dbUser.id, invId, ratesData.rates);
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ investment: result.investment, dashboard });
    } catch (error) {
      console.error('POST /api/investments/:id/redeem failed:', error);
      res.status(500).json({ error: 'Failed to redeem investment.' });
    }
  }
);

app.post(
  '/api/cards/:id/toggle',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const cardId = Number(req.params.id);
      const result = await toggleUserCardStatus(dbUser.id, cardId);
      if (!result.ok) {
        return res.status(404).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ card: result.card, dashboard });
    } catch (error) {
      console.error('POST /api/cards/:id/toggle failed:', error);
      res.status(500).json({ error: 'Failed to update card status.' });
    }
  }
);

app.post(
  '/api/compliance-codes/:id/submit-payment',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const codeId = Number(req.params.id);
      const { paymentReference } = req.body as { paymentReference?: string };
      if (
        !Number.isInteger(codeId) ||
        !paymentReference?.trim() ||
        paymentReference.trim().length > 160
      ) {
        return res.status(400).json({ error: 'Valid payment confirmation reference is required.' });
      }
      const result = await submitCompliancePayment(dbUser.id, codeId, paymentReference.trim());
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ code: result.code, dashboard });
    } catch (error) {
      console.error('POST /api/compliance-codes/:id/submit-payment failed:', error);
      res.status(500).json({ error: 'Failed to submit clearance payment reference.' });
    }
  }
);

app.post('/api/support', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { subject, message } = req.body as { subject: string; message: string };
    if (!subject?.trim() || !message?.trim()) {
      return res.status(400).json({ error: 'Subject and message are required.' });
    }
    const ticket = await createSupportTicket(dbUser.id, subject.trim(), message.trim());
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ ticket, dashboard });
  } catch (error) {
    console.error('POST /api/support failed:', error);
    res.status(500).json({ error: 'Failed to send support message.' });
  }
});

// --- ADMIN ROUTES ---

app.get('/api/admin/overview', requireAuth, requireAdminSession, async (_req, res) => {
  try {
    const overview = await getAdminOverviewData();
    res.json(overview);
  } catch (error) {
    console.error('GET /api/admin/overview failed:', error);
    res.status(500).json({ error: 'Failed to fetch admin console data.' });
  }
});

app.post('/api/admin/users', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const {
      email,
      password,
      fullName,
      phone,
      county,
      country,
      homeAddress,
      city,
      state,
      postalCode,
      dateOfBirth,
      occupation,
      accountType,
      preferredCurrency,
      preferredLanguage,
      initialBalance,
    } = req.body as {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
      county?: string;
      country?: string;
      homeAddress?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      dateOfBirth?: string;
      occupation?: string;
      accountType?: AccountType;
      preferredCurrency?: CurrencyCode;
      preferredLanguage?: LanguageCode;
      initialBalance?: number;
    };
    if (!email?.trim() || !fullName?.trim()) {
      return res.status(400).json({ error: 'Email and full name are required.' });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Client password must be at least 8 characters.' });
    }
    const result = await adminCreateUserAccount({
      email,
      password,
      fullName,
      phone,
      county,
      country,
      homeAddress,
      city,
      state,
      postalCode,
      dateOfBirth,
      occupation,
      accountType:
        accountType && ACCOUNT_TYPES.includes(accountType) ? accountType : 'Private Checking',
      preferredCurrency: isValidCurrency(preferredCurrency) ? preferredCurrency : 'USD',
      preferredLanguage: isValidLanguage(preferredLanguage) ? preferredLanguage : 'en',
      initialBalance: Number.isFinite(Number(initialBalance))
        ? Math.max(0, Number(initialBalance))
        : 0,
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const overview = await getAdminOverviewData();
    res.json({ user: result.user, overview });
  } catch (error) {
    console.error('POST /api/admin/users failed:', error);
    res.status(500).json({ error: 'Failed to create user account.' });
  }
});

app.patch('/api/admin/users/:id/status', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { status } = req.body as { status: UserStatus };
    if (status !== 'active' && status !== 'suspended' && status !== 'blocked') {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    const updated = await adminUpdateUserStatus(userId, status);
    const overview = await getAdminOverviewData();
    res.json({ user: updated, overview });
  } catch (error) {
    console.error('PATCH /api/admin/users/:id/status failed:', error);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

app.post('/api/admin/users/:id/balance', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { action, currency, amount, note } = req.body as {
      action: 'credit' | 'debit';
      currency: CurrencyCode;
      amount: number;
      note?: string;
    };
    if (
      (action !== 'credit' && action !== 'debit') ||
      !isValidCurrency(currency) ||
      Number(amount) <= 0
    ) {
      return res.status(400).json({ error: 'Valid action, currency, and positive amount required.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await adminAdjustUserBalance(
      {
        userId,
        action,
        currency,
        amount: Number(amount),
        note,
      },
      ratesData.rates
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const overview = await getAdminOverviewData();
    res.json({ user: result.user, overview });
  } catch (error) {
    console.error('POST /api/admin/users/:id/balance failed:', error);
    res.status(500).json({ error: 'Failed to update balance.' });
  }
});

app.patch(
  '/api/admin/users/:id/compliance-flags',
  requireAuth,
  requireAdminSession,
  async (req, res) => {
    try {
      const userId = Number(req.params.id);
      const { requireTaxCode, requireCotCode, requireImfCode } = req.body as {
        requireTaxCode?: boolean;
        requireCotCode?: boolean;
        requireImfCode?: boolean;
      };
      const updated = await adminUpdateComplianceFlags(userId, {
        ...(typeof requireTaxCode === 'boolean' ? { requireTaxCode } : {}),
        ...(typeof requireCotCode === 'boolean' ? { requireCotCode } : {}),
        ...(typeof requireImfCode === 'boolean' ? { requireImfCode } : {}),
      });
      const overview = await getAdminOverviewData();
      res.json({ user: updated, overview });
    } catch (error) {
      console.error('PATCH /api/admin/users/:id/compliance-flags failed:', error);
      res.status(500).json({ error: 'Failed to update compliance flags.' });
    }
  }
);

app.post(
  '/api/admin/users/:id/compliance-codes',
  requireAuth,
  requireAdminSession,
  async (req, res) => {
    try {
      const userId = Number(req.params.id);
      const {
        codeType,
        codeValue,
        feeAmount,
        feeCurrency,
        paymentStatus,
        paymentBankName,
        paymentAccountName,
        paymentAccountNumber,
        paymentRoutingInfo,
        paymentInstructions,
        note,
      } = req.body as {
        codeType: ComplianceCodeType;
        codeValue?: string;
        feeAmount?: number;
        feeCurrency?: CurrencyCode;
        paymentStatus?: CompliancePaymentStatus;
        paymentBankName?: string;
        paymentAccountName?: string;
        paymentAccountNumber?: string;
        paymentRoutingInfo?: string;
        paymentInstructions?: string;
        note?: string;
      };
      if (!isValidCodeType(codeType)) {
        return res.status(400).json({ error: 'Invalid code type.' });
      }
      const created = await adminIssueComplianceCode({
        userId,
        codeType,
        codeValue,
        feeAmount,
        feeCurrency: isValidCurrency(feeCurrency) ? feeCurrency : 'USD',
        paymentStatus: paymentStatus === 'unpaid' || paymentStatus === 'paid' ? paymentStatus : 'paid',
        paymentBankName,
        paymentAccountName,
        paymentAccountNumber,
        paymentRoutingInfo,
        paymentInstructions,
        note,
      });
      const overview = await getAdminOverviewData();
      res.json({ code: created, overview });
    } catch (error) {
      console.error('POST /api/admin/users/:id/compliance-codes failed:', error);
      res.status(500).json({ error: 'Failed to issue compliance code.' });
    }
  }
);

app.post('/api/admin/compliance-charges', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const {
      targetUserId,
      charges,
      codeTypes,
      feeAmount,
      feeCurrency,
      paymentStatus,
      paymentBankName,
      paymentAccountName,
      paymentAccountNumber,
      paymentRoutingInfo,
      paymentInstructions,
      note,
    } = req.body as {
      targetUserId: number | 'all';
      charges?: ComplianceChargeSpec[];
      codeTypes?: ComplianceCodeType[];
      feeAmount?: number;
      feeCurrency: CurrencyCode;
      paymentStatus: CompliancePaymentStatus;
      paymentBankName: string;
      paymentAccountName: string;
      paymentAccountNumber: string;
      paymentRoutingInfo?: string;
      paymentInstructions?: string;
      note?: string;
    };

    let normalizedCharges: ComplianceChargeSpec[] = [];
    if (Array.isArray(charges) && charges.length > 0) {
      normalizedCharges = charges
        .filter((c) => isValidCodeType(c?.codeType))
        .map((c) => ({
          codeType: c.codeType,
          feeAmount: Math.max(0, Number(c.feeAmount) || 0),
          note: c.note?.trim(),
        }));
    } else if (Array.isArray(codeTypes) && codeTypes.length > 0) {
      normalizedCharges = codeTypes
        .filter((t): t is ComplianceCodeType => isValidCodeType(t))
        .map((t) => ({
          codeType: t,
          feeAmount: Math.max(0, Number(feeAmount) || 0),
          note: note?.trim(),
        }));
    }

    if (
      (targetUserId !== 'all' && !Number.isInteger(Number(targetUserId))) ||
      normalizedCharges.length === 0 ||
      !isValidCurrency(feeCurrency) ||
      !paymentBankName?.trim() ||
      !paymentAccountName?.trim() ||
      !paymentAccountNumber?.trim()
    ) {
      return res.status(400).json({
        error:
          'Target client(s), TAX/COT/IMF fee amounts, fee currency, and payment account details are required.',
      });
    }

    const result = await adminChargeComplianceCodes({
      targetUserId: targetUserId === 'all' ? 'all' : Number(targetUserId),
      charges: normalizedCharges,
      feeCurrency,
      paymentStatus: paymentStatus === 'paid' ? 'paid' : 'unpaid',
      paymentBankName,
      paymentAccountName,
      paymentAccountNumber,
      paymentRoutingInfo,
      paymentInstructions,
      note,
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const overview = await getAdminOverviewData();
    res.json({ codes: result.codes, overview });
  } catch (error) {
    console.error('POST /api/admin/compliance-charges failed:', error);
    res.status(500).json({ error: 'Failed to create TAX/COT/IMF charges.' });
  }
});

app.patch(
  '/api/admin/compliance-codes/:id/payment',
  requireAuth,
  requireAdminSession,
  async (req, res) => {
    try {
      const codeId = Number(req.params.id);
      const { decision } = req.body as { decision: 'paid' | 'unpaid' };
      if (decision !== 'paid' && decision !== 'unpaid') {
        return res.status(400).json({ error: 'Decision must be paid or unpaid.' });
      }
      const result = await adminConfirmCompliancePayment(codeId, decision);
      if (!result.ok) {
        return res.status(404).json({ error: result.error });
      }
      const overview = await getAdminOverviewData();
      res.json({ code: result.code, overview });
    } catch (error) {
      console.error('PATCH /api/admin/compliance-codes/:id/payment failed:', error);
      res.status(500).json({ error: 'Failed to update clearance payment status.' });
    }
  }
);

app.patch('/api/admin/loans/:id', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const loanId = Number(req.params.id);
    const { decision } = req.body as { decision: 'approved' | 'rejected' };
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be approved or rejected.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await adminProcessLoan(loanId, decision, ratesData.rates);
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const overview = await getAdminOverviewData();
    res.json({ loan: result.loan, overview });
  } catch (error) {
    console.error('PATCH /api/admin/loans/:id failed:', error);
    res.status(500).json({ error: 'Failed to process loan.' });
  }
});

app.patch('/api/admin/transactions/:id', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const txId = Number(req.params.id);
    const { decision } = req.body as { decision: 'completed' | 'rejected' };
    if (decision !== 'completed' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be completed or rejected.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await adminProcessPendingTransaction(txId, decision, ratesData.rates);
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const overview = await getAdminOverviewData();
    res.json({ transaction: result.transaction, overview });
  } catch (error) {
    console.error('PATCH /api/admin/transactions/:id failed:', error);
    res.status(500).json({ error: 'Failed to process transaction.' });
  }
});

app.post('/api/admin/support/:id/reply', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const ticketId = Number(req.params.id);
    const { reply } = req.body as { reply: string };
    if (!reply?.trim()) {
      return res.status(400).json({ error: 'Reply text is required.' });
    }
    const updated = await adminReplySupportMessage(ticketId, reply);
    const overview = await getAdminOverviewData();
    res.json({ ticket: updated, overview });
  } catch (error) {
    console.error('POST /api/admin/support/:id/reply failed:', error);
    res.status(500).json({ error: 'Failed to send reply.' });
  }
});

app.post('/api/admin/messages', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const { targetUserId, subject, message } = req.body as {
      targetUserId?: number | 'all';
      subject?: string;
      message?: string;
    };
    if (
      (targetUserId !== 'all' && !Number.isInteger(Number(targetUserId))) ||
      !subject?.trim() ||
      !message?.trim()
    ) {
      return res
        .status(400)
        .json({ error: 'Target client(s), subject, and message content are required.' });
    }
    const result = await adminSendMessage({
      targetUserId: targetUserId === 'all' ? 'all' : Number(targetUserId),
      subject: subject.trim(),
      message: message.trim(),
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const overview = await getAdminOverviewData();
    res.json({ messages: result.messages, overview });
  } catch (error) {
    console.error('POST /api/admin/messages failed:', error);
    res.status(500).json({ error: 'Failed to send administrator message.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UBS-PROFORT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
