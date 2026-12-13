import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_TYPES,
  buildSingleCurrencyBalances,
  calculateMonthlyLoanPayment,
  calculateTotalPortfolioInCurrency,
  convertCurrency,
  DEFAULT_RATES,
  formatMoney,
  generateAccountNumber,
  generateCardSet,
  generateIban,
  getExchangeRateRatio,
  getUserActiveCurrencyBalance,
  maskUnpaidComplianceCode,
  parsePositiveFiniteAmount,
  parsePositiveIntId,
  resolveViewModeFromLocation,
  validateExternalCardDetails,
  validateNewAccountInput,
  validateProfileImageDataUrl,
  validateSingleClearanceCode,
  validateTransferRequest,
  WIRE_CLEARANCE_SEQUENCE,
} from './bankingEngine.ts';
import { SlidingWindowRateLimiter } from '../middleware/rateLimit.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './passwordAuth.ts';
import { getTranslator } from './i18n.ts';
import {
  resolveBrowserSupabaseConfig,
  resolveServerSupabaseConfig,
} from '../lib/supabaseConfig.ts';
import { resolvePostgresPoolConfig } from '../db/index.ts';
import { buildSupabaseUserMirrorRow } from '../lib/supabaseSync.ts';

test('convertCurrency & getExchangeRateRatio convert accurately across USD, EUR, JPY, and KRW', () => {
  const eur = convertCurrency(1000, 'USD', 'EUR', DEFAULT_RATES);
  assert.equal(eur, 924);

  const jpy = convertCurrency(100, 'USD', 'JPY', DEFAULT_RATES);
  assert.equal(jpy, 15240);

  const krw = convertCurrency(10, 'USD', 'KRW', DEFAULT_RATES);
  assert.equal(krw, 13845);

  const backToUsd = convertCurrency(924, 'EUR', 'USD', DEFAULT_RATES);
  assert.equal(backToUsd, 1000);

  assert.equal(getExchangeRateRatio('USD', 'EUR', DEFAULT_RATES), 0.924);
  assert.equal(getExchangeRateRatio('EUR', 'EUR', DEFAULT_RATES), 1);
});

test('single-currency balance builders and FX consolidation maintain exactly one active currency', () => {
  const emptyBalances = buildSingleCurrencyBalances('USD', 0);
  assert.deepEqual(emptyBalances, {
    balanceUsd: 0,
    balanceEur: 0,
    balanceJpy: 0,
    balanceKrw: 0,
  });

  const emptyTransferCheck = validateTransferRequest({
    transferMode: 'wire_transfer',
    user: {
      status: 'active',
      ...emptyBalances,
      requireTaxCode: true,
      requireCotCode: true,
      requireImfCode: true,
    },
    currency: 'USD',
    amount: 100,
    activeCodes: [],
    providedCodes: {},
  });
  assert.equal(emptyTransferCheck.valid, false);
  assert.equal(emptyTransferCheck.error, 'Insufficient USD balance.');

  const balances = buildSingleCurrencyBalances('EUR', 1234.567);
  assert.deepEqual(balances, {
    balanceUsd: 0,
    balanceEur: 1234.57,
    balanceJpy: 0,
    balanceKrw: 0,
  });

  const singleUser = {
    preferredCurrency: 'USD' as const,
    balanceUsd: 1000,
    balanceEur: 924,
    balanceJpy: 0,
    balanceKrw: 0,
  };
  const consolidated = getUserActiveCurrencyBalance(singleUser, DEFAULT_RATES);
  assert.equal(consolidated.currency, 'USD');
  assert.equal(consolidated.balance, 2000);
});

test('formatMoney formats decimals properly per currency', () => {
  assert.equal(formatMoney(1250.5, 'USD'), '$1,250.50');
  assert.equal(formatMoney(900, 'EUR'), '€900.00');
  assert.equal(formatMoney(150000, 'JPY'), '¥150,000');
  assert.equal(formatMoney(3200000, 'KRW'), '₩3,200,000');
});

test('calculateTotalPortfolioInCurrency aggregates all 4 currencies', () => {
  const total = calculateTotalPortfolioInCurrency(
    { USD: 1000, EUR: 924, JPY: 152400, KRW: 1384500 },
    'USD',
    DEFAULT_RATES
  );
  assert.equal(total, 4000);
});

