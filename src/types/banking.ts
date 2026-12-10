export type CurrencyCode = 'USD' | 'EUR' | 'JPY' | 'KRW';

export type LanguageCode = 'en' | 'es' | 'it' | 'pt' | 'nl' | 'fr' | 'ja' | 'ko' | 'zh';

export type UserStatus = 'active' | 'suspended' | 'blocked';
export type UserRole = 'user' | 'admin';

export type CardType = 'debit' | 'credit' | 'atm';

export type TransactionType =
  | 'wire_transfer'
  | 'internal_transfer'
  | 'deposit'
  | 'withdrawal'
  | 'bill_pay'
  | 'loan_disbursement'
  | 'investment'
  | 'fx_conversion'
  | 'admin_credit'
  | 'admin_debit';

export type ComplianceCodeType = 'TAX' | 'COT' | 'IMF';

export interface CurrencyBalances {
  USD: number;
  EUR: number;
  JPY: number;
  KRW: number;
}

export interface ExchangeRateData {
  base: 'USD';
  rates: Record<CurrencyCode, number>;
  source: string;
  updatedAt: string;
}

export interface ExternalCardInput {
  cardNumber: string;
  expiryDate: string;
  cvv: string;
  pin: string;
}

export interface BankCard {
  id: number;
  userId: number;
  cardType: CardType;
  cardNumber: string;
  expiryDate: string;
  cvv: string;
  cardholderName: string;
  status: 'active' | 'frozen';
  dailyLimit: number;
  createdAt?: string | Date | null;
}

export interface BankTransaction {
  id: number;
  userId: number;
  reference: string;
  type: TransactionType;
  currency: CurrencyCode;
  amount: number;
  recipientName?: string | null;
  recipientAccount?: string | null;
  bankName?: string | null;
  description: string;
  status: 'pending' | 'completed' | 'rejected';
  createdAt?: string | Date | null;
}

export interface BankLoan {
  id: number;
  userId: number;
  amount: number;
  currency: CurrencyCode;
  termMonths: number;
  interestRate: number;
  purpose: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: string | Date | null;
}

export interface BankInvestment {
  id: number;
  userId: number;
  planName: string;
  assetClass: string;
  currency: CurrencyCode;
  amountInvested: number;
  apyPercent: number;
  status: 'active' | 'redeemed';
  createdAt?: string | Date | null;
}

export type CompliancePaymentStatus = 'unpaid' | 'payment_submitted' | 'paid';

export interface ComplianceCode {
  id: number;
  userId: number;
  codeType: ComplianceCodeType;
  codeValue: string;
  feeAmount?: number;
  feeCurrency?: CurrencyCode;
  paymentStatus?: CompliancePaymentStatus;
  paymentBankName?: string | null;
  paymentAccountName?: string | null;
  paymentAccountNumber?: string | null;
  paymentRoutingInfo?: string | null;
  paymentInstructions?: string | null;
  paymentReference?: string | null;
  paidAt?: string | Date | null;
  note?: string | null;
  isActive: boolean;
  usedAt?: string | Date | null;
  createdAt?: string | Date | null;
}

export interface ComplianceChargeSpec {
  codeType: ComplianceCodeType;
  feeAmount: number;
  note?: string;
}

export interface SupportMessage {
  id: number;
  userId: number;
  senderRole?: 'user' | 'admin';
  subject: string;
  message: string;
  adminReply?: string | null;
  status: 'open' | 'replied' | 'closed';
  createdAt?: string | Date | null;
  repliedAt?: string | Date | null;
}

export type AccountType =
  | 'Private Checking'
  | 'Multi-Currency Savings'
  | 'Corporate Treasury'
  | 'Private Wealth Account'
  | 'Offshore Escrow';

export interface CreateAccountPayload {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  county: string;
  homeAddress: string;
  state: string;
  city: string;
  accountType: AccountType;
  preferredCurrency: CurrencyCode;
  preferredLanguage: LanguageCode;
  country?: string;
  postalCode?: string;
  dateOfBirth?: string;
  occupation?: string;
}

export interface BankUser {
  id: number;
  uid?: string | null;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  preferredCurrency: CurrencyCode;
  preferredLanguage: LanguageCode;
  profileImage?: string | null;
  phone?: string | null;
  county?: string | null;
  country?: string | null;
  homeAddress?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  dateOfBirth?: string | null;
  occupation?: string | null;
  accountType?: string | null;
  accountNumber: string;
  iban: string;
  balanceUsd: number;
  balanceEur: number;
  balanceJpy: number;
  balanceKrw: number;
  requireTaxCode: boolean;
  requireCotCode: boolean;
  requireImfCode: boolean;
  createdAt?: string | Date | null;
}

export interface UserDashboardPayload {
  user: BankUser;
  cards: BankCard[];
  transactions: BankTransaction[];
  loans: BankLoan[];
  investments: BankInvestment[];
  complianceCodes: ComplianceCode[];
  supportMessages: SupportMessage[];
}

export interface AdminDashboardPayload {
  users: BankUser[];
  cards: BankCard[];
  transactions: BankTransaction[];
  loans: BankLoan[];
  complianceCodes: ComplianceCode[];
  supportMessages: SupportMessage[];
}
