import express from 'express';
import dotenv from 'dotenv';
import {
  requireAdminSession,
  requireAuth,
  requireUserSession,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { createRateLimitMiddleware } from './src/middleware/rateLimit.ts';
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
  claimAdminPasscode,
  createDepositOrWithdrawalRequest,
  createInvestmentPosition,
  createLoanApplication,
  createSupportTicket,
  ensureSupabaseUserInPostgres,
  executeUserTransfer,
  getAdminAuthStatus,
  getAdminOverviewData,
  getUserById,
  getUserDashboardData,
  linkUserSupabaseUid,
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
  parsePositiveFiniteAmount,
  parsePositiveIntId,
  validateExternalCardDetails,
  validateNewAccountInput,
  validateProfileImageDataUrl,
} from './src/utils/bankingEngine.ts';
import { signSessionToken } from './src/utils/passwordAuth.ts';
import { getSupabaseAdminClient } from './src/lib/supabaseAdmin.ts';
import {
  getCloudSqlSupabaseStatus,
  syncCloudSqlToSupabase,
} from './src/lib/supabaseSync.ts';
import {
  resolveBrowserSupabaseConfig,
  resolveServerSupabaseConfig,
} from './src/lib/supabaseConfig.ts';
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
  ExternalCardInput,
  LanguageCode,
  UserStatus,
} from './src/types/banking.ts';

dotenv.config();

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');
  if (
    process.env.NODE_ENV === 'production' &&
    (req.secure || req.headers['x-forwarded-proto'] === 'https')
  ) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use((req, _res, next) => {
  if (req.body !== undefined && !(req as express.Request & { _body?: boolean })._body) {
    (req as express.Request & { _body?: boolean })._body = true;
  }
  next();
});

app.use(express.json({ limit: '4mb' }));

const assistantLimiter = createRateLimitMiddleware({
  name: 'assistant',
  windowMs: 5 * 60 * 1000,
  maxRequests: 30,
  errorMessage: 'Assistant rate limit reached. Please wait a moment before sending another message.',
});