test('generateAccountNumber, IBAN, and card set create 3 valid synthetic cards', () => {
  const acct = generateAccountNumber();
  assert.match(acct, /^88\d{8}$/);

  const iban = generateIban(acct);
  assert.ok(iban.startsWith('CH93 0076 2011'));

  const cards = generateCardSet('Elena Vance');
  assert.equal(cards.length, 3);
  assert.deepEqual(
    cards.map((c) => c.cardType),
    ['debit', 'credit', 'atm']
  );
  for (const card of cards) {
    assert.match(card.cvv, /^\d{3}$/);
    assert.match(card.expiryDate, /^\d{2}\/\d{2}$/);
    assert.equal(card.cardholderName, 'ELENA VANCE');
    assert.equal(card.cardNumber.replace(/\s+/g, '').length, 16);
  }
});

test('calculateMonthlyLoanPayment computes amortization accurately', () => {
  const zeroInterest = calculateMonthlyLoanPayment(12000, 0, 12);
  assert.equal(zeroInterest.monthlyPayment, 1000);
  assert.equal(zeroInterest.totalInterest, 0);

  const standard = calculateMonthlyLoanPayment(10000, 6, 12);
  assert.equal(standard.monthlyPayment, 860.66);
  assert.ok(standard.totalInterest > 300);
});

test('passwordAuth hashes passwords with scrypt and signs/verifies HMAC session tokens', () => {
  const hash = hashPassword('PrivateBank#2026');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(verifyPassword('PrivateBank#2026', hash), true);
  assert.equal(verifyPassword('WrongPassword!', hash), false);

  const token = signSessionToken({
    sub: 'user:42',
    userId: 42,
    email: 'client@ubs-profort.ch',
    role: 'user',
  });
  const claims = verifySessionToken(token);
  assert.ok(claims);
  assert.equal(claims.userId, 42);
  assert.equal(claims.role, 'user');

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifySessionToken(tampered), null);

  const prevSessionSecret = process.env.SESSION_SECRET;
  const prevServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    delete process.env.SESSION_SECRET;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test_key_for_hmac_derivation_1234';
    const derivedToken = signSessionToken({
      sub: 'user:99',
      userId: 99,
      email: 'derived@ubs-profort.ch',
      role: 'user',
    });
    assert.equal(verifySessionToken(derivedToken)?.userId, 99);

    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_different_key_for_hmac_derivation_9999';
    assert.equal(verifySessionToken(derivedToken), null);
  } finally {
    if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSessionSecret;
    if (prevServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
  }
});

test('wire_transfer enforces sequential COT -> TAX -> IMF active paid codes and rejects unpaid/wrong codes', () => {
  assert.deepEqual(WIRE_CLEARANCE_SEQUENCE, ['COT', 'TAX', 'IMF']);

  const activeUser = {
    status: 'active' as const,
    balanceUsd: 10000,
    balanceEur: 0,
    balanceJpy: 0,
    balanceKrw: 0,
    requireTaxCode: false,
    requireCotCode: false,
    requireImfCode: false,
  };

  const activePaidCodes = [
    { id: 1, userId: 1, codeType: 'COT' as const, codeValue: 'COT-111222', feeAmount: 500, paymentStatus: 'paid' as const, isActive: true },
    { id: 2, userId: 1, codeType: 'TAX' as const, codeValue: 'TAX-333444', feeAmount: 850, paymentStatus: 'paid' as const, isActive: true },
    { id: 3, userId: 1, codeType: 'IMF' as const, codeValue: 'IMF-555666', feeAmount: 1200, paymentStatus: 'unpaid' as const, isActive: true },
  ];

  // Unpaid IMF must still be masked & rejected
  assert.equal(maskUnpaidComplianceCode(activePaidCodes[2]).codeValue, 'LOCKED-UNPAID');

  const cotCheck = validateSingleClearanceCode({
    codeType: 'COT',
    codeValue: 'cot-111222',
    activeCodes: activePaidCodes,
  });
  assert.equal(cotCheck.valid, true);

  const imfCheckUnpaid = validateSingleClearanceCode({
    codeType: 'IMF',
    codeValue: 'IMF-555666',
    activeCodes: activePaidCodes,
  });
  assert.equal(imfCheckUnpaid.valid, false);

  // Missing COT first -> nextRequiredCode === 'COT'
  const missingCot = validateTransferRequest({
    transferMode: 'wire_transfer',
    user: activeUser,
    currency: 'USD',
    amount: 500,
    activeCodes: activePaidCodes,
    providedCodes: {},
  });
  assert.equal(missingCot.valid, false);
  assert.equal(missingCot.nextRequiredCode, 'COT');
  assert.deepEqual(missingCot.missingCodeTypes, ['COT', 'TAX', 'IMF']);

  // COT & TAX valid, IMF unpaid -> nextRequiredCode === 'IMF'
  const unpaidImf = validateTransferRequest({
    transferMode: 'wire_transfer',
    user: activeUser,
    currency: 'USD',
    amount: 500,
    activeCodes: activePaidCodes,
    providedCodes: { COT: 'COT-111222', TAX: 'TAX-333444', IMF: 'IMF-555666' },
  });
  assert.equal(unpaidImf.valid, false);
  assert.equal(unpaidImf.nextRequiredCode, 'IMF');

  // All 3 paid and provided -> valid
  const allPaid = validateTransferRequest({
    transferMode: 'wire_transfer',
    user: activeUser,
    currency: 'USD',
    amount: 500,
    activeCodes: activePaidCodes.map((c) => ({ ...c, paymentStatus: 'paid' as const })),
    providedCodes: { COT: 'COT-111222', TAX: 'TAX-333444', IMF: 'IMF-555666' },
  });
  assert.equal(allPaid.valid, true);
});

