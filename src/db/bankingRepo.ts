import { desc, eq, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appSettings,
  cards,
  complianceCodes,
  investments,
  loans,
  supportMessages,
  transactions,
  users,
} from './schema.ts';
import {
  ACCOUNT_TYPES,
  buildSingleCurrencyBalances,
  convertCurrency,
  DEFAULT_RATES,
  formatMoney,
  generateAccountNumber,
  generateCardSet,
  generateComplianceCodeValue,
  generateIban,
  generateReference,
  getExchangeRateRatio,
  getUserActiveCurrencyBalance,
  maskUnpaidComplianceCode,
  parsePositiveFiniteAmount,
  validateSingleClearanceCode,
  validateTransferRequest,
} from '../utils/bankingEngine.ts';
import {
  hashPassword,
  safeTimingCompare,
  verifyPassword,
} from '../utils/passwordAuth.ts';
import type {
  AccountType,
  BankUser,
  ComplianceChargeSpec,
  ComplianceCodeType,
  CompliancePaymentStatus,
  CreateAccountPayload,
  CurrencyCode,
  LanguageCode,
  UserStatus,
} from '../types/banking.ts';

function getBalanceField(currency: CurrencyCode) {
  switch (currency) {
    case 'USD':
      return 'balanceUsd' as const;
    case 'EUR':
      return 'balanceEur' as const;
    case 'JPY':
      return 'balanceJpy' as const;
    case 'KRW':
      return 'balanceKrw' as const;
  }
}

export function serializeUser(row: typeof users.$inferSelect): BankUser {
  const { passwordHash: _omitted, ...safeUser } = row;
  return {
    ...safeUser,
    role: (safeUser.role as BankUser['role']) || 'user',
    status: (safeUser.status as UserStatus) || 'active',
    preferredCurrency: (safeUser.preferredCurrency as CurrencyCode) || 'USD',
    preferredLanguage: (safeUser.preferredLanguage as LanguageCode) || 'en',
  };
}

export async function getUserById(userId: number): Promise<BankUser | null> {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row ? serializeUser(row) : null;
}

export async function authenticateClientUser(email: string, password: string) {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const [row] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    if (!row) {
      return { ok: false as const, error: 'Invalid email address or password.' };
    }
    if (!row.passwordHash) {
      return {
        ok: false as const,
        error: 'This account does not have a password set. Please register a new client account or contact admin.',
      };
    }
    if (!verifyPassword(password, row.passwordHash)) {
      return { ok: false as const, error: 'Invalid email address or password.' };
    }
    if (row.status === 'blocked') {
      return {
        ok: false as const,
        error: 'This account has been blocked. Please contact compliance support.',
      };
    }
    return { ok: true as const, user: serializeUser(row) };
  } catch (error) {
    console.error('Database error in authenticateClientUser:', error);
    throw new Error('Authentication check failed.', { cause: error });
  }
}

export async function getUserDashboardData(userId: number) {
  try {
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!row) throw new Error('User not found');

    const [userCards, userTxs, userLoans, userInvestments, userCodes, userSupport] =
      await Promise.all([
        db.select().from(cards).where(eq(cards.userId, userId)).orderBy(cards.id),
        db
          .select()
          .from(transactions)
          .where(eq(transactions.userId, userId))
          .orderBy(desc(transactions.createdAt), desc(transactions.id)),
        db
          .select()
          .from(loans)
          .where(eq(loans.userId, userId))
          .orderBy(desc(loans.createdAt), desc(loans.id)),
        db
          .select()
          .from(investments)
          .where(eq(investments.userId, userId))
          .orderBy(desc(investments.createdAt), desc(investments.id)),
        db
          .select()
          .from(complianceCodes)
          .where(eq(complianceCodes.userId, userId))
          .orderBy(desc(complianceCodes.createdAt), desc(complianceCodes.id)),
        db
          .select()
          .from(supportMessages)
          .where(eq(supportMessages.userId, userId))
          .orderBy(desc(supportMessages.createdAt), desc(supportMessages.id)),
      ]);

    return {
      user: serializeUser(row),
      cards: userCards,
      transactions: userTxs,
      loans: userLoans,
      investments: userInvestments,
      complianceCodes: userCodes.map((c) => maskUnpaidComplianceCode(c)),
      supportMessages: userSupport,
    };
  } catch (error) {
    console.error('Database error in getUserDashboardData:', error);
    throw new Error('Failed to fetch dashboard records.', { cause: error });
  }
}

export async function updateUserPreferences(
  userId: number,
  preferredCurrency?: CurrencyCode,
  preferredLanguage?: LanguageCode,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!existing) throw new Error('User not found');

      const patch: Partial<typeof users.$inferInsert> = {};
      if (preferredLanguage) patch.preferredLanguage = preferredLanguage;

      if (preferredCurrency && preferredCurrency !== existing.preferredCurrency) {
        const active = getUserActiveCurrencyBalance(
          {
            preferredCurrency: existing.preferredCurrency as CurrencyCode,
            balanceUsd: existing.balanceUsd,
            balanceEur: existing.balanceEur,
            balanceJpy: existing.balanceJpy,
            balanceKrw: existing.balanceKrw,
          },
          rates
        );
        const converted = convertCurrency(active.balance, active.currency, preferredCurrency, rates);
        const rate = getExchangeRateRatio(active.currency, preferredCurrency, rates);
        const singleBalances = buildSingleCurrencyBalances(preferredCurrency, converted);
        patch.preferredCurrency = preferredCurrency;
        patch.balanceUsd = singleBalances.balanceUsd;
        patch.balanceEur = singleBalances.balanceEur;
        patch.balanceJpy = singleBalances.balanceJpy;
        patch.balanceKrw = singleBalances.balanceKrw;

        await tx.insert(transactions).values({
          userId,
          reference: generateReference('FXC'),
          type: 'fx_conversion',
          currency: preferredCurrency,
          amount: converted,
          description: `Currency switch ${formatMoney(active.balance, active.currency)} (${active.currency} -> ${preferredCurrency} @ ${rate.toFixed(6)})`,
          status: 'completed',
        });
      }

      if (Object.keys(patch).length === 0) {
        return serializeUser(existing);
      }

      const [updated] = await tx
        .update(users)
        .set(patch)
        .where(eq(users.id, userId))
        .returning();
      return serializeUser(updated);
    });
  } catch (error) {
    console.error('Database error in updateUserPreferences:', error);
    throw new Error('Failed to update preferences.', { cause: error });
  }
}

