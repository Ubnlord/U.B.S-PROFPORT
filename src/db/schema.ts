import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('user'), // 'user' | 'admin'
  status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'blocked'
  preferredCurrency: text('preferred_currency').notNull().default('USD'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  profileImage: text('profile_image'),
  phone: text('phone'),
  county: text('county'),
  country: text('country'),
  homeAddress: text('home_address'),
  city: text('city'),
  state: text('state'),
  postalCode: text('postal_code'),
  dateOfBirth: text('date_of_birth'),
  occupation: text('occupation'),
  accountType: text('account_type').notNull().default('Private Checking'),
  accountNumber: text('account_number').notNull().unique(),
  iban: text('iban').notNull(),
  balanceUsd: doublePrecision('balance_usd').notNull().default(25000),
  balanceEur: doublePrecision('balance_eur').notNull().default(8500),
  balanceJpy: doublePrecision('balance_jpy').notNull().default(450000),
  balanceKrw: doublePrecision('balance_krw').notNull().default(3200000),
  requireTaxCode: boolean('require_tax_code').notNull().default(false),
  requireCotCode: boolean('require_cot_code').notNull().default(false),
  requireImfCode: boolean('require_imf_code').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cards = pgTable('cards', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  cardType: text('card_type').notNull(), // 'debit' | 'credit' | 'atm'
  cardNumber: text('card_number').notNull(),
  expiryDate: text('expiry_date').notNull(),
  cvv: text('cvv').notNull(),
  cardholderName: text('cardholder_name').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'frozen'
  dailyLimit: doublePrecision('daily_limit').notNull().default(5000),
  createdAt: timestamp('created_at').defaultNow(),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reference: text('reference').notNull(),
  type: text('type').notNull(), // 'wire_transfer' | 'internal_transfer' | 'deposit' | 'withdrawal' | 'bill_pay' | 'loan_disbursement' | 'investment' | 'admin_credit' | 'admin_debit'
  currency: text('currency').notNull().default('USD'),
  amount: doublePrecision('amount').notNull(),
  recipientName: text('recipient_name'),
  recipientAccount: text('recipient_account'),
  bankName: text('bank_name'),
  description: text('description').notNull(),
  status: text('status').notNull().default('completed'), // 'pending' | 'completed' | 'rejected'
  createdAt: timestamp('created_at').defaultNow(),
});

export const loans = pgTable('loans', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  currency: text('currency').notNull().default('USD'),
  termMonths: integer('term_months').notNull(),
  interestRate: doublePrecision('interest_rate').notNull(),
  purpose: text('purpose').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  createdAt: timestamp('created_at').defaultNow(),
});

export const investments = pgTable('investments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  planName: text('plan_name').notNull(),
  assetClass: text('asset_class').notNull(),
  currency: text('currency').notNull().default('USD'),
  amountInvested: doublePrecision('amount_invested').notNull(),
  apyPercent: doublePrecision('apy_percent').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'redeemed'
  createdAt: timestamp('created_at').defaultNow(),
});

export const complianceCodes = pgTable('compliance_codes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  codeType: text('code_type').notNull(), // 'TAX' | 'COT' | 'IMF'
  codeValue: text('code_value').notNull(),
  feeAmount: doublePrecision('fee_amount').notNull().default(0),
  feeCurrency: text('fee_currency').notNull().default('USD'),
  paymentStatus: text('payment_status').notNull().default('paid'), // 'unpaid' | 'payment_submitted' | 'paid'
  paymentBankName: text('payment_bank_name'),
  paymentAccountName: text('payment_account_name'),
  paymentAccountNumber: text('payment_account_number'),
  paymentRoutingInfo: text('payment_routing_info'),
  paymentInstructions: text('payment_instructions'),
  paymentReference: text('payment_reference'),
  paidAt: timestamp('paid_at'),
  note: text('note'),
  isActive: boolean('is_active').notNull().default(true),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const supportMessages = pgTable('support_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderRole: text('sender_role').notNull().default('user'), // 'user' | 'admin'
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  adminReply: text('admin_reply'),
  status: text('status').notNull().default('open'), // 'open' | 'replied' | 'closed'
  createdAt: timestamp('created_at').defaultNow(),
  repliedAt: timestamp('replied_at'),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  cards: many(cards),
  transactions: many(transactions),
  loans: many(loans),
  investments: many(investments),
  complianceCodes: many(complianceCodes),
  supportMessages: many(supportMessages),
}));

export const cardsRelations = relations(cards, ({ one }) => ({
  user: one(users, { fields: [cards.userId], references: [users.id] }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, { fields: [transactions.userId], references: [users.id] }),
}));

export const loansRelations = relations(loans, ({ one }) => ({
  user: one(users, { fields: [loans.userId], references: [users.id] }),
}));

export const investmentsRelations = relations(investments, ({ one }) => ({
  user: one(users, { fields: [investments.userId], references: [users.id] }),
}));

export const complianceCodesRelations = relations(complianceCodes, ({ one }) => ({
  user: one(users, { fields: [complianceCodes.userId], references: [users.id] }),
}));

export const supportMessagesRelations = relations(supportMessages, ({ one }) => ({
  user: one(users, { fields: [supportMessages.userId], references: [users.id] }),
}));
