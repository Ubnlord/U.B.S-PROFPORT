import type {
  AccountType,
  BankUser,
  CardType,
  ComplianceCode,
  ComplianceCodeType,
  CreateAccountPayload,
  CurrencyBalances,
  CurrencyCode,
} from '../types/banking.ts';

export const ACCOUNT_TYPES: AccountType[] = [
  'Private Checking',
  'Multi-Currency Savings',
  'Corporate Treasury',
  'Private Wealth Account',
  'Offshore Escrow',
];

export const WIRE_CLEARANCE_SEQUENCE: ComplianceCodeType[] = ['COT', 'TAX', 'IMF'];

export const CURRENCY_META: Record<
  CurrencyCode,
  { code: CurrencyCode; symbol: string; name: string; decimals: number }
> = {
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  KRW: { code: 'KRW', symbol: '₩', name: 'South Korean Won', decimals: 0 },
};

export const DEFAULT_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.924,
  JPY: 152.4,
  KRW: 1384.5,
};

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
): number {
  if (!Number.isFinite(amount) || amount < 0) {
    return 0;
  }
  if (from === to) {
    const decimals = CURRENCY_META[to].decimals;
    const factor = Math.pow(10, decimals);
    return Math.round(amount * factor) / factor;
  }
  const fromRate = rates[from] || 1;
  const toRate = rates[to] || 1;
  const usdEquivalent = amount / fromRate;
  const converted = usdEquivalent * toRate;
  const decimals = CURRENCY_META[to].decimals;
  const factor = Math.pow(10, decimals);
  return Math.round(converted * factor) / factor;
}

export function getExchangeRateRatio(
  from: CurrencyCode,
  to: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
): number {
  if (from === to) return 1;
  const fromRate = rates[from] || 1;
  const toRate = rates[to] || 1;
  return toRate / fromRate;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCY_META[currency];
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(safe);
  return `${meta.symbol}${formatted}`;
}

export function getUserBalance(
  user: Pick<BankUser, 'balanceUsd' | 'balanceEur' | 'balanceJpy' | 'balanceKrw'>,
  currency: CurrencyCode
): number {
  switch (currency) {
    case 'USD':
      return user.balanceUsd;
    case 'EUR':
      return user.balanceEur;
    case 'JPY':
      return user.balanceJpy;
    case 'KRW':
      return user.balanceKrw;
  }
}

export function getUserActiveCurrencyBalance(
  user: Pick<BankUser, 'preferredCurrency' | 'balanceUsd' | 'balanceEur' | 'balanceJpy' | 'balanceKrw'>,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
): { currency: CurrencyCode; balance: number } {
  const activeCurrency: CurrencyCode = user.preferredCurrency || 'USD';
  const primary = getUserBalance(user, activeCurrency);
  const otherTotalInPrimary = (['USD', 'EUR', 'JPY', 'KRW'] as CurrencyCode[])
    .filter((c) => c !== activeCurrency)
    .reduce((acc, c) => acc + convertCurrency(getUserBalance(user, c), c, activeCurrency, rates), 0);

  const decimals = CURRENCY_META[activeCurrency].decimals;
  const factor = Math.pow(10, decimals);
  const combined = Math.round((primary + otherTotalInPrimary) * factor) / factor;
  return { currency: activeCurrency, balance: combined };
}

export function buildSingleCurrencyBalances(
  currency: CurrencyCode,
  amount: number
): Pick<BankUser, 'balanceUsd' | 'balanceEur' | 'balanceJpy' | 'balanceKrw'> {
  const decimals = CURRENCY_META[currency].decimals;
  const factor = Math.pow(10, decimals);
  const normalized = Math.max(0, Math.round((Number.isFinite(amount) ? amount : 0) * factor) / factor);
  return {
    balanceUsd: currency === 'USD' ? normalized : 0,
    balanceEur: currency === 'EUR' ? normalized : 0,
    balanceJpy: currency === 'JPY' ? normalized : 0,
    balanceKrw: currency === 'KRW' ? normalized : 0,
  };
}

export function calculateTotalPortfolioInCurrency(
  balances: CurrencyBalances,
  targetCurrency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
): number {
  const total =
    convertCurrency(balances.USD, 'USD', targetCurrency, rates) +
    convertCurrency(balances.EUR, 'EUR', targetCurrency, rates) +
    convertCurrency(balances.JPY, 'JPY', targetCurrency, rates) +
    convertCurrency(balances.KRW, 'KRW', targetCurrency, rates);
  const decimals = CURRENCY_META[targetCurrency].decimals;
  const factor = Math.pow(10, decimals);
  return Math.round(total * factor) / factor;
}