export async function switchUserCurrency(
  userId: number,
  targetCurrency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!existing) {
        return { ok: false as const, error: 'Account not found.' };
      }

      const active = getUserActiveCurrencyBalance(
        {
          preferredCurrency: existing.preferredCurrency as CurrencyCode,
          balanceUsd: existing.balanceUsd,
          balanceEur: existing.balanceEur,
          balanceJpy: existing.balanceJpy,
          balanceKrw: existing.balanceKrw,
        },
        rates
      );

      const convertedAmount = convertCurrency(active.balance, active.currency, targetCurrency, rates);
      const rate = getExchangeRateRatio(active.currency, targetCurrency, rates);
      const singleBalances = buildSingleCurrencyBalances(targetCurrency, convertedAmount);

      const [updated] = await tx
        .update(users)
        .set({
          preferredCurrency: targetCurrency,
          balanceUsd: singleBalances.balanceUsd,
          balanceEur: singleBalances.balanceEur,
          balanceJpy: singleBalances.balanceJpy,
          balanceKrw: singleBalances.balanceKrw,
        })
        .where(eq(users.id, userId))
        .returning();

      if (active.currency !== targetCurrency) {
        await tx.insert(transactions).values({
          userId,
          reference: generateReference('FXC'),
          type: 'fx_conversion',
          currency: targetCurrency,
          amount: convertedAmount,
          description: `Currency switch ${formatMoney(active.balance, active.currency)} (${active.currency} -> ${targetCurrency} @ ${rate.toFixed(6)})`,
          status: 'completed',
        });
      }

      return {
        ok: true as const,
        user: serializeUser(updated),
        fromCurrency: active.currency,
        toCurrency: targetCurrency,
        convertedAmount,
        rate,
      };
    });
  } catch (error) {
    console.error('Database error in switchUserCurrency:', error);
    throw new Error('Failed to switch account currency.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  params: {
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
  },
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!existing) throw new Error('Account not found');

      const patch: Partial<typeof users.$inferInsert> = {};
      if (typeof params.fullName === 'string' && params.fullName.trim()) {
        patch.fullName = params.fullName.trim();
      }
      if (params.phone !== undefined) patch.phone = params.phone?.trim() || null;
      if (params.county !== undefined) patch.county = params.county?.trim() || null;
      if (params.country !== undefined) patch.country = params.country?.trim() || null;
      if (params.homeAddress !== undefined) patch.homeAddress = params.homeAddress?.trim() || null;
      if (params.city !== undefined) patch.city = params.city?.trim() || null;
      if (params.state !== undefined) patch.state = params.state?.trim() || null;
      if (params.postalCode !== undefined) patch.postalCode = params.postalCode?.trim() || null;
      if (params.dateOfBirth !== undefined) patch.dateOfBirth = params.dateOfBirth?.trim() || null;
      if (params.occupation !== undefined) patch.occupation = params.occupation?.trim() || null;
      if (params.accountType) patch.accountType = params.accountType;
      if (params.preferredLanguage) patch.preferredLanguage = params.preferredLanguage;
      if (params.profileImage !== undefined) patch.profileImage = params.profileImage || null;

      if (params.preferredCurrency && params.preferredCurrency !== existing.preferredCurrency) {
        const active = getUserActiveCurrencyBalance(
          {
            preferredCurrency: existing.preferredCurrency as CurrencyCode,
            balanceUsd: existing.balanceUsd,
            balanceEur: existing.balanceEur,
            balanceJpy: existing.balanceJpy,
            balanceKrw: existing.balanceKrw,
          },
          rates
        );
        const converted = convertCurrency(
          active.balance,
          active.currency,
          params.preferredCurrency,
          rates
        );
        const rate = getExchangeRateRatio(active.currency, params.preferredCurrency, rates);
        const singleBalances = buildSingleCurrencyBalances(params.preferredCurrency, converted);
        patch.preferredCurrency = params.preferredCurrency;
        patch.balanceUsd = singleBalances.balanceUsd;
        patch.balanceEur = singleBalances.balanceEur;
        patch.balanceJpy = singleBalances.balanceJpy;
        patch.balanceKrw = singleBalances.balanceKrw;

        await tx.insert(transactions).values({
          userId,
          reference: generateReference('FXC'),
          type: 'fx_conversion',
          currency: params.preferredCurrency,
          amount: converted,
          description: `Currency switch ${formatMoney(active.balance, active.currency)} (${active.currency} -> ${params.preferredCurrency} @ ${rate.toFixed(6)})`,
          status: 'completed',
        });
      }

      if (Object.keys(patch).length === 0) {
        return serializeUser(existing);
      }

      const [updated] = await tx
        .update(users)
        .set(patch)
        .where(eq(users.id, userId))
        .returning();
      return serializeUser(updated);
    });
  } catch (error) {
    console.error('Database error in updateUserProfile:', error);
    throw new Error('Failed to save profile settings.', { cause: error });
  }
}

export async function registerUserAccount(
  params: CreateAccountPayload & { uid?: string }
) {
  try {
    const cleanEmail = params.email.trim().toLowerCase();
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);
    if (existingByEmail[0]) {
      return { ok: false as const, error: 'An account with this email address already exists.' };
    }

    const accountNumber = generateAccountNumber();
    const iban = generateIban(accountNumber);
    const passwordHash = hashPassword(params.password);
    const singleBalances = buildSingleCurrencyBalances(params.preferredCurrency, 0);

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          uid: params.uid?.trim() || null,
          email: cleanEmail,
          passwordHash,
          fullName: params.fullName.trim(),
          role: 'user',
          status: 'active',
          phone: params.phone.trim(),
          county: params.county.trim(),
          country: params.country?.trim() || null,
          homeAddress: params.homeAddress.trim(),
          city: params.city.trim(),
          state: params.state.trim(),
          postalCode: params.postalCode?.trim() || null,
          dateOfBirth: params.dateOfBirth?.trim() || null,
          occupation: params.occupation?.trim() || null,
          accountType: params.accountType,
          preferredCurrency: params.preferredCurrency,
          preferredLanguage: params.preferredLanguage,
          accountNumber,
          iban,
          balanceUsd: singleBalances.balanceUsd,
          balanceEur: singleBalances.balanceEur,
          balanceJpy: singleBalances.balanceJpy,
          balanceKrw: singleBalances.balanceKrw,
          requireCotCode: true,
          requireTaxCode: true,
          requireImfCode: true,
        })
        .returning();

      const generatedCards = generateCardSet(inserted.fullName);
      await tx.insert(cards).values(
        generatedCards.map((c) => ({
          userId: inserted.id,
          ...c,
        }))
      );

      return inserted;
    });

    return { ok: true as const, user: serializeUser(created) };
  } catch (error) {
    console.error('Database error in registerUserAccount:', error);
    throw new Error('Failed to register client account.', { cause: error });
  }
}

export async function linkUserSupabaseUid(userId: number, uid: string) {
  const cleanUid = uid.trim();
  if (!cleanUid) return;
  await db.update(users).set({ uid: cleanUid }).where(eq(users.id, userId));
}

function normalizeCurrency(val: unknown): CurrencyCode {
  return val === 'EUR' || val === 'JPY' || val === 'KRW' ? val : 'USD';
}

function normalizeLanguage(val: unknown): LanguageCode {
  return val === 'es' ||
    val === 'it' ||
    val === 'pt' ||
    val === 'nl' ||
    val === 'fr' ||
    val === 'ja' ||
    val === 'ko' ||
    val === 'zh'
    ? val
    : 'en';
}

function normalizeAccountType(val: unknown): AccountType {
  return typeof val === 'string' && ACCOUNT_TYPES.includes(val as AccountType)
    ? (val as AccountType)
    : 'Private Checking';
}