test('internal_transfer does not require COT, TAX, or IMF codes even when flags are enabled', () => {
  const internalResult = validateTransferRequest({
    transferMode: 'internal_transfer',
    enforceComplianceCodes: true,
    user: {
      status: 'active',
      balanceUsd: 5000,
      balanceEur: 0,
      balanceJpy: 0,
      balanceKrw: 0,
      requireTaxCode: true,
      requireCotCode: true,
      requireImfCode: true,
    },
    currency: 'USD',
    amount: 500,
    activeCodes: [],
    providedCodes: {},
  });
  assert.equal(internalResult.valid, true);
  assert.deepEqual(internalResult.missingCodeTypes, []);
});

test('resolveViewModeFromLocation separates dedicated /admin and /register routes from main website', () => {
  assert.equal(resolveViewModeFromLocation('/admin', ''), 'admin');
  assert.equal(resolveViewModeFromLocation('/admin/', ''), 'admin');
  assert.equal(resolveViewModeFromLocation('/', '?view=admin'), 'admin');
  assert.equal(resolveViewModeFromLocation('/register', ''), 'register');
  assert.equal(resolveViewModeFromLocation('/create-account', ''), 'register');
  assert.equal(resolveViewModeFromLocation('/', '?view=register'), 'register');
  assert.equal(resolveViewModeFromLocation('/', '?view=user'), 'user');
  assert.equal(resolveViewModeFromLocation('/', '?autostart=1'), 'user');
  assert.equal(resolveViewModeFromLocation('/', ''), 'home');
});