export function calculateLuhnCheckDigit(partialDigits: string): string {
  let sum = 0;
  let shouldDouble = true;
  for (let i = partialDigits.length - 1; i >= 0; i--) {
    let digit = parseInt(partialDigits[i], 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  const check = (10 - (sum % 10)) % 10;
  return String(check);
}

export function formatCardNumber(digits: string): string {
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function randomDigits(length: number): string {
  const cryptoObj = globalThis.crypto;
  let out = '';
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(length);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      out += (buf[i] % 10).toString();
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

export function generateSyntheticCardNumber(prefix: string): string {
  const bodyLength = 15 - prefix.length;
  const body = prefix + randomDigits(bodyLength);
  const checkDigit = calculateLuhnCheckDigit(body);
  return formatCardNumber(body + checkDigit);
}

export function generateAccountNumber(): string {
  return '88' + randomDigits(8);
}

export function generateIban(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, '');
  return `CH93 0076 2011 ${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8, 10)}00`;
}

export interface GeneratedCardSpec {
  cardType: CardType;
  cardNumber: string;
  expiryDate: string;
  cvv: string;
  cardholderName: string;
  status: 'active';
  dailyLimit: number;
}

export function generateCardSet(fullName: string): GeneratedCardSpec[] {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const yearDebit = String((now.getFullYear() + 4) % 100).padStart(2, '0');
  const yearCredit = String((now.getFullYear() + 5) % 100).padStart(2, '0');
  const yearAtm = String((now.getFullYear() + 3) % 100).padStart(2, '0');
  const holder = fullName.trim().toUpperCase() || 'PRIVATE CLIENT';

  return [
    {
      cardType: 'debit',
      cardNumber: generateSyntheticCardNumber('400000'),
      expiryDate: `${month}/${yearDebit}`,
      cvv: randomDigits(3),
      cardholderName: holder,
      status: 'active',
      dailyLimit: 10000,
    },
    {
      cardType: 'credit',
      cardNumber: generateSyntheticCardNumber('510000'),
      expiryDate: `${month}/${yearCredit}`,
      cvv: randomDigits(3),
      cardholderName: holder,
      status: 'active',
      dailyLimit: 25000,
    },
    {
      cardType: 'atm',
      cardNumber: generateSyntheticCardNumber('453200'),
      expiryDate: `${month}/${yearAtm}`,
      cvv: randomDigits(3),
      cardholderName: holder,
      status: 'active',
      dailyLimit: 5000,
    },
  ];
}

export function generateReference(prefix = 'UBS'): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase().slice(-5)}-${randomDigits(4)}`;
}

export function generateComplianceCodeValue(type: ComplianceCodeType): string {
  return `${type}-${randomDigits(6)}`;
}

export function calculateMonthlyLoanPayment(
  principal: number,
  annualRatePercent: number,
  termMonths: number
): { monthlyPayment: number; totalRepayment: number; totalInterest: number } {
  if (principal <= 0 || termMonths <= 0) {
    return { monthlyPayment: 0, totalRepayment: 0, totalInterest: 0 };
  }
  const monthlyRate = annualRatePercent / 100 / 12;
  let monthlyPayment: number;
  if (monthlyRate === 0) {
    monthlyPayment = principal / termMonths;
  } else {
    const factor = Math.pow(1 + monthlyRate, termMonths);
    monthlyPayment = (principal * (monthlyRate * factor)) / (factor - 1);
  }
  const roundedMonthly = Math.round(monthlyPayment * 100) / 100;
  const totalRepayment = Math.round(roundedMonthly * termMonths * 100) / 100;
  const totalInterest = Math.round((totalRepayment - principal) * 100) / 100;
  return {
    monthlyPayment: roundedMonthly,
    totalRepayment,
    totalInterest,
  };
}

export interface TransferValidationInput {
  transferMode?: 'wire_transfer' | 'internal_transfer';
  user: Pick<
    BankUser,
    | 'status'
    | 'balanceUsd'
    | 'balanceEur'
    | 'balanceJpy'
    | 'balanceKrw'
    | 'requireTaxCode'
    | 'requireCotCode'
    | 'requireImfCode'
  >;
  currency: CurrencyCode;
  amount: number;
  activeCodes: ComplianceCode[];
  providedCodes?: {
    TAX?: string;
    COT?: string;
    IMF?: string;
  };
  enforceComplianceCodes?: boolean;
}

export interface TransferValidationResult {
  valid: boolean;
  error?: string;
  nextRequiredCode?: ComplianceCodeType;
  missingCodeTypes: ComplianceCodeType[];
}

export function maskUnpaidComplianceCode<T extends { codeValue: string; paymentStatus?: string | null }>(
  code: T
): T {
  const status = code.paymentStatus || 'paid';
  if (status === 'paid') {
    return code;
  }
  return {
    ...code,
    codeValue: 'LOCKED-UNPAID',
  };
}

export function parsePositiveFiniteAmount(value: unknown, maxAmount = 100_000_000): number | null {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > maxAmount) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

export function parsePositiveIntId(value: unknown): number | null {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

export function validateSingleClearanceCode(params: {
  codeType: ComplianceCodeType;
  codeValue?: string;
  activeCodes: ComplianceCode[];
}): { valid: true; code: ComplianceCode } | { valid: false; error: string } {
  const provided = (params.codeValue || '').trim().toUpperCase();
  if (!provided) {
    return {
      valid: false,
      error: `Contact support or admin for the ${params.codeType} code`,
    };
  }

  const activeOfType = params.activeCodes.filter(
    (c) => c.codeType === params.codeType && c.isActive
  );
  const paidMatch = activeOfType.find(
    (c) =>
      (c.paymentStatus ?? 'paid') === 'paid' &&
      c.codeValue.trim().toUpperCase() === provided
  );

  if (!paidMatch) {
    const hasUnpaid = activeOfType.some((c) => (c.paymentStatus ?? 'paid') !== 'paid');
    if (hasUnpaid) {
      return {
        valid: false,
        error: `Your ${params.codeType} clearance fee has not been confirmed as paid yet. Contact support or admin for the ${params.codeType} code.`,
      };
    }
    return {
      valid: false,
      error: `Invalid ${params.codeType} code. Contact support or admin for the ${params.codeType} code.`,
    };
  }

  return { valid: true, code: paidMatch };
}

export function validateTransferRequest(
  input: TransferValidationInput
): TransferValidationResult {
  if (input.user.status === 'blocked') {
    return {
      valid: false,
      error: 'Account is blocked. Contact compliance support.',
      missingCodeTypes: [],
    };
  }
  if (input.user.status === 'suspended') {
    return {
      valid: false,
      error: 'Account is suspended. Outgoing transactions are temporarily disabled.',
      missingCodeTypes: [],
    };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return {
      valid: false,
      error: 'Transfer amount must be greater than zero.',
      missingCodeTypes: [],
    };
  }
  const available = getUserBalance(input.user, input.currency);
  if (input.amount > available) {
    return {
      valid: false,
      error: `Insufficient ${input.currency} balance.`,
      missingCodeTypes: [],
    };
  }

  const mustCheckCodes =
    input.transferMode !== 'internal_transfer' &&
    (input.enforceComplianceCodes || input.transferMode === 'wire_transfer');
  if (mustCheckCodes) {
    const requiredTypes: ComplianceCodeType[] =
      input.transferMode === 'wire_transfer'
        ? WIRE_CLEARANCE_SEQUENCE
        : [
            ...(input.user.requireCotCode ? (['COT'] as const) : []),
            ...(input.user.requireTaxCode ? (['TAX'] as const) : []),
            ...(input.user.requireImfCode ? (['IMF'] as const) : []),
          ];

    const missing: ComplianceCodeType[] = [];
    let firstError: string | undefined;

    for (const codeType of requiredTypes) {
      const check = validateSingleClearanceCode({
        codeType,
        codeValue: input.providedCodes?.[codeType],
        activeCodes: input.activeCodes,
      });
      if (!check.valid) {
        missing.push(codeType);
        if (!firstError) {
          firstError = check.error;
        }
      }
    }

    if (missing.length > 0) {
      return {
        valid: false,
        error: firstError || `Contact support or admin for the ${missing[0]} code`,
        nextRequiredCode: missing[0],
        missingCodeTypes: missing,
      };
    }
  }

  return { valid: true, missingCodeTypes: [] };
}

export type AppViewMode = 'home' | 'user' | 'admin' | 'register';

export function resolveViewModeFromLocation(pathname: string, search: string): AppViewMode {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  if (normalizedPath === '/admin' || normalizedPath.startsWith('/admin/')) {
    return 'admin';
  }
  if (normalizedPath === '/register' || normalizedPath === '/create-account') {
    return 'register';
  }
  const params = new URLSearchParams(search);
  if (params.get('view') === 'admin') {
    return 'admin';
  }
  if (params.get('view') === 'register') {
    return 'register';
  }
  if (params.get('view') === 'user' || params.get('autostart') === '1') {
    return 'user';
  }
  return 'home';
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateNewAccountInput(
  input: Partial<CreateAccountPayload>,
  options?: { requirePassword?: boolean }
): { valid: true } | { valid: false; error: string } {
  if (!input.fullName?.trim() || input.fullName.trim().length < 2) {
    return { valid: false, error: 'Full name is required.' };
  }
  if (!input.phone?.trim() || input.phone.trim().length < 6) {
    return { valid: false, error: 'A valid phone number is required.' };
  }
  if (!input.email?.trim() || !EMAIL_REGEX.test(input.email.trim())) {
    return { valid: false, error: 'A valid email address is required.' };
  }
  if (options?.requirePassword !== false) {
    if (!input.password || input.password.length < 8) {
      return { valid: false, error: 'Password must be at least 8 characters long.' };
    }
    if (input.password.length > 128) {
      return { valid: false, error: 'Password is too long.' };
    }
  }
  if (!input.county?.trim()) {
    return { valid: false, error: 'County is required.' };
  }
  if (!input.homeAddress?.trim()) {
    return { valid: false, error: 'Home address is required.' };
  }
  if (!input.city?.trim()) {
    return { valid: false, error: 'City is required.' };
  }
  if (!input.state?.trim()) {
    return { valid: false, error: 'State / Province is required.' };
  }
  if (!input.accountType || !ACCOUNT_TYPES.includes(input.accountType)) {
    return { valid: false, error: 'Please select a valid account type.' };
  }
  if (
    !input.preferredCurrency ||
    !['USD', 'EUR', 'JPY', 'KRW'].includes(input.preferredCurrency)
  ) {
    return { valid: false, error: 'Please select a valid primary currency.' };
  }
  if (
    !input.preferredLanguage ||
    !['en', 'es', 'it', 'pt', 'nl', 'fr', 'ja', 'ko', 'zh'].includes(input.preferredLanguage)
  ) {
    return { valid: false, error: 'Please select a valid preferred language.' };
  }
  return { valid: true };
}

const VALID_IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_PROFILE_IMAGE_LENGTH = 2_500_000;

export function validateProfileImageDataUrl(
  value: string | null | undefined
): { valid: boolean; error?: string } {
  if (value === null || value === undefined || value === '') {
    return { valid: true };
  }
  if (typeof value !== 'string' || !VALID_IMAGE_DATA_URL.test(value)) {
    return { valid: false, error: 'Profile image must be a PNG, JPEG, WEBP, or GIF image.' };
  }
  if (value.length > MAX_PROFILE_IMAGE_LENGTH) {
    return { valid: false, error: 'Profile image must be smaller than 2 MB.' };
  }
  return { valid: true };
}

export function validateExternalCardDetails(
  card: unknown
): { valid: true; last4: string; maskedLabel: string } | { valid: false; error: string } {
  if (!card || typeof card !== 'object') {
    return {
      valid: false,
      error: 'Other bank ATM card details (card number, expiry date, CVV, and PIN) are required.',
    };
  }
  const raw = card as Partial<Record<'cardNumber' | 'expiryDate' | 'cvv' | 'pin', unknown>>;
  const digits = typeof raw.cardNumber === 'string' ? raw.cardNumber.replace(/[\s-]+/g, '') : '';
  if (!/^\d{13,19}$/.test(digits)) {
    return {
      valid: false,
      error: 'Please enter a valid 13 to 19-digit ATM card number.',
    };
  }

  const expiry = typeof raw.expiryDate === 'string' ? raw.expiryDate.trim() : '';
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
    return {
      valid: false,
      error: 'Please enter a valid card expiry date (MM/YY, e.g. 09/26).',
    };
  }

  const cvv = typeof raw.cvv === 'string' ? raw.cvv.trim() : '';
  if (!/^\d{3,4}$/.test(cvv)) {
    return {
      valid: false,
      error: 'Please enter a valid 3 or 4-digit card CVV.',
    };
  }

  const pin = typeof raw.pin === 'string' ? raw.pin.trim() : '';
  if (!/^\d{4,6}$/.test(pin)) {
    return {
      valid: false,
      error: 'Please enter a valid 4 to 6-digit card PIN.',
    };
  }

  const last4 = digits.slice(-4);
  return {
    valid: true,
    last4,
    maskedLabel: `External Card •••• ${last4}`,
  };
}