function cleanMetadataString(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

export async function ensureSupabaseUserInPostgres(params: {
  uid: string;
  email: string;
  metadata?: Record<string, unknown> | null;
}) {
  try {
    const cleanUid = params.uid.trim();
    const cleanEmail = params.email.trim().toLowerCase();
    if (!cleanUid || !cleanEmail) {
      return { ok: false as const, error: 'Verified email and user ID are required.' };
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, cleanUid), eq(users.email, cleanEmail)))
      .limit(1);

    if (existing) {
      if (existing.status === 'blocked') {
        return {
          ok: false as const,
          error: 'This account has been blocked. Please contact compliance support.',
        };
      }
      if (!existing.uid) {
        const [updated] = await db
          .update(users)
          .set({ uid: cleanUid })
          .where(eq(users.id, existing.id))
          .returning();
        return { ok: true as const, user: serializeUser(updated ?? existing) };
      }
      return { ok: true as const, user: serializeUser(existing) };
    }

    const meta = params.metadata ?? {};
    const emailFallbackName = cleanEmail.split('@')[0]?.replace(/[._-]+/g, ' ') || 'Private Client';
    const fullName =
      cleanMetadataString(meta.full_name ?? meta.fullName, 120) || emailFallbackName;
    const preferredCurrency = normalizeCurrency(meta.preferred_currency ?? meta.preferredCurrency);
    const preferredLanguage = normalizeLanguage(meta.preferred_language ?? meta.preferredLanguage);
    const accountType = normalizeAccountType(meta.account_type ?? meta.accountType);
    const accountNumber = generateAccountNumber();
    const iban = generateIban(accountNumber);
    const singleBalances = buildSingleCurrencyBalances(preferredCurrency, 0);

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          uid: cleanUid,
          email: cleanEmail,
          passwordHash: null,
          fullName,
          role: 'user',
          status: 'active',
          phone: cleanMetadataString(meta.phone, 40),
          county: cleanMetadataString(meta.county, 100),
          country: cleanMetadataString(meta.country, 100),
          homeAddress: cleanMetadataString(meta.home_address ?? meta.homeAddress, 200),
          city: cleanMetadataString(meta.city, 100),
          state: cleanMetadataString(meta.state, 100),
          postalCode: cleanMetadataString(meta.postal_code ?? meta.postalCode, 30),
          dateOfBirth: cleanMetadataString(meta.date_of_birth ?? meta.dateOfBirth, 30),
          occupation: cleanMetadataString(meta.occupation, 120),
          accountType,
          preferredCurrency,
          preferredLanguage,
          accountNumber,
          iban,
          balanceUsd: singleBalances.balanceUsd,
          balanceEur: singleBalances.balanceEur,
          balanceJpy: singleBalances.balanceJpy,
          balanceKrw: singleBalances.balanceKrw,
          requireCotCode: true,
          requireTaxCode: true,
          requireImfCode: true,
        })
        .returning();

      const generatedCards = generateCardSet(inserted.fullName);
      await tx.insert(cards).values(
        generatedCards.map((c) => ({
          userId: inserted.id,
          ...c,
        }))
      );

      return inserted;
    });

    return { ok: true as const, user: serializeUser(created) };
  } catch (error) {
    console.error('Database error in ensureSupabaseUserInPostgres:', error);
    throw new Error('Failed to link customer account.', { cause: error });
  }
}

export async function verifyUserClearanceCode(
  userId: number,
  codeType: ComplianceCodeType,
  codeValue: string
) {
  try {
    const activeCodes = await db
      .select()
      .from(complianceCodes)
      .where(eq(complianceCodes.userId, userId));

    const check = validateSingleClearanceCode({
      codeType,
      codeValue,
      activeCodes: activeCodes.map((c) => ({
        ...c,
        codeType: c.codeType as ComplianceCodeType,
        feeCurrency: (c.feeCurrency as CurrencyCode) || 'USD',
        paymentStatus: (c.paymentStatus as CompliancePaymentStatus) || 'paid',
      })),
    });

    if (!check.valid) {
      return { ok: false as const, error: check.error };
    }
    return { ok: true as const };
  } catch (error) {
    console.error('Database error in verifyUserClearanceCode:', error);
    throw new Error('Failed to verify clearance code.', { cause: error });
  }
}