test('validateProfileImageDataUrl validates image data URLs and limits size', () => {
  assert.equal(validateProfileImageDataUrl(null).valid, true);
  assert.equal(validateProfileImageDataUrl('data:image/png;base64,iVBORw0KGgo=').valid, true);
  assert.equal(validateProfileImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==').valid, true);
  assert.equal(validateProfileImageDataUrl('javascript:alert(1)').valid, false);
  assert.equal(validateProfileImageDataUrl('data:text/html;base64,PGgxPg==').valid, false);
});

test('validateNewAccountInput enforces profile, password (min 8 chars), address, currency, and language fields', () => {
  const basePayload = {
    fullName: 'Sofia Laurent',
    phone: '+41 22 555 0199',
    email: 'sofia.laurent@genevacapital.ch',
    password: 'StrongPassword#2026',
    county: 'Canton of Geneva',
    homeAddress: 'Rue du Rhône 42',
    state: 'GE',
    city: 'Geneva',
    accountType: ACCOUNT_TYPES[1],
    preferredCurrency: 'EUR' as const,
    preferredLanguage: 'fr' as const,
    country: 'Switzerland',
    postalCode: '1204',
    dateOfBirth: '1990-06-15',
    occupation: 'Portfolio Strategist',
  };

  assert.equal(validateNewAccountInput(basePayload).valid, true);
  assert.equal(validateNewAccountInput({ ...basePayload, password: 'short' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, fullName: 'A' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, phone: '123' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, email: 'invalid-email' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, county: '' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, homeAddress: '' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, state: '' }).valid, false);
  assert.equal(validateNewAccountInput({ ...basePayload, city: '' }).valid, false);
});

test('translator provides required wire pop-up prompts and localized strings', () => {
  const en = getTranslator('en');
  assert.equal(en.cotPromptMsg, 'Contact support or admin for the COT code');
  assert.equal(en.taxPromptMsg, 'Contact support or admin for the TAX code');
  assert.equal(en.imfPromptMsg, 'Contact support or admin for the IMF code');

  for (const code of ['es', 'it', 'ja', 'ko', 'fr', 'zh'] as const) {
    const tr = getTranslator(code);
    assert.notEqual(tr.heroTitle, en.heroTitle);
    assert.notEqual(tr.settingsTitle, en.settingsTitle);
    assert.notEqual(tr.cap1Title, en.cap1Title);
    assert.ok(tr.cotPromptMsg.includes('COT'));
  }
});

test('parsePositiveFiniteAmount and parsePositiveIntId reject NaN, Infinity, non-positive, and malformed inputs', () => {
  assert.equal(parsePositiveFiniteAmount(1250.556), 1250.56);
  assert.equal(parsePositiveFiniteAmount('42.5'), 42.5);
  assert.equal(parsePositiveFiniteAmount('abc'), null);
  assert.equal(parsePositiveFiniteAmount(Number.NaN), null);
  assert.equal(parsePositiveFiniteAmount(Number.POSITIVE_INFINITY), null);
  assert.equal(parsePositiveFiniteAmount(0), null);
  assert.equal(parsePositiveFiniteAmount(-100), null);
  assert.equal(parsePositiveFiniteAmount(1e12), null);

  assert.equal(parsePositiveIntId('42'), 42);
  assert.equal(parsePositiveIntId(7), 7);
  assert.equal(parsePositiveIntId('abc'), null);
  assert.equal(parsePositiveIntId(0), null);
  assert.equal(parsePositiveIntId(-5), null);
  assert.equal(parsePositiveIntId(3.14), null);
  assert.equal(parsePositiveIntId(Number.POSITIVE_INFINITY), null);
});

test('SlidingWindowRateLimiter enforces request limits and resets after window expiration', () => {
  const limiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 3,
    maxBuckets: 100,
  });

  const t0 = 1_000_000;
  assert.equal(limiter.check('10.0.0.1', t0).allowed, true);
  assert.equal(limiter.check('10.0.0.1', t0 + 100).allowed, true);
  assert.equal(limiter.check('10.0.0.1', t0 + 200).allowed, true);

  const blocked = limiter.check('10.0.0.1', t0 + 300);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds > 0);

  // Separate client key remains allowed
  assert.equal(limiter.check('10.0.0.2', t0 + 300).allowed, true);

  // Original client key recovers after sliding window elapses
  assert.equal(limiter.check('10.0.0.1', t0 + 60_001).allowed, true);
});

test('validateExternalCardDetails validates card number, MM/YY expiry, CVV, and PIN and masks PAN', () => {
  const valid = validateExternalCardDetails({
    cardNumber: '4532 1234 5678 9010',
    expiryDate: '09/26',
    cvv: '418',
    pin: '7392',
  });
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.last4, '9010');
    assert.equal(valid.maskedLabel, 'External Card •••• 9010');
  }

  assert.equal(validateExternalCardDetails(null).valid, false);
  assert.equal(
    validateExternalCardDetails({
      cardNumber: '1234',
      expiryDate: '09/26',
      cvv: '418',
      pin: '7392',
    }).valid,
    false
  );
  assert.equal(
    validateExternalCardDetails({
      cardNumber: '4532123456789010',
      expiryDate: '13/26',
      cvv: '418',
      pin: '7392',
    }).valid,
    false
  );
  assert.equal(
    validateExternalCardDetails({
      cardNumber: '4532123456789010',
      expiryDate: '09/26',
      cvv: '12',
      pin: '7392',
    }).valid,
    false
  );
  assert.equal(
    validateExternalCardDetails({
      cardNumber: '4532123456789010',
      expiryDate: '09/26',
      cvv: '418',
      pin: '12',
    }).valid,
    false
  );
});