const authLoginLimiter = createRateLimitMiddleware({
  name: 'user-login',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyFn: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${req.ip || 'unknown'}:${email}`;
  },
  errorMessage: 'Too many sign-in attempts. Please wait before trying again.',
});

const registerLimiter = createRateLimitMiddleware({
  name: 'user-register',
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  errorMessage: 'Too many account creation attempts from this network. Please try again later.',
});

const adminAuthLimiter = createRateLimitMiddleware({
  name: 'admin-auth',
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  errorMessage: 'Too many administrator authentication attempts. Please wait before trying again.',
});

const clearanceVerifyLimiter = createRateLimitMiddleware({
  name: 'clearance-verify',
  windowMs: 10 * 60 * 1000,
  maxRequests: 15,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return String(authReq.user?.userId ?? req.ip ?? 'unknown');
  },
  errorMessage: 'Too many clearance code verification attempts. Please wait before retrying.',
});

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
  const browserSupabase = resolveBrowserSupabaseConfig(process.env);
  const serverSupabase = resolveServerSupabaseConfig(process.env);
  res.json({
    ok: true,
    service: 'UBS-PROFORT',
    supabase: {
      clientConfigured: Boolean(browserSupabase),
      adminConfigured: Boolean(serverSupabase),
    },
  });
});

app.get('/api/rates', async (_req, res) => {
  const data = await fetchLiveRates();
  res.json(data);
});

app.post('/api/assistant/chat', assistantLimiter, async (req, res) => {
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

class MissingClientIdentityError extends Error {}
class BlockedAccountError extends Error {}

function handleRouteError(
  res: express.Response,
  error: unknown,
  label: string,
  fallbackMessage: string
) {
  if (error instanceof BlockedAccountError) {
    return res.status(403).json({ error: error.message });
  }
  if (error instanceof MissingClientIdentityError) {
    return res.status(401).json({ error: error.message });
  }
  console.error(label, error);
  return res.status(500).json({ error: fallbackMessage });
}

function cleanOptionalText(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.slice(0, maxLen);
}

async function resolveAuthenticatedClient(req: AuthRequest) {
  const userId = req.user?.userId;
  if (typeof userId !== 'number') {
    throw new MissingClientIdentityError('Missing client identity');
  }
  const user = await getUserById(userId);
  if (!user) {
    throw new MissingClientIdentityError('Client account not found.');
  }
  if (user.status === 'blocked') {
    throw new BlockedAccountError('Account is blocked. Contact compliance support.');
  }
  return user;
}

// --- PUBLIC AUTH & REGISTRATION ROUTES ---

app.post('/api/auth/login', authLoginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      email.length > 190 ||
      password.length > 128
    ) {
      return res.status(400).json({ error: 'Valid email address and password are required.' });
    }
    const result = await authenticateClientUser(email, password);
    if (!result.ok) {
      return res.status(401).json({ error: result.error });
    }
    const token = signSessionToken({
      sub: `user:${result.user.id}`,
      userId: result.user.id,
      email: result.user.email,
      role: 'user',
    });
    const dashboard = await getUserDashboardData(result.user.id);
    res.json({ token, user: result.user, dashboard });
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

app.post('/api/auth/migrate-legacy', authLoginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      email.length > 190 ||
      password.length > 128
    ) {
      return res.status(400).json({ error: 'Valid email address and password are required.' });
    }

    const hasDb = Boolean(
      process.env.DATABASE_URL?.trim() || (process.env.SQL_HOST && process.env.SQL_DB_NAME)
    );
    if (!hasDb) {
      return res.status(401).json({ error: 'Invalid email address or password.' });
    }

    let legacyResult;
    try {
      legacyResult = await authenticateClientUser(email, password);
    } catch {
      return res.status(401).json({ error: 'Invalid email address or password.' });
    }

    if (!legacyResult.ok) {
      return res.status(401).json({ error: legacyResult.error });
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({
        error: 'Existing account migration is unavailable until server Supabase credentials are configured.',
      });
    }

    const legacyUser = legacyResult.user;
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: legacyUser.email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: legacyUser.fullName,
        phone: legacyUser.phone,
        county: legacyUser.county,
        country: legacyUser.country,
        home_address: legacyUser.homeAddress,
        city: legacyUser.city,
        state: legacyUser.state,
        postal_code: legacyUser.postalCode,
        date_of_birth: legacyUser.dateOfBirth,
        occupation: legacyUser.occupation,
        account_type: legacyUser.accountType,
        preferred_currency: legacyUser.preferredCurrency,
        preferred_language: legacyUser.preferredLanguage,
      },
    });

    if (createError) {
      const msg = createError.message.toLowerCase();
      if (msg.includes('already') || msg.includes('registered') || createError.status === 422) {
        return res.status(401).json({ error: 'Invalid email address or password.' });
      }
      console.error('Supabase admin migration error:', createError.message);
      return res.status(500).json({ error: 'Account migration could not be completed.' });
    }

    if (created.user?.id) {
      await supabaseAdmin
        .from('profiles')
        .upsert(
          {
            id: created.user.id,
            full_name: legacyUser.fullName,
            phone: legacyUser.phone,
            county: legacyUser.county,
            country: legacyUser.country,
            home_address: legacyUser.homeAddress,
            city: legacyUser.city,
            state: legacyUser.state,
            postal_code: legacyUser.postalCode,
            date_of_birth: legacyUser.dateOfBirth,
            occupation: legacyUser.occupation,
            account_type: legacyUser.accountType,
            preferred_currency: legacyUser.preferredCurrency,
            preferred_language: legacyUser.preferredLanguage,
          },
          { onConflict: 'id' }
        )
        .then(({ error }) => {
          if (error) {
            console.warn('Legacy migration profile sync skipped:', error.message);
          }
        });
    }

    return res.json({ ok: true, migrated: true });
  } catch (error) {
    console.error('POST /api/auth/migrate-legacy failed:', error);
    return res.status(500).json({ error: 'Account migration failed. Please try again.' });
  }
});

app.post('/api/auth/supabase-exchange', authLoginLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const headerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
    const bodyToken =
      typeof (req.body as { accessToken?: unknown })?.accessToken === 'string'
        ? ((req.body as { accessToken: string }).accessToken || '').trim()
        : '';
    const accessToken = headerToken || bodyToken;

    if (!accessToken || accessToken.length > 8192) {
      return res.status(400).json({ error: 'Valid Supabase access token is required.' });
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (!supabaseAdmin) {
      return res.status(503).json({
        error: 'Supabase authentication verification is unavailable until server credentials are configured.',
      });
    }

    const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
    if (error || !data?.user?.id || !data.user.email) {
      return res.status(401).json({ error: 'Invalid or expired Supabase session.' });
    }

    const linked = await ensureSupabaseUserInPostgres({
      uid: data.user.id,
      email: data.user.email,
      metadata: (data.user.user_metadata as Record<string, unknown> | undefined) ?? null,
    });

    if (!linked.ok) {
      return res.status(403).json({ error: linked.error });
    }

    const token = signSessionToken({
      sub: `user:${linked.user.id}`,
      userId: linked.user.id,
      email: linked.user.email,
      role: 'user',
    });
    const dashboard = await getUserDashboardData(linked.user.id);
    res.json({ token, user: linked.user, dashboard });
  } catch (error) {
    console.error('POST /api/auth/supabase-exchange failed:', error);
    res.status(500).json({ error: 'Unable to link Supabase session.' });
  }
});

app.post('/api/accounts/register', registerLimiter, async (req, res) => {
  try {
    const body = req.body as Partial<CreateAccountPayload>;
    const check = validateNewAccountInput(body, { requirePassword: true });
    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }

    const cleanEmail = body.email!.trim().toLowerCase();
    const result = await registerUserAccount({
      fullName: body.fullName!.trim(),
      phone: body.phone!.trim(),
      email: cleanEmail,
      password: body.password!,
      county: body.county!.trim(),
      homeAddress: body.homeAddress!.trim(),
      state: body.state!.trim(),
      city: body.city!.trim(),
      accountType: body.accountType!,
      preferredCurrency: body.preferredCurrency!,
      preferredLanguage: body.preferredLanguage!,
      country: body.country?.trim(),
      postalCode: body.postalCode?.trim(),
      dateOfBirth: body.dateOfBirth?.trim(),
      occupation: body.occupation?.trim(),
    });

    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    const supabaseAdmin = getSupabaseAdminClient();
    if (supabaseAdmin) {
      try {
        const { data: createdSupa, error: supaError } = await supabaseAdmin.auth.admin.createUser({
          email: cleanEmail,
          password: body.password!,
          email_confirm: true,
          user_metadata: {
            full_name: result.user.fullName,
            phone: result.user.phone,
            county: result.user.county,
            country: result.user.country,
            home_address: result.user.homeAddress,
            city: result.user.city,
            state: result.user.state,
            postal_code: result.user.postalCode,
            date_of_birth: result.user.dateOfBirth,
            occupation: result.user.occupation,
            account_type: result.user.accountType,
            preferred_currency: result.user.preferredCurrency,
            preferred_language: result.user.preferredLanguage,
          },
        });
        if (!supaError && createdSupa?.user?.id) {
          await linkUserSupabaseUid(result.user.id, createdSupa.user.id);
          await supabaseAdmin
            .from('profiles')
            .upsert(
              {
                id: createdSupa.user.id,
                full_name: result.user.fullName,
                phone: result.user.phone,
                county: result.user.county,
                country: result.user.country,
                home_address: result.user.homeAddress,
                city: result.user.city,
                state: result.user.state,
                postal_code: result.user.postalCode,
                date_of_birth: result.user.dateOfBirth,
                occupation: result.user.occupation,
                account_type: result.user.accountType,
                preferred_currency: result.user.preferredCurrency,
                preferred_language: result.user.preferredLanguage,
              },
              { onConflict: 'id' }
            );
        }
      } catch (syncError) {
        console.warn('Supabase registration sync skipped:', syncError);
      }
    }

    const token = signSessionToken({
      sub: `user:${result.user.id}`,
      userId: result.user.id,
      email: result.user.email,
      role: 'user',
    });
    const dashboard = await getUserDashboardData(result.user.id);
    res.json({ token, user: result.user, dashboard });
  } catch (error) {
    console.error('POST /api/accounts/register failed:', error);
    res.status(500).json({ error: 'Failed to create account.' });
  }
});

// --- PUBLIC ADMIN AUTH ROUTES ---

app.get('/api/admin/auth-status', async (_req, res) => {
  try {
    const status = await getAdminAuthStatus();
    res.json(status);
  } catch (error) {
    console.error('GET /api/admin/auth-status failed:', error);
    res.status(500).json({ error: 'Failed to check administrator status.' });
  }
});

app.post('/api/admin/claim', adminAuthLimiter, async (req, res) => {
  try {
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || typeof passcode !== 'string' || passcode.length > 128) {
      return res.status(400).json({ error: 'Administrator passcode is required.' });
    }
    const result = await claimAdminPasscode(passcode);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    const token = signSessionToken({
      sub: 'admin:console',
      email: 'admin@ubs-profort.internal',
      role: 'admin',
    });
    const overview = await getAdminOverviewData();
    res.json({ token, overview });
  } catch (error) {
    console.error('POST /api/admin/claim failed:', error);
    res.status(500).json({ error: 'Failed to claim administrator access.' });
  }
});

app.post('/api/admin/login', adminAuthLimiter, async (req, res) => {
  try {
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || typeof passcode !== 'string' || passcode.length > 128) {
      return res.status(400).json({ error: 'Administrator passcode is required.' });
    }
    const valid = await verifyAdminLogin(passcode);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid administrator passcode.' });
    }
    const token = signSessionToken({
      sub: 'admin:console',
      email: 'admin@ubs-profort.internal',
      role: 'admin',
    });
    const overview = await getAdminOverviewData();
    res.json({ token, overview });
  } catch (error) {
    console.error('POST /api/admin/login failed:', error);
    res.status(500).json({ error: 'Administrator login failed.' });
  }
});

// --- REGISTERED CLIENT PORTAL ROUTES ---

app.get('/api/me', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json(dashboard);
  } catch (error: unknown) {
    handleRouteError(res, error, 'GET /api/me failed:', 'Unable to load account dashboard.');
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
    handleRouteError(
      res,
      error,
      'POST /api/me/switch-currency failed:',
      'Failed to convert account currency.'
    );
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
    handleRouteError(res, error, 'PATCH /api/me/preferences failed:', 'Failed to save preferences.');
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
    if (
      (typeof city === 'string' && city.trim().length > 100) ||
      (typeof state === 'string' && state.trim().length > 100) ||
      (typeof country === 'string' && country.trim().length > 100) ||
      (typeof county === 'string' && county.trim().length > 100) ||
      (typeof postalCode === 'string' && postalCode.trim().length > 30) ||
      (typeof dateOfBirth === 'string' && dateOfBirth.trim().length > 30) ||
      (typeof occupation === 'string' && occupation.trim().length > 120)
    ) {
      return res.status(400).json({ error: 'One or more profile fields exceed allowed length.' });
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
    handleRouteError(
      res,
      error,
      'PATCH /api/me/profile failed:',
      'Failed to update account settings.'
    );
  }
});

app.post(
  '/api/transfers/verify-clearance',
  requireAuth,
  requireUserSession,
  clearanceVerifyLimiter,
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
      if (typeof codeValue !== 'string' || !codeValue.trim() || codeValue.trim().length > 40) {
        return res.status(400).json({ error: `Valid ${codeType} clearance code is required.` });
      }
      const result = await verifyUserClearanceCode(dbUser.id, codeType, codeValue);
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      res.json({ ok: true, codeType });
    } catch (error) {
      handleRouteError(
        res,
        error,
        'POST /api/transfers/verify-clearance failed:',
        'Failed to verify clearance code.'
      );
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
    const validAmount = parsePositiveFiniteAmount(amount);
    if (
      !isValidCurrency(currency) ||
      validAmount === null ||
      typeof recipientName !== 'string' ||
      !recipientName.trim() ||
      recipientName.trim().length > 120 ||
      typeof recipientAccount !== 'string' ||
      !recipientAccount.trim() ||
      recipientAccount.trim().length > 80
    ) {
      return res.status(400).json({
        error: 'Valid currency, positive transfer amount, recipient name, and account are required.',
      });
    }
    const ratesData = await fetchLiveRates();
    const result = await executeUserTransfer(
      {
        userId: dbUser.id,
        mode: 'wire_transfer',
        currency,
        amount: validAmount,
        recipientName: recipientName.trim(),
        recipientAccount: recipientAccount.trim(),
        bankName: cleanOptionalText(bankName, 120) || 'International Correspondent Bank',
        description: cleanOptionalText(description, 240),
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
    handleRouteError(res, error, 'POST /api/transfers/wire failed:', 'Wire transfer failed.');
  }
});

app.post(
  '/api/transfers/internal',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const { currency, amount, recipientName, recipientAccount, description } =
        req.body as {
          currency: CurrencyCode;
          amount: number;
          recipientName: string;
          recipientAccount: string;
          description?: string;
        };
      const validAmount = parsePositiveFiniteAmount(amount);
      if (
        !isValidCurrency(currency) ||
        validAmount === null ||
        typeof recipientAccount !== 'string' ||
        !recipientAccount.trim() ||
        recipientAccount.trim().length > 80
      ) {
        return res.status(400).json({
          error: 'Valid currency, positive amount, and target account number are required.',
        });
      }
      const ratesData = await fetchLiveRates();
      const result = await executeUserTransfer(
        {
          userId: dbUser.id,
          mode: 'internal_transfer',
          currency,
          amount: validAmount,
          recipientName: cleanOptionalText(recipientName, 120) || 'Internal Beneficiary',
          recipientAccount: recipientAccount.trim(),
          description: cleanOptionalText(description, 240),
        },
        ratesData.rates
      );
      if (!result.ok) {
        return res.status(400).json({
          error: result.error,
        });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ transaction: result.transaction, dashboard });
    } catch (error) {
      handleRouteError(
        res,
        error,
        'POST /api/transfers/internal failed:',
        'Internal transfer failed.'
      );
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
      const { type, currency, amount, description, externalCard } = req.body as {
        type: 'deposit' | 'withdrawal';
        currency: CurrencyCode;
        amount: number;
        description: string;
        externalCard?: ExternalCardInput;
      };
      const validAmount = parsePositiveFiniteAmount(amount);
      if ((type !== 'deposit' && type !== 'withdrawal') || !isValidCurrency(currency) || validAmount === null) {
        return res.status(400).json({ error: 'Valid transaction type, currency, and positive amount are required.' });
      }
      let cardMaskLabel: string | undefined;
      if (type === 'deposit') {
        const cardCheck = validateExternalCardDetails(externalCard);
        if (!cardCheck.valid) {
          return res.status(400).json({ error: cardCheck.error });
        }
        cardMaskLabel = cardCheck.maskedLabel;
      }
      const ratesData = await fetchLiveRates();
      const result = await createDepositOrWithdrawalRequest(
        {
          userId: dbUser.id,
          type,
          currency,
          amount: validAmount,
          description: cleanOptionalText(description, 240) || `${type} request`,
          cardMaskLabel,
        },
        ratesData.rates
      );
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ transaction: result.transaction, dashboard });
    } catch (error) {
      handleRouteError(res, error, 'POST /api/transactions/request failed:', 'Failed to submit request.');
    }
  }
);

app.post('/api/bills', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { billerName, billReference, currency, amount, externalCard } = req.body as {
      billerName: string;
      billReference: string;
      currency: CurrencyCode;
      amount: number;
      externalCard?: ExternalCardInput;
    };
    const validAmount = parsePositiveFiniteAmount(amount);
    if (
      typeof billerName !== 'string' ||
      !billerName.trim() ||
      billerName.trim().length > 120 ||
      typeof billReference !== 'string' ||
      !billReference.trim() ||
      billReference.trim().length > 80 ||
      !isValidCurrency(currency) ||
      validAmount === null
    ) {
      return res.status(400).json({ error: 'Valid biller details, currency, and positive amount are required.' });
    }
    const cardCheck = validateExternalCardDetails(externalCard);
    if (!cardCheck.valid) {
      return res.status(400).json({ error: cardCheck.error });
    }
    const ratesData = await fetchLiveRates();
    const result = await payUserBill(
      {
        userId: dbUser.id,
        billerName: billerName.trim(),
        billReference: billReference.trim(),
        currency,
        amount: validAmount,
        cardMaskLabel: cardCheck.maskedLabel,
      },
      ratesData.rates
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ transaction: result.transaction, dashboard });
  } catch (error) {
    handleRouteError(res, error, 'POST /api/bills failed:', 'Bill payment failed.');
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
    const validAmount = parsePositiveFiniteAmount(amount);
    const parsedTerm = Number(termMonths);
    if (
      !isValidCurrency(currency) ||
      validAmount === null ||
      !Number.isInteger(parsedTerm) ||
      parsedTerm < 1 ||
      parsedTerm > 360 ||
      typeof purpose !== 'string' ||
      !purpose.trim() ||
      purpose.trim().length > 500
    ) {
      return res
        .status(400)
        .json({ error: 'Valid loan amount, term (1-360 months), currency, and purpose required.' });
    }
    const result = await createLoanApplication({
      userId: dbUser.id,
      amount: validAmount,
      currency,
      termMonths: parsedTerm,
      purpose: purpose.trim(),
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ loan: result.loan, dashboard });
  } catch (error) {
    handleRouteError(res, error, 'POST /api/loans failed:', 'Loan submission failed.');
  }
});

app.post('/api/investments', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { planName, assetClass, currency, amount, apyPercent, externalCard } = req.body as {
      planName: string;
      assetClass: string;
      currency: CurrencyCode;
      amount: number;
      apyPercent: number;
      externalCard?: ExternalCardInput;
    };
    const validAmount = parsePositiveFiniteAmount(amount);
    const parsedApy = Number(apyPercent);
    const safeApy =
      Number.isFinite(parsedApy) && parsedApy > 0 && parsedApy <= 100 ? parsedApy : 6.5;
    if (
      typeof planName !== 'string' ||
      !planName.trim() ||
      planName.trim().length > 120 ||
      typeof assetClass !== 'string' ||
      !assetClass.trim() ||
      assetClass.trim().length > 80 ||
      !isValidCurrency(currency) ||
      validAmount === null
    ) {
      return res.status(400).json({ error: 'Valid plan details, currency, and positive amount required.' });
    }
    const cardCheck = validateExternalCardDetails(externalCard);
    if (!cardCheck.valid) {
      return res.status(400).json({ error: cardCheck.error });
    }
    const ratesData = await fetchLiveRates();
    const result = await createInvestmentPosition(
      {
        userId: dbUser.id,
        planName: planName.trim(),
        assetClass: assetClass.trim(),
        currency,
        amount: validAmount,
        apyPercent: safeApy,
        cardMaskLabel: cardCheck.maskedLabel,
      },
      ratesData.rates
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ investment: result.investment, dashboard });
  } catch (error) {
    handleRouteError(res, error, 'POST /api/investments failed:', 'Investment allocation failed.');
  }
});

app.post(
  '/api/investments/:id/redeem',
  requireAuth,
  requireUserSession,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveAuthenticatedClient(req);
      const invId = parsePositiveIntId(req.params.id);
      if (invId === null) {
        return res.status(400).json({ error: 'Invalid investment identifier.' });
      }
      const ratesData = await fetchLiveRates();
      const result = await redeemInvestmentPosition(dbUser.id, invId, ratesData.rates);
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ investment: result.investment, dashboard });
    } catch (error) {
      handleRouteError(
        res,
        error,
        'POST /api/investments/:id/redeem failed:',
        'Failed to redeem investment.'
      );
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
      const cardId = parsePositiveIntId(req.params.id);
      if (cardId === null) {
        return res.status(400).json({ error: 'Invalid card identifier.' });
      }
      const result = await toggleUserCardStatus(dbUser.id, cardId);
      if (!result.ok) {
        return res.status(404).json({ error: result.error });
      }
      const dashboard = await getUserDashboardData(dbUser.id);
      res.json({ card: result.card, dashboard });
    } catch (error) {
      handleRouteError(
        res,
        error,
        'POST /api/cards/:id/toggle failed:',
        'Failed to update card status.'
      );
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
      const codeId = parsePositiveIntId(req.params.id);
      const { paymentReference } = req.body as { paymentReference?: string };
      if (
        codeId === null ||
        typeof paymentReference !== 'string' ||
        !paymentReference.trim() ||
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
      handleRouteError(
        res,
        error,
        'POST /api/compliance-codes/:id/submit-payment failed:',
        'Failed to submit clearance payment reference.'
      );
    }
  }
);

app.post('/api/support', requireAuth, requireUserSession, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveAuthenticatedClient(req);
    const { subject, message } = req.body as { subject: string; message: string };
    if (
      typeof subject !== 'string' ||
      typeof message !== 'string' ||
      !subject.trim() ||
      !message.trim() ||
      subject.trim().length > 160 ||
      message.trim().length > 2000
    ) {
      return res.status(400).json({ error: 'Valid subject and message are required.' });
    }
    const ticket = await createSupportTicket(dbUser.id, subject.trim(), message.trim());
    const dashboard = await getUserDashboardData(dbUser.id);
    res.json({ ticket, dashboard });
  } catch (error) {
    handleRouteError(res, error, 'POST /api/support failed:', 'Failed to send support message.');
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
    if (
      typeof email !== 'string' ||
      !email.trim() ||
      email.trim().length > 190 ||
      typeof fullName !== 'string' ||
      !fullName.trim() ||
      fullName.trim().length > 120
    ) {
      return res.status(400).json({ error: 'Valid email and full name are required.' });
    }
    if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Client password must be between 8 and 128 characters.' });
    }
    const safeInitialBalance =
      initialBalance === undefined || initialBalance === null || initialBalance === ('' as unknown)
        ? 0
        : (parsePositiveFiniteAmount(initialBalance) ?? 0);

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
      initialBalance: safeInitialBalance,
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
    const userId = parsePositiveIntId(req.params.id);
    if (userId === null) {
      return res.status(400).json({ error: 'Invalid user identifier.' });
    }
    const { status } = req.body as { status: UserStatus };
    if (status !== 'active' && status !== 'suspended' && status !== 'blocked') {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    const updated = await adminUpdateUserStatus(userId, status);
    if (!updated) {
      return res.status(404).json({ error: 'User account not found.' });
    }
    const overview = await getAdminOverviewData();
    res.json({ user: updated, overview });
  } catch (error) {
    console.error('PATCH /api/admin/users/:id/status failed:', error);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

app.post('/api/admin/users/:id/balance', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const userId = parsePositiveIntId(req.params.id);
    if (userId === null) {
      return res.status(400).json({ error: 'Invalid user identifier.' });
    }
    const { action, currency, amount, note } = req.body as {
      action: 'credit' | 'debit';
      currency: CurrencyCode;
      amount: number;
      note?: string;
    };
    const validAmount = parsePositiveFiniteAmount(amount);
    if (
      (action !== 'credit' && action !== 'debit') ||
      !isValidCurrency(currency) ||
      validAmount === null
    ) {
      return res.status(400).json({ error: 'Valid action, currency, and positive amount required.' });
    }
    const ratesData = await fetchLiveRates();
    const result = await adminAdjustUserBalance(
      {
        userId,
        action,
        currency,
        amount: validAmount,
        note: cleanOptionalText(note, 240),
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
      const userId = parsePositiveIntId(req.params.id);
      if (userId === null) {
        return res.status(400).json({ error: 'Invalid user identifier.' });
      }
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
      if (!updated) {
        return res.status(404).json({ error: 'User account not found.' });
      }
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
      const userId = parsePositiveIntId(req.params.id);
      if (userId === null) {
        return res.status(400).json({ error: 'Invalid user identifier.' });
      }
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
      const safeFee =
        feeAmount !== undefined && Number(feeAmount) > 0
          ? (parsePositiveFiniteAmount(feeAmount) ?? 0)
          : 0;
      const created = await adminIssueComplianceCode({
        userId,
        codeType,
        codeValue: cleanOptionalText(codeValue, 40),
        feeAmount: safeFee,
        feeCurrency: isValidCurrency(feeCurrency) ? feeCurrency : 'USD',
        paymentStatus: paymentStatus === 'unpaid' || paymentStatus === 'paid' ? paymentStatus : 'paid',
        paymentBankName: cleanOptionalText(paymentBankName, 120),
        paymentAccountName: cleanOptionalText(paymentAccountName, 120),
        paymentAccountNumber: cleanOptionalText(paymentAccountNumber, 80),
        paymentRoutingInfo: cleanOptionalText(paymentRoutingInfo, 120),
        paymentInstructions: cleanOptionalText(paymentInstructions, 500),
        note: cleanOptionalText(note, 240),
      });
      if (!created) {
        return res.status(404).json({ error: 'User account not found.' });
      }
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

    const parsedTargetUserId = targetUserId === 'all' ? 'all' : parsePositiveIntId(targetUserId);

    let normalizedCharges: ComplianceChargeSpec[] = [];
    if (Array.isArray(charges) && charges.length > 0) {
      normalizedCharges = charges
        .filter((c) => isValidCodeType(c?.codeType))
        .map((c) => ({
          codeType: c.codeType,
          feeAmount: parsePositiveFiniteAmount(c.feeAmount) ?? 0,
          note: cleanOptionalText(c.note, 240),
        }));
    } else if (Array.isArray(codeTypes) && codeTypes.length > 0) {
      normalizedCharges = codeTypes
        .filter((t): t is ComplianceCodeType => isValidCodeType(t))
        .map((t) => ({
          codeType: t,
          feeAmount: parsePositiveFiniteAmount(feeAmount) ?? 0,
          note: cleanOptionalText(note, 240),
        }));
    }

    if (
      parsedTargetUserId === null ||
      normalizedCharges.length === 0 ||
      !isValidCurrency(feeCurrency) ||
      typeof paymentBankName !== 'string' ||
      !paymentBankName.trim() ||
      typeof paymentAccountName !== 'string' ||
      !paymentAccountName.trim() ||
      typeof paymentAccountNumber !== 'string' ||
      !paymentAccountNumber.trim()
    ) {
      return res.status(400).json({
        error:
          'Target client(s), TAX/COT/IMF fee amounts, fee currency, and payment account details are required.',
      });
    }

    const result = await adminChargeComplianceCodes({
      targetUserId: parsedTargetUserId,
      charges: normalizedCharges,
      feeCurrency,
      paymentStatus: paymentStatus === 'paid' ? 'paid' : 'unpaid',
      paymentBankName: paymentBankName.trim().slice(0, 120),
      paymentAccountName: paymentAccountName.trim().slice(0, 120),
      paymentAccountNumber: paymentAccountNumber.trim().slice(0, 80),
      paymentRoutingInfo: cleanOptionalText(paymentRoutingInfo, 120),
      paymentInstructions: cleanOptionalText(paymentInstructions, 500),
      note: cleanOptionalText(note, 240),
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
      const codeId = parsePositiveIntId(req.params.id);
      if (codeId === null) {
        return res.status(400).json({ error: 'Invalid clearance code identifier.' });
      }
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
    const loanId = parsePositiveIntId(req.params.id);
    if (loanId === null) {
      return res.status(400).json({ error: 'Invalid loan identifier.' });
    }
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
    const txId = parsePositiveIntId(req.params.id);
    if (txId === null) {
      return res.status(400).json({ error: 'Invalid transaction identifier.' });
    }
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
    const ticketId = parsePositiveIntId(req.params.id);
    if (ticketId === null) {
      return res.status(400).json({ error: 'Invalid support ticket identifier.' });
    }
    const { reply } = req.body as { reply: string };
    if (typeof reply !== 'string' || !reply.trim() || reply.trim().length > 2000) {
      return res.status(400).json({ error: 'Valid reply text is required.' });
    }
    const updated = await adminReplySupportMessage(ticketId, reply);
    if (!updated) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }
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
    const parsedTargetUserId = targetUserId === 'all' ? 'all' : parsePositiveIntId(targetUserId);
    if (
      parsedTargetUserId === null ||
      typeof subject !== 'string' ||
      typeof message !== 'string' ||
      !subject.trim() ||
      !message.trim() ||
      subject.trim().length > 160 ||
      message.trim().length > 2000
    ) {
      return res
        .status(400)
        .json({ error: 'Target client(s), valid subject, and message content are required.' });
    }
    const result = await adminSendMessage({
      targetUserId: parsedTargetUserId,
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

app.get('/api/admin/supabase-status', requireAuth, requireAdminSession, async (_req, res) => {
  try {
    const status = await getCloudSqlSupabaseStatus();
    res.json(status);
  } catch (error) {
    console.error('GET /api/admin/supabase-status failed:', error);
    res.status(500).json({ error: 'Unable to check Supabase sync status.' });
  }
});

app.post('/api/admin/supabase-sync', requireAuth, requireAdminSession, async (req, res) => {
  try {
    const result = await syncCloudSqlToSupabase({
      confirm: req.body?.confirm === true,
      backupVerified: req.body?.backupVerified === true,
      backupReference: typeof req.body?.backupReference === 'string' ? req.body.backupReference : undefined,
    });
    if (!result.ok) {
      return res.status(503).json({ error: result.message, result });
    }
    const overview = await getAdminOverviewData();
    res.json({ result, overview });
  } catch (error) {
    console.error('POST /api/admin/supabase-sync failed:', error);
    res.status(500).json({ error: 'Failed to sync Google Cloud SQL records to Supabase.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

export { app };
export default app;