export async function executeUserTransfer(
  params: {
    userId: number;
    mode: 'wire_transfer' | 'internal_transfer';
    currency: CurrencyCode;
    amount: number;
    recipientName: string;
    recipientAccount: string;
    bankName?: string;
    description?: string;
    providedCodes?: { TAX?: string; COT?: string; IMF?: string };
  },
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.userId))
        .for('update')
        .limit(1);
      if (!user) throw new Error('Account not found');

      const validAmount = parsePositiveFiniteAmount(params.amount);
      if (validAmount === null) {
        return {
          ok: false as const,
          error: 'Transfer amount must be a finite number greater than zero.',
          missingCodeTypes: [] as ComplianceCodeType[],
        };
      }

      const active = getUserActiveCurrencyBalance(
        {
          preferredCurrency: user.preferredCurrency as CurrencyCode,
          balanceUsd: user.balanceUsd,
          balanceEur: user.balanceEur,
          balanceJpy: user.balanceJpy,
          balanceKrw: user.balanceKrw,
        },
        rates
      );
      const debitCurrency = active.currency;
      const debitAmount =
        params.currency === debitCurrency
          ? validAmount
          : convertCurrency(validAmount, params.currency, debitCurrency, rates);

      const normalizedBalances = buildSingleCurrencyBalances(debitCurrency, active.balance);

      const activeCodes = await tx
        .select()
        .from(complianceCodes)
        .where(eq(complianceCodes.userId, params.userId))
        .for('update');

      const check = validateTransferRequest({
        transferMode: params.mode,
        user: {
          status: user.status as UserStatus,
          balanceUsd: normalizedBalances.balanceUsd,
          balanceEur: normalizedBalances.balanceEur,
          balanceJpy: normalizedBalances.balanceJpy,
          balanceKrw: normalizedBalances.balanceKrw,
          requireTaxCode: user.requireTaxCode,
          requireCotCode: user.requireCotCode,
          requireImfCode: user.requireImfCode,
        },
        currency: debitCurrency,
        amount: debitAmount,
        activeCodes: activeCodes.map((c) => ({
          ...c,
          codeType: c.codeType as ComplianceCodeType,
          feeCurrency: (c.feeCurrency as CurrencyCode) || 'USD',
          paymentStatus: (c.paymentStatus as CompliancePaymentStatus) || 'paid',
        })),
        providedCodes: params.providedCodes,
        enforceComplianceCodes: params.mode === 'wire_transfer',
      });

      if (!check.valid) {
        return {
          ok: false as const,
          error: check.error,
          missingCodeTypes: check.missingCodeTypes,
          nextRequiredCode: check.nextRequiredCode,
        };
      }

      const nextBalances = buildSingleCurrencyBalances(
        debitCurrency,
        active.balance - debitAmount
      );

      await tx
        .update(users)
        .set({
          balanceUsd: nextBalances.balanceUsd,
          balanceEur: nextBalances.balanceEur,
          balanceJpy: nextBalances.balanceJpy,
          balanceKrw: nextBalances.balanceKrw,
        })
        .where(eq(users.id, user.id));

      // Mark provided active paid clearance codes as used for wire transfers only
      if (params.mode === 'wire_transfer') {
        for (const type of ['COT', 'TAX', 'IMF'] as ComplianceCodeType[]) {
          const provided = params.providedCodes?.[type]?.trim().toUpperCase();
          if (provided) {
            const matched = activeCodes.find(
              (c) =>
                c.codeType === type &&
                c.isActive &&
                (c.paymentStatus || 'paid') === 'paid' &&
                c.codeValue.trim().toUpperCase() === provided
            );
            if (matched) {
              await tx
                .update(complianceCodes)
                .set({ isActive: false, usedAt: new Date() })
                .where(eq(complianceCodes.id, matched.id));
            }
          }
        }
      }

      // If internal transfer targets another user's accountNumber, credit their single active currency
      if (params.mode === 'internal_transfer') {
        const [recipient] = await tx
          .select()
          .from(users)
          .where(eq(users.accountNumber, params.recipientAccount.trim()))
          .limit(1);
        if (recipient && recipient.id !== user.id) {
          const recipientActive = getUserActiveCurrencyBalance(
            {
              preferredCurrency: recipient.preferredCurrency as CurrencyCode,
              balanceUsd: recipient.balanceUsd,
              balanceEur: recipient.balanceEur,
              balanceJpy: recipient.balanceJpy,
              balanceKrw: recipient.balanceKrw,
            },
            rates
          );
          const creditAmount = convertCurrency(
            params.amount,
            params.currency,
            recipientActive.currency,
            rates
          );
          const recipientBalances = buildSingleCurrencyBalances(
            recipientActive.currency,
            recipientActive.balance + creditAmount
          );
          await tx
            .update(users)
            .set({
              balanceUsd: recipientBalances.balanceUsd,
              balanceEur: recipientBalances.balanceEur,
              balanceJpy: recipientBalances.balanceJpy,
              balanceKrw: recipientBalances.balanceKrw,
            })
            .where(eq(users.id, recipient.id));
          await tx.insert(transactions).values({
            userId: recipient.id,
            reference: generateReference('INT'),
            type: 'internal_transfer',
            currency: recipientActive.currency,
            amount: creditAmount,
            recipientName: user.fullName,
            recipientAccount: user.accountNumber,
            bankName: 'UBS-PROFORT Internal',
            description: `Incoming transfer from ${user.fullName}`,
            status: 'completed',
          });
        }
      }

      const [createdTx] = await tx
        .insert(transactions)
        .values({
          userId: user.id,
          reference: generateReference(params.mode === 'wire_transfer' ? 'WIR' : 'INT'),
          type: params.mode,
          currency: debitCurrency,
          amount: debitAmount,
          recipientName: params.recipientName,
          recipientAccount: params.recipientAccount,
          bankName:
            params.bankName ||
            (params.mode === 'internal_transfer' ? 'UBS-PROFORT' : 'External Wire'),
          description:
            params.description ||
            `${params.mode === 'wire_transfer' ? 'Wire' : 'Internal'} transfer to ${params.recipientName}`,
          status: 'completed',
        })
        .returning();

      return { ok: true as const, transaction: createdTx };
    });
  } catch (error) {
    console.error('Database error in executeUserTransfer:', error);
    throw new Error('Transfer processing failed.', { cause: error });
  }
}

export async function createDepositOrWithdrawalRequest(
  params: {
    userId: number;
    type: 'deposit' | 'withdrawal';
    currency: CurrencyCode;
    amount: number;
    description: string;
    cardMaskLabel?: string;
  },
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!user) throw new Error('Account not found');
    if (user.status !== 'active') {
      return { ok: false as const, error: `Account is ${user.status}. Action not allowed.` };
    }
    const validAmount = parsePositiveFiniteAmount(params.amount);
    if (validAmount === null) {
      return { ok: false as const, error: 'Amount must be a finite number greater than zero.' };
    }
    const active = getUserActiveCurrencyBalance(
      {
        preferredCurrency: user.preferredCurrency as CurrencyCode,
        balanceUsd: user.balanceUsd,
        balanceEur: user.balanceEur,
        balanceJpy: user.balanceJpy,
        balanceKrw: user.balanceKrw,
      },
      rates
    );
    const convertedAmount =
      params.currency === active.currency
        ? validAmount
        : convertCurrency(validAmount, params.currency, active.currency, rates);

    if (!Number.isFinite(convertedAmount) || convertedAmount <= 0) {
      return { ok: false as const, error: 'Invalid converted transaction amount.' };
    }
    if (params.type === 'withdrawal' && convertedAmount > active.balance) {
      return { ok: false as const, error: `Insufficient ${active.currency} balance.` };
    }

    const baseDescription = params.description || `${params.type} request`;
    const safeDescription =
      params.type === 'deposit' && params.cardMaskLabel
        ? `${baseDescription} (${params.cardMaskLabel})`
        : baseDescription;

    const [txRecord] = await db
      .insert(transactions)
      .values({
        userId: user.id,
        reference: generateReference(params.type === 'deposit' ? 'DEP' : 'WDR'),
        type: params.type,
        currency: active.currency,
        amount: convertedAmount,
        description: safeDescription,
        status: 'pending',
      })
      .returning();

    return { ok: true as const, transaction: txRecord };
  } catch (error) {
    console.error('Database error in createDepositOrWithdrawalRequest:', error);
    throw new Error('Failed to submit request.', { cause: error });
  }
}

export async function payUserBill(
  params: {
    userId: number;
    billerName: string;
    billReference: string;
    currency: CurrencyCode;
    amount: number;
    cardMaskLabel?: string;
  },
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.userId))
        .for('update')
        .limit(1);
      if (!user) throw new Error('Account not found');
      if (user.status !== 'active') {
        return { ok: false as const, error: `Account is ${user.status}.` };
      }

      const validAmount = parsePositiveFiniteAmount(params.amount);
      if (validAmount === null) {
        return { ok: false as const, error: 'Payment amount must be a valid positive number.' };
      }

      const active = getUserActiveCurrencyBalance(
        {
          preferredCurrency: user.preferredCurrency as CurrencyCode,
          balanceUsd: user.balanceUsd,
          balanceEur: user.balanceEur,
          balanceJpy: user.balanceJpy,
          balanceKrw: user.balanceKrw,
        },
        rates
      );
      const debitAmount =
        params.currency === active.currency
          ? validAmount
          : convertCurrency(validAmount, params.currency, active.currency, rates);

      if (!Number.isFinite(debitAmount) || debitAmount <= 0 || debitAmount > active.balance) {
        return { ok: false as const, error: `Insufficient ${active.currency} balance.` };
      }

      const nextBalances = buildSingleCurrencyBalances(
        active.currency,
        active.balance - debitAmount
      );

      await tx
        .update(users)
        .set({
          balanceUsd: nextBalances.balanceUsd,
          balanceEur: nextBalances.balanceEur,
          balanceJpy: nextBalances.balanceJpy,
          balanceKrw: nextBalances.balanceKrw,
        })
        .where(eq(users.id, user.id));

      const cardSuffix = params.cardMaskLabel ? ` · ${params.cardMaskLabel}` : '';
      const [record] = await tx
        .insert(transactions)
        .values({
          userId: user.id,
          reference: generateReference('BIL'),
          type: 'bill_pay',
          currency: active.currency,
          amount: debitAmount,
          recipientName: params.billerName,
          recipientAccount: params.billReference,
          description: `Bill payment: ${params.billerName} (${params.billReference})${cardSuffix}`,
          status: 'completed',
        })
        .returning();

      return { ok: true as const, transaction: record };
    });
  } catch (error) {
    console.error('Database error in payUserBill:', error);
    throw new Error('Bill settlement failed.', { cause: error });
  }
}