test('resolveBrowserSupabaseConfig and resolveServerSupabaseConfig validate env vars safely', () => {
  assert.deepEqual(
    resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: 'https://example.supabase.co/some/path',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_key',
    }),
    {
      url: 'https://example.supabase.co',
      publishableKey: 'sb_publishable_demo_key',
    }
  );

  assert.deepEqual(
    resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon_demo_key',
    }),
    {
      url: 'https://example.supabase.co',
      publishableKey: 'anon_demo_key',
    }
  );

  assert.equal(
    resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: 'ftp://invalid.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_key',
    }),
    null
  );
  assert.equal(resolveBrowserSupabaseConfig({}), null);

  assert.deepEqual(
    resolveServerSupabaseConfig({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service_role_demo',
    }),
    {
      url: 'https://example.supabase.co',
      serviceRoleKey: 'service_role_demo',
    }
  );

  assert.equal(
    resolveServerSupabaseConfig({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: '   ',
    }),
    null
  );
});

test('resolvePostgresPoolConfig supports DATABASE_URL with cloud SSL and SQL_* fallback', () => {
  const cloudCfg = resolvePostgresPoolConfig({
    DATABASE_URL: 'postgres://user:pass@db.example.supabase.co:6543/postgres',
  });
  assert.equal(cloudCfg.connectionString, 'postgres://user:pass@db.example.supabase.co:6543/postgres');
  assert.deepEqual(cloudCfg.ssl, { rejectUnauthorized: false });

  const localUrlCfg = resolvePostgresPoolConfig({
    DATABASE_URL: 'postgres://user:pass@localhost:5432/ubs_profort',
  });
  assert.equal(localUrlCfg.connectionString, 'postgres://user:pass@localhost:5432/ubs_profort');
  assert.equal(localUrlCfg.ssl, undefined);

  const disabledSslCfg = resolvePostgresPoolConfig({
    DATABASE_URL: 'postgres://user:pass@db.example.com:5432/ubs_profort',
    DATABASE_SSL: 'disable',
  });
  assert.equal(disabledSslCfg.ssl, undefined);

  const sqlFieldsCfg = resolvePostgresPoolConfig({
    SQL_HOST: '127.0.0.1',
    SQL_USER: 'postgres',
    SQL_PASSWORD: 'secret',
    SQL_DB_NAME: 'banking',
  });
  assert.equal(sqlFieldsCfg.host, '127.0.0.1');
  assert.equal(sqlFieldsCfg.database, 'banking');
});

test('buildSupabaseUserMirrorRow maps Cloud SQL user fields cleanly without exposing passwordHash', () => {
  const row = buildSupabaseUserMirrorRow(
    {
      id: 7,
      uid: null,
      email: 'client@ubs-profort.ch',
      passwordHash: 'scrypt:salt:secret',
      fullName: 'Claire Moreau',
      role: 'user',
      status: 'active',
      preferredCurrency: 'EUR',
      preferredLanguage: 'fr',
      profileImage: null,
      phone: '+41 22 555 0100',
      county: 'Geneva',
      country: 'Switzerland',
      homeAddress: 'Rue du Lac 8',
      city: 'Geneva',
      state: 'GE',
      postalCode: '1204',
      dateOfBirth: '1989-03-11',
      occupation: 'Director',
      accountType: 'Private Checking',
      accountNumber: '8812345678',
      iban: 'CH93 0076 2011 8812 3456 7800',
      balanceUsd: 0,
      balanceEur: 5400,
      balanceJpy: 0,
      balanceKrw: 0,
      requireTaxCode: true,
      requireCotCode: true,
      requireImfCode: true,
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
    },
    'supa-uuid-123'
  );

  assert.equal(row.id, 7);
  assert.equal(row.uid, 'supa-uuid-123');
  assert.equal(row.balance_eur, 5400);
  assert.equal('password_hash' in row, false);
  assert.equal('passwordHash' in row, false);
});