export async function createLoanApplication(params: {
  userId: number;
  amount: number;
  currency: CurrencyCode;
  termMonths: number;
  purpose: string;
}) {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!user) throw new Error('Account not found');
    if (user.status !== 'active') {
      return { ok: false as const, error: `Account is ${user.status}.` };
    }
    const [loan] = await db
      .insert(loans)
      .values({
        userId: user.id,
        amount: params.amount,
        currency: (user.preferredCurrency as CurrencyCode) || params.currency,
        termMonths: params.termMonths,
        interestRate: 5.25,
        purpose: params.purpose,
        status: 'pending',
      })
      .returning();
    return { ok: true as const, loan };
  } catch (error) {
    console.error('Database error in createLoanApplication:', error);
    throw new Error('Failed to submit loan application.', { cause: error });
  }
}

export async function createInvestmentPosition(
  params: {
    userId: number;
    planName: string;
    assetClass: string;
    currency: CurrencyCode;
    amount: number;
    apyPercent: number;
    cardMaskLabel?: string;
  },
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.userId))
        .for('update')
        .limit(1);
      if (!user) throw new Error('Account not found');
      if (user.status !== 'active') {
        return { ok: false as const, error: `Account is ${user.status}.` };
      }

      const validAmount = parsePositiveFiniteAmount(params.amount);
      if (validAmount === null) {
        return { ok: false as const, error: 'Investment amount must be a valid positive number.' };
      }

      const active = getUserActiveCurrencyBalance(
        {
          preferredCurrency: user.preferredCurrency as CurrencyCode,
          balanceUsd: user.balanceUsd,
          balanceEur: user.balanceEur,
          balanceJpy: user.balanceJpy,
          balanceKrw: user.balanceKrw,
        },
        rates
      );
      const debitAmount =
        params.currency === active.currency
          ? validAmount
          : convertCurrency(validAmount, params.currency, active.currency, rates);

      if (!Number.isFinite(debitAmount) || debitAmount <= 0 || debitAmount > active.balance) {
        return { ok: false as const, error: `Insufficient ${active.currency} balance.` };
      }

      const nextBalances = buildSingleCurrencyBalances(
        active.currency,
        active.balance - debitAmount
      );

      await tx
        .update(users)
        .set({
          balanceUsd: nextBalances.balanceUsd,
          balanceEur: nextBalances.balanceEur,
          balanceJpy: nextBalances.balanceJpy,
          balanceKrw: nextBalances.balanceKrw,
        })
        .where(eq(users.id, user.id));

      const [inv] = await tx
        .insert(investments)
        .values({
          userId: user.id,
          planName: params.planName,
          assetClass: params.assetClass,
          currency: active.currency,
          amountInvested: debitAmount,
          apyPercent: params.apyPercent,
          status: 'active',
        })
        .returning();

      const cardSuffix = params.cardMaskLabel ? ` (${params.cardMaskLabel})` : '';
      await tx.insert(transactions).values({
        userId: user.id,
        reference: generateReference('INV'),
        type: 'investment',
        currency: active.currency,
        amount: debitAmount,
        description: `Capital allocation: ${params.planName}${cardSuffix}`,
        status: 'completed',
      });

      return { ok: true as const, investment: inv };
    });
  } catch (error) {
    console.error('Database error in createInvestmentPosition:', error);
    throw new Error('Failed to allocate investment.', { cause: error });
  }
}

export async function redeemInvestmentPosition(
  userId: number,
  investmentId: number,
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(investments)
        .where(eq(investments.id, investmentId))
        .for('update')
        .limit(1);
      if (!inv || inv.userId !== userId || inv.status !== 'active') {
        return { ok: false as const, error: 'Investment position not available.' };
      }
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
        .limit(1);
      if (!user) throw new Error('Account not found');

      const active = getUserActiveCurrencyBalance(
        {
          preferredCurrency: user.preferredCurrency as CurrencyCode,
          balanceUsd: user.balanceUsd,
          balanceEur: user.balanceEur,
          balanceJpy: user.balanceJpy,
          balanceKrw: user.balanceKrw,
        },
        rates
      );
      const invCurrency = inv.currency as CurrencyCode;
      const creditAmount = convertCurrency(inv.amountInvested, invCurrency, active.currency, rates);
      const nextBalances = buildSingleCurrencyBalances(
        active.currency,
        active.balance + creditAmount
      );

      await tx
        .update(users)
        .set({
          balanceUsd: nextBalances.balanceUsd,
          balanceEur: nextBalances.balanceEur,
          balanceJpy: nextBalances.balanceJpy,
          balanceKrw: nextBalances.balanceKrw,
        })
        .where(eq(users.id, user.id));

      const [updatedInv] = await tx
        .update(investments)
        .set({ status: 'redeemed' })
        .where(eq(investments.id, inv.id))
        .returning();

      await tx.insert(transactions).values({
        userId: user.id,
        reference: generateReference('RDM'),
        type: 'deposit',
        currency: active.currency,
        amount: creditAmount,
        description: `Investment redemption: ${inv.planName}`,
        status: 'completed',
      });

      return { ok: true as const, investment: updatedInv };
    });
  } catch (error) {
    console.error('Database error in redeemInvestmentPosition:', error);
    throw new Error('Failed to redeem investment.', { cause: error });
  }
}

export async function toggleUserCardStatus(userId: number, cardId: number) {
  try {
    const [card] = await db.select().from(cards).where(eq(cards.id, cardId)).limit(1);
    if (!card || card.userId !== userId) {
      return { ok: false as const, error: 'Card not found.' };
    }
    const nextStatus = card.status === 'active' ? 'frozen' : 'active';
    const [updated] = await db
      .update(cards)
      .set({ status: nextStatus })
      .where(eq(cards.id, card.id))
      .returning();
    return { ok: true as const, card: updated };
  } catch (error) {
    console.error('Database error in toggleUserCardStatus:', error);
    throw new Error('Failed to update card status.', { cause: error });
  }
}

export async function createSupportTicket(userId: number, subject: string, message: string) {
  try {
    const [ticket] = await db
      .insert(supportMessages)
      .values({
        userId,
        senderRole: 'user',
        subject,
        message,
        status: 'open',
      })
      .returning();
    return ticket;
  } catch (error) {
    console.error('Database error in createSupportTicket:', error);
    throw new Error('Failed to submit support message.', { cause: error });
  }
}

// --- ADMIN AUTH HELPERS ---

const ADMIN_PASSCODE_SETTING_KEY = 'admin_passcode_hash';

export async function getAdminAuthStatus() {
  try {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      return { configured: true, managedByEnv: true };
    }
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, ADMIN_PASSCODE_SETTING_KEY))
      .limit(1);
    return { configured: Boolean(row), managedByEnv: false };
  } catch (error) {
    console.error('Database error in getAdminAuthStatus:', error);
    throw new Error('Failed to check administrator status.', { cause: error });
  }
}

export async function claimAdminPasscode(passcode: string) {
  try {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      return {
        ok: false as const,
        status: 403,
        error: 'Administrator passcode is managed by environment configuration.',
      };
    }
    const trimmed = passcode.trim();
    if (trimmed.length < 8) {
      return {
        ok: false as const,
        status: 400,
        error: 'Administrator passcode must be at least 8 characters.',
      };
    }

    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(appSettings)
        .where(eq(appSettings.key, ADMIN_PASSCODE_SETTING_KEY))
        .limit(1);
      if (existing) {
        return {
          ok: false as const,
          status: 409,
          error: 'Administrator passcode has already been claimed.',
        };
      }
      await tx.insert(appSettings).values({
        key: ADMIN_PASSCODE_SETTING_KEY,
        value: hashPassword(trimmed),
      });
      return { ok: true as const };
    });
  } catch (error) {
    console.error('Database error in claimAdminPasscode:', error);
    throw new Error('Failed to claim administrator access.', { cause: error });
  }
}

export async function verifyAdminLogin(passcode: string) {
  try {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      return safeTimingCompare(passcode, envPasscode);
    }
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, ADMIN_PASSCODE_SETTING_KEY))
      .limit(1);
    if (!row) return false;
    return verifyPassword(passcode, row.value);
  } catch (error) {
    console.error('Database error in verifyAdminLogin:', error);
    throw new Error('Failed to verify admin passcode.', { cause: error });
  }
}

// --- ADMIN REPOSITORY HELPERS ---

export async function getAdminOverviewData() {
  try {
    const [allUsers, allCards, allTxs, allLoans, allCodes, allSupport] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt), desc(users.id)),
      db.select().from(cards).orderBy(cards.id),
      db.select().from(transactions).orderBy(desc(transactions.createdAt), desc(transactions.id)),
      db.select().from(loans).orderBy(desc(loans.createdAt), desc(loans.id)),
      db.select().from(complianceCodes).orderBy(desc(complianceCodes.createdAt), desc(complianceCodes.id)),
      db.select().from(supportMessages).orderBy(desc(supportMessages.createdAt), desc(supportMessages.id)),
    ]);

    return {
      users: allUsers.map(serializeUser),
      cards: allCards,
      transactions: allTxs,
      loans: allLoans,
      complianceCodes: allCodes,
      supportMessages: allSupport,
    };
  } catch (error) {
    console.error('Database error in getAdminOverviewData:', error);
    throw new Error('Failed to load admin console data.', { cause: error });
  }
}

export async function adminCreateUserAccount(params: {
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
}) {
  try {
    const cleanEmail = params.email.trim().toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);
    if (existing[0]) {
      return { ok: false as const, error: 'An account with this email address already exists.' };
    }

    const accountNumber = generateAccountNumber();
    const iban = generateIban(accountNumber);
    const currency: CurrencyCode = params.preferredCurrency || 'USD';
    const initialAmount = Number.isFinite(params.initialBalance)
      ? Math.max(0, Number(params.initialBalance))
      : 0;
    const singleBalances = buildSingleCurrencyBalances(currency, initialAmount);

    const [created] = await db
      .insert(users)
      .values({
        email: cleanEmail,
        passwordHash: hashPassword(params.password),
        fullName: params.fullName.trim(),
        phone: params.phone?.trim() || null,
        county: params.county?.trim() || null,
        country: params.country?.trim() || null,
        homeAddress: params.homeAddress?.trim() || null,
        city: params.city?.trim() || null,
        state: params.state?.trim() || null,
        postalCode: params.postalCode?.trim() || null,
        dateOfBirth: params.dateOfBirth?.trim() || null,
        occupation: params.occupation?.trim() || null,
        accountType: params.accountType || 'Private Checking',
        preferredCurrency: currency,
        preferredLanguage: params.preferredLanguage || 'en',
        role: 'user',
        status: 'active',
        accountNumber,
        iban,
        balanceUsd: singleBalances.balanceUsd,
        balanceEur: singleBalances.balanceEur,
        balanceJpy: singleBalances.balanceJpy,
        balanceKrw: singleBalances.balanceKrw,
        requireCotCode: true,
        requireTaxCode: true,
        requireImfCode: true,
      })
      .returning();

    const generatedCards = generateCardSet(created.fullName);
    await db.insert(cards).values(
      generatedCards.map((c) => ({
        userId: created.id,
        ...c,
      }))
    );

    if (initialAmount > 0) {
      await db.insert(transactions).values({
        userId: created.id,
        reference: generateReference('OPEN'),
        type: 'deposit',
        currency,
        amount: initialAmount,
        description: `${created.accountType} Opening Credit (${currency})`,
        status: 'completed',
      });
    }

    return { ok: true as const, user: serializeUser(created) };
  } catch (error) {
    console.error('Database error in adminCreateUserAccount:', error);
    throw new Error('Failed to create client account.', { cause: error });
  }
}

export async function adminUpdateUserStatus(userId: number, status: UserStatus) {
  try {
    const [updated] = await db
      .update(users)
      .set({ status })
      .where(eq(users.id, userId))
      .returning();
    return updated ? serializeUser(updated) : null;
  } catch (error) {
    console.error('Database error in adminUpdateUserStatus:', error);
    throw new Error('Failed to update user status.', { cause: error });
  }
}

export async function adminAdjustUserBalance(
  params: {
    userId: number;
    action: 'credit' | 'debit';
    currency: CurrencyCode;
    amount: number;
    note?: string;
  },
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    const validAmount = parsePositiveFiniteAmount(params.amount);
    if (validAmount === null) {
      return { ok: false as const, error: 'Adjustment amount must be a valid positive number.' };
    }
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.userId))
        .for('update')
        .limit(1);
      if (!user) return { ok: false as const, error: 'User not found.' };

      const active = getUserActiveCurrencyBalance(
        {
          preferredCurrency: user.preferredCurrency as CurrencyCode,
          balanceUsd: user.balanceUsd,
          balanceEur: user.balanceEur,
          balanceJpy: user.balanceJpy,
          balanceKrw: user.balanceKrw,
        },
        rates
      );
      const adjustedAmount =
        params.currency === active.currency
          ? validAmount
          : convertCurrency(validAmount, params.currency, active.currency, rates);

      if (!Number.isFinite(adjustedAmount) || adjustedAmount <= 0) {
        return { ok: false as const, error: 'Invalid converted adjustment amount.' };
      }
      if (params.action === 'debit' && adjustedAmount > active.balance) {
        return { ok: false as const, error: `Insufficient ${active.currency} balance to debit.` };
      }

      const nextAmount =
        params.action === 'credit'
          ? active.balance + adjustedAmount
          : active.balance - adjustedAmount;
      const nextBalances = buildSingleCurrencyBalances(active.currency, nextAmount);

      const [updated] = await tx
        .update(users)
        .set({
          balanceUsd: nextBalances.balanceUsd,
          balanceEur: nextBalances.balanceEur,
          balanceJpy: nextBalances.balanceJpy,
          balanceKrw: nextBalances.balanceKrw,
        })
        .where(eq(users.id, user.id))
        .returning();

      await tx.insert(transactions).values({
        userId: user.id,
        reference: generateReference('ADM'),
        type: params.action === 'credit' ? 'admin_credit' : 'admin_debit',
        currency: active.currency,
        amount: adjustedAmount,
        description:
          params.note ||
          (params.action === 'credit' ? 'Administrative account funding' : 'Administrative debit'),
        status: 'completed',
      });

      return { ok: true as const, user: serializeUser(updated) };
    });
  } catch (error) {
    console.error('Database error in adminAdjustUserBalance:', error);
    throw new Error('Failed to adjust account balance.', { cause: error });
  }
}

export async function adminUpdateComplianceFlags(
  userId: number,
  flags: Partial<Pick<BankUser, 'requireTaxCode' | 'requireCotCode' | 'requireImfCode'>>
) {
  try {
    const [updated] = await db
      .update(users)
      .set(flags)
      .where(eq(users.id, userId))
      .returning();
    return updated ? serializeUser(updated) : null;
  } catch (error) {
    console.error('Database error in adminUpdateComplianceFlags:', error);
    throw new Error('Failed to update compliance flags.', { cause: error });
  }
}

export async function adminIssueComplianceCode(params: {
  userId: number;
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
}) {
  try {
    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    if (!targetUser) {
      return null;
    }

    const codeValue = params.codeValue?.trim() || generateComplianceCodeValue(params.codeType);
    const paymentStatus = params.paymentStatus || 'paid';
    const rawFee = Number(params.feeAmount);
    const safeFee = Number.isFinite(rawFee) ? Math.max(0, Math.round(rawFee * 100) / 100) : 0;
    const [created] = await db
      .insert(complianceCodes)
      .values({
        userId: params.userId,
        codeType: params.codeType,
        codeValue,
        feeAmount: safeFee,
        feeCurrency: params.feeCurrency || 'USD',
        paymentStatus,
        paymentBankName: params.paymentBankName?.trim() || null,
        paymentAccountName: params.paymentAccountName?.trim() || null,
        paymentAccountNumber: params.paymentAccountNumber?.trim() || null,
        paymentRoutingInfo: params.paymentRoutingInfo?.trim() || null,
        paymentInstructions: params.paymentInstructions?.trim() || null,
        paidAt: paymentStatus === 'paid' ? new Date() : null,
        note: params.note || `Issued for ${params.codeType} clearance`,
        isActive: true,
      })
      .returning();

    const flagPatch =
      params.codeType === 'TAX'
        ? { requireTaxCode: true }
        : params.codeType === 'COT'
          ? { requireCotCode: true }
          : { requireImfCode: true };

    await db.update(users).set(flagPatch).where(eq(users.id, params.userId));

    if (paymentStatus === 'paid') {
      const now = new Date();
      await db.insert(supportMessages).values({
        userId: params.userId,
        senderRole: 'admin',
        subject: `${params.codeType} Wire Clearance Code Delivered`,
        message: `Your ${params.codeType} wire clearance code is ready in your account: ${codeValue}`,
        status: 'replied',
        repliedAt: now,
      });
    }
    return created;
  } catch (error) {
    console.error('Database error in adminIssueComplianceCode:', error);
    throw new Error('Failed to issue compliance code.', { cause: error });
  }
}

export async function adminChargeComplianceCodes(params: {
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
}) {
  try {
    const targetUsers =
      params.targetUserId === 'all'
        ? await db.select().from(users)
        : await db.select().from(users).where(eq(users.id, params.targetUserId));

    if (targetUsers.length === 0) {
      return { ok: false as const, error: 'No matching client accounts found.' };
    }

    const createdCodes = [];
    const flagPatch: Partial<typeof users.$inferInsert> = {};
    for (const spec of params.charges) {
      if (spec.codeType === 'TAX') flagPatch.requireTaxCode = true;
      if (spec.codeType === 'COT') flagPatch.requireCotCode = true;
      if (spec.codeType === 'IMF') flagPatch.requireImfCode = true;
    }

    for (const target of targetUsers) {
      for (const spec of params.charges) {
        const [created] = await db
          .insert(complianceCodes)
          .values({
            userId: target.id,
            codeType: spec.codeType,
            codeValue: generateComplianceCodeValue(spec.codeType),
            feeAmount: Math.max(0, Number(spec.feeAmount) || 0),
            feeCurrency: params.feeCurrency,
            paymentStatus: params.paymentStatus,
            paymentBankName: params.paymentBankName.trim(),
            paymentAccountName: params.paymentAccountName.trim(),
            paymentAccountNumber: params.paymentAccountNumber.trim(),
            paymentRoutingInfo: params.paymentRoutingInfo?.trim() || null,
            paymentInstructions: params.paymentInstructions?.trim() || null,
            paidAt: params.paymentStatus === 'paid' ? new Date() : null,
            note: spec.note?.trim() || params.note?.trim() || `${spec.codeType} wire clearance fee`,
            isActive: true,
          })
          .returning();
        createdCodes.push(created);
      }

      if (Object.keys(flagPatch).length > 0) {
        await db.update(users).set(flagPatch).where(eq(users.id, target.id));
      }

      if (params.paymentStatus === 'paid') {
        const userCodes = createdCodes.filter((c) => c.userId === target.id);
        if (userCodes.length > 0) {
          const summaryLines = userCodes
            .map((c) => `${c.codeType}: ${c.codeValue}`)
            .join(' | ');
          const now = new Date();
          await db.insert(supportMessages).values({
            userId: target.id,
            senderRole: 'admin',
            subject: 'Wire Clearance Codes Delivered to Your Account',
            message: `Your cleared wire verification credentials are now active in your account: ${summaryLines}`,
            status: 'replied',
            repliedAt: now,
          });
        }
      }
    }

    return { ok: true as const, codes: createdCodes };
  } catch (error) {
    console.error('Database error in adminChargeComplianceCodes:', error);
    throw new Error('Failed to apply compliance charges.', { cause: error });
  }
}

export async function submitCompliancePayment(
  userId: number,
  codeId: number,
  paymentReference: string
) {
  try {
    const [existing] = await db
      .select()
      .from(complianceCodes)
      .where(eq(complianceCodes.id, codeId))
      .limit(1);
    if (!existing || existing.userId !== userId || !existing.isActive) {
      return { ok: false as const, error: 'Clearance charge record not found.' };
    }
    if (existing.paymentStatus === 'paid') {
      return { ok: false as const, error: 'This clearance code is already paid and active.' };
    }
    const [updated] = await db
      .update(complianceCodes)
      .set({
        paymentReference: paymentReference.trim(),
        paymentStatus: 'payment_submitted',
      })
      .where(eq(complianceCodes.id, codeId))
      .returning();
    return { ok: true as const, code: maskUnpaidComplianceCode(updated) };
  } catch (error) {
    console.error('Database error in submitCompliancePayment:', error);
    throw new Error('Failed to submit payment confirmation.', { cause: error });
  }
}

export async function adminConfirmCompliancePayment(
  codeId: number,
  decision: 'paid' | 'unpaid'
) {
  try {
    const [existing] = await db
      .select()
      .from(complianceCodes)
      .where(eq(complianceCodes.id, codeId))
      .limit(1);
    if (!existing) {
      return { ok: false as const, error: 'Clearance code record not found.' };
    }
    const [updated] = await db
      .update(complianceCodes)
      .set({
        paymentStatus: decision,
        paidAt: decision === 'paid' ? new Date() : null,
      })
      .where(eq(complianceCodes.id, codeId))
      .returning();

    if (decision === 'paid' && updated) {
      const now = new Date();
      await db.insert(supportMessages).values({
        userId: updated.userId,
        senderRole: 'admin',
        subject: `${updated.codeType} Clearance Code Unlocked`,
        message: `Your ${updated.codeType} clearance code has been verified and delivered to your account: ${updated.codeValue}`,
        status: 'replied',
        repliedAt: now,
      });
    }
    return { ok: true as const, code: updated };
  } catch (error) {
    console.error('Database error in adminConfirmCompliancePayment:', error);
    throw new Error('Failed to confirm compliance code payment.', { cause: error });
  }
}

export async function adminProcessLoan(
  loanId: number,
  decision: 'approved' | 'rejected',
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [loan] = await tx
        .select()
        .from(loans)
        .where(eq(loans.id, loanId))
        .for('update')
        .limit(1);
      if (!loan || loan.status !== 'pending') {
        return { ok: false as const, error: 'Loan is not pending.' };
      }

      const [updatedLoan] = await tx
        .update(loans)
        .set({ status: decision })
        .where(eq(loans.id, loan.id))
        .returning();

      if (decision === 'approved') {
        const [user] = await tx
          .select()
          .from(users)
          .where(eq(users.id, loan.userId))
          .for('update')
          .limit(1);
        if (user) {
          const active = getUserActiveCurrencyBalance(
            {
              preferredCurrency: user.preferredCurrency as CurrencyCode,
              balanceUsd: user.balanceUsd,
              balanceEur: user.balanceEur,
              balanceJpy: user.balanceJpy,
              balanceKrw: user.balanceKrw,
            },
            rates
          );
          const creditAmount = convertCurrency(
            loan.amount,
            loan.currency as CurrencyCode,
            active.currency,
            rates
          );
          const nextBalances = buildSingleCurrencyBalances(
            active.currency,
            active.balance + creditAmount
          );
          await tx
            .update(users)
            .set({
              balanceUsd: nextBalances.balanceUsd,
              balanceEur: nextBalances.balanceEur,
              balanceJpy: nextBalances.balanceJpy,
              balanceKrw: nextBalances.balanceKrw,
            })
            .where(eq(users.id, user.id));

          await tx.insert(transactions).values({
            userId: user.id,
            reference: generateReference('LON'),
            type: 'loan_disbursement',
            currency: active.currency,
            amount: creditAmount,
            description: `Approved loan disbursement (${loan.termMonths} months @ ${loan.interestRate}%)`,
            status: 'completed',
          });
        }
      }

      return { ok: true as const, loan: updatedLoan };
    });
  } catch (error) {
    console.error('Database error in adminProcessLoan:', error);
    throw new Error('Failed to process loan decision.', { cause: error });
  }
}

export async function adminProcessPendingTransaction(
  txId: number,
  decision: 'completed' | 'rejected',
  rates: Record<CurrencyCode, number> = DEFAULT_RATES
) {
  try {
    return await db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, txId))
        .for('update')
        .limit(1);
      if (!record || record.status !== 'pending') {
        return { ok: false as const, error: 'Transaction is not pending.' };
      }

      if (decision === 'completed') {
        const [user] = await tx
          .select()
          .from(users)
          .where(eq(users.id, record.userId))
          .for('update')
          .limit(1);
        if (!user) return { ok: false as const, error: 'Account not found.' };

        const active = getUserActiveCurrencyBalance(
          {
            preferredCurrency: user.preferredCurrency as CurrencyCode,
            balanceUsd: user.balanceUsd,
            balanceEur: user.balanceEur,
            balanceJpy: user.balanceJpy,
            balanceKrw: user.balanceKrw,
          },
          rates
        );
        const amountInActive = convertCurrency(
          record.amount,
          record.currency as CurrencyCode,
          active.currency,
          rates
        );

        if (record.type === 'deposit') {
          const nextBalances = buildSingleCurrencyBalances(
            active.currency,
            active.balance + amountInActive
          );
          await tx
            .update(users)
            .set({
              balanceUsd: nextBalances.balanceUsd,
              balanceEur: nextBalances.balanceEur,
              balanceJpy: nextBalances.balanceJpy,
              balanceKrw: nextBalances.balanceKrw,
            })
            .where(eq(users.id, user.id));
        } else if (record.type === 'withdrawal') {
          if (amountInActive > active.balance) {
            return { ok: false as const, error: 'Insufficient user balance for withdrawal.' };
          }
          const nextBalances = buildSingleCurrencyBalances(
            active.currency,
            active.balance - amountInActive
          );
          await tx
            .update(users)
            .set({
              balanceUsd: nextBalances.balanceUsd,
              balanceEur: nextBalances.balanceEur,
              balanceJpy: nextBalances.balanceJpy,
              balanceKrw: nextBalances.balanceKrw,
            })
            .where(eq(users.id, user.id));
        }
      }

      const [updated] = await tx
        .update(transactions)
        .set({ status: decision })
        .where(eq(transactions.id, record.id))
        .returning();

      return { ok: true as const, transaction: updated };
    });
  } catch (error) {
    console.error('Database error in adminProcessPendingTransaction:', error);
    throw new Error('Failed to update transaction status.', { cause: error });
  }
}

export async function adminReplySupportMessage(ticketId: number, replyText: string) {
  try {
    const [updated] = await db
      .update(supportMessages)
      .set({
        adminReply: replyText.trim(),
        status: 'replied',
        repliedAt: new Date(),
      })
      .where(eq(supportMessages.id, ticketId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('Database error in adminReplySupportMessage:', error);
    throw new Error('Failed to send support reply.', { cause: error });
  }
}

export async function adminSendMessage(params: {
  targetUserId: number | 'all';
  subject: string;
  message: string;
}) {
  try {
    const targetUsers =
      params.targetUserId === 'all'
        ? await db.select().from(users)
        : await db.select().from(users).where(eq(users.id, params.targetUserId));

    if (targetUsers.length === 0) {
      return { ok: false as const, error: 'No matching client accounts found.' };
    }

    const now = new Date();
    const inserted = await db
      .insert(supportMessages)
      .values(
        targetUsers.map((u) => ({
          userId: u.id,
          senderRole: 'admin',
          subject: params.subject.trim(),
          message: params.message.trim(),
          status: 'replied',
          repliedAt: now,
        }))
      )
      .returning();

    return { ok: true as const, messages: inserted };
  } catch (error) {
    console.error('Database error in adminSendMessage:', error);
    throw new Error('Failed to send message to client(s).', { cause: error });
  }
}

export function getUnusedBalanceFieldHelper(currency: CurrencyCode) {
  return getBalanceField(currency);
}
