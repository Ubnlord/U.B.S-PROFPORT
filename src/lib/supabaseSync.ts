import type { SupabaseClient } from '@supabase/supabase-js';
import { asc } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cards,
  complianceCodes,
  investments,
  loans,
  supportMessages,
  transactions,
  users,
} from '../db/schema.ts';
import { getUserActiveCurrencyBalance } from '../utils/bankingEngine.ts';
import type { CurrencyCode } from '../types/banking.ts';
import { getSupabaseAdminClient } from './supabaseAdmin.ts';

export interface SupabaseSyncStatus {
  supabaseConfigured: boolean;
  customerTablesReady: boolean;
  fullCloudSqlSchemaReady: boolean;
}

export interface SupabaseSyncSummary {
  ok: boolean;
  fullSchemaSynced: boolean;
  usersLinked: number;
  profilesSynced: number;
  customerAccountsSynced: number;
  customerTransactionsSynced: number;
  customerSupportSynced: number;
  mirroredTables: {
    users: number;
    cards: number;
    transactions: number;
    loans: number;
    investments: number;
    complianceCodes: number;
    supportMessages: number;
  };
  warnings: string[];
  message: string;
}

export function buildSupabaseUserMirrorRow(
  row: typeof users.$inferSelect,
  resolvedUid?: string | null
) {
  return {
    id: row.id,
    uid: resolvedUid ?? null,
    email: row.email,
    full_name: row.fullName,
    role: row.role,
    status: row.status,
    preferred_currency: row.preferredCurrency,
    preferred_language: row.preferredLanguage,
    profile_image: row.profileImage ?? null,
    phone: row.phone ?? null,
    county: row.county ?? null,
    country: row.country ?? null,
    home_address: row.homeAddress ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    postal_code: row.postalCode ?? null,
    date_of_birth: row.dateOfBirth ?? null,
    occupation: row.occupation ?? null,
    account_type: row.accountType,
    account_number: row.accountNumber,
    iban: row.iban,
    balance_usd: row.balanceUsd,
    balance_eur: row.balanceEur,
    balance_jpy: row.balanceJpy,
    balance_krw: row.balanceKrw,
    require_tax_code: row.requireTaxCode,
    require_cot_code: row.requireCotCode,
    require_imf_code: row.requireImfCode,
    created_at: row.createdAt ? row.createdAt.toISOString() : new Date().toISOString(),
  };
}

async function exactTableCount(client: SupabaseClient, table: string): Promise<number | null> {
  const { count, error } = await client.from(table).select('*', { head: true, count: 'exact' });
  return error || typeof count !== 'number' ? null : count;
}

async function tableExistsInSupabase(client: SupabaseClient, table: string): Promise<boolean> {
  const { error } = await client.from(table).select('*', { head: true, count: 'exact' });
  if (!error) return true;
  const code = (error as { code?: string }).code || '';
  const msg = error.message || '';
  if (code === '42P01' || code === 'PGRST205' || /does not exist|schema cache/i.test(msg)) {
    return false;
  }
  return false;
}

export async function getCloudSqlSupabaseStatus(): Promise<SupabaseSyncStatus> {
  const client = getSupabaseAdminClient();
  if (!client) {
    return {
      supabaseConfigured: false,
      customerTablesReady: false,
      fullCloudSqlSchemaReady: false,
    };
  }

  const [
    hasAccounts, hasCustomerTransactions, hasCustomerSupport,
    hasUsers, hasCards, hasTransactions, hasLoans, hasInvestments,
    hasCompliance, hasSupportMessages, hasSettings, hasProfiles, hasSyncRuns,
  ] = await Promise.all([
    tableExistsInSupabase(client, 'customer_accounts'),
    tableExistsInSupabase(client, 'customer_transactions'),
    tableExistsInSupabase(client, 'customer_support_messages'),
    tableExistsInSupabase(client, 'users'),
    tableExistsInSupabase(client, 'cards'),
    tableExistsInSupabase(client, 'transactions'),
    tableExistsInSupabase(client, 'loans'),
    tableExistsInSupabase(client, 'investments'),
    tableExistsInSupabase(client, 'compliance_codes'),
    tableExistsInSupabase(client, 'support_messages'),
    tableExistsInSupabase(client, 'app_settings'),
    tableExistsInSupabase(client, 'profiles'),
    tableExistsInSupabase(client, 'cloudsql_sync_runs'),
  ]);

  return {
    supabaseConfigured: true,
    customerTablesReady: hasAccounts && hasCustomerTransactions && hasCustomerSupport,
    fullCloudSqlSchemaReady: hasUsers && hasCards && hasTransactions && hasLoans &&
      hasInvestments && hasCompliance && hasSupportMessages && hasSettings && hasProfiles && hasSyncRuns,
  };
}

async function loadSupabaseAuthUsersByEmail(client: SupabaseClient): Promise<Map<string, string>> {
  const byEmail = new Map<string, string>();
  let page = 1;
  const perPage = 200;

  while (page <= 20) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users) break;
    for (const authUser of data.users) {
      if (authUser.email && authUser.id) {
        byEmail.set(authUser.email.trim().toLowerCase(), authUser.id);
      }
    }
    if (data.users.length < perPage) break;
    page += 1;
  }

  return byEmail;
}

export async function syncCloudSqlToSupabase(options: { confirm?: boolean; backupVerified?: boolean; backupReference?: string } = {}): Promise<SupabaseSyncSummary> {
  const databaseUrl = (process.env.DATABASE_URL || '').toLowerCase();
  if (databaseUrl.includes('.supabase.co') || databaseUrl.includes('.supabase.com')) {
    return {
      ok: false, fullSchemaSynced: false, usersLinked: 0, profilesSynced: 0,
      customerAccountsSynced: 0, customerTransactionsSynced: 0, customerSupportSynced: 0,
      mirroredTables: { users: 0, cards: 0, transactions: 0, loans: 0, investments: 0, complianceCodes: 0, supportMessages: 0 },
      warnings: ['DATABASE_URL points to Supabase; the source and destination may be the same database.'],
      message: 'Sync blocked to prevent copying a database into itself. Restore the Cloud SQL source connection before syncing.',
    };
  }
  const client = getSupabaseAdminClient();
  if (!client) {
    return {
      ok: false,
      fullSchemaSynced: false,
      usersLinked: 0,
      profilesSynced: 0,
      customerAccountsSynced: 0,
      customerTransactionsSynced: 0,
      customerSupportSynced: 0,
      mirroredTables: {
        users: 0,
        cards: 0,
        transactions: 0,
        loans: 0,
        investments: 0,
        complianceCodes: 0,
        supportMessages: 0,
      },
      warnings: ['Supabase service credentials are not configured on the server.'],
      message: 'Configure VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before syncing.',
    };
  }

  const warnings: string[] = [];
  const [
    cloudUsers,
    cloudCards,
    cloudTransactions,
    cloudLoans,
    cloudInvestments,
    cloudCompliance,
    cloudSupport,
  ] = await Promise.all([
    db.select().from(users).orderBy(asc(users.id)),
    db.select().from(cards).orderBy(asc(cards.id)),
    db.select().from(transactions).orderBy(asc(transactions.id)),
    db.select().from(loans).orderBy(asc(loans.id)),
    db.select().from(investments).orderBy(asc(investments.id)),
    db.select().from(complianceCodes).orderBy(asc(complianceCodes.id)),
    db.select().from(supportMessages).orderBy(asc(supportMessages.id)),
  ]);

  // Validate the complete destination schema before allowing any write.
  const destinationStatus = await getCloudSqlSupabaseStatus();
  const destinationReady = destinationStatus.fullCloudSqlSchemaReady && destinationStatus.customerTablesReady;
  const mirrorTableNames = ['users', 'cards', 'transactions', 'loans', 'investments', 'compliance_codes', 'support_messages'];
  const sourceCounts: Record<string, number> = {
    users: cloudUsers.length, cards: cloudCards.length, transactions: cloudTransactions.length,
    loans: cloudLoans.length, investments: cloudInvestments.length,
    compliance_codes: cloudCompliance.length, support_messages: cloudSupport.length,
  };
  const destinationCounts = Object.fromEntries(await Promise.all(
    mirrorTableNames.map(async (table) => [table, await exactTableCount(client, table)] as const)
  )) as Record<string, number | null>;
  const countCheckUnavailable = Object.values(destinationCounts).some((count) => count === null);
  if (options.confirm === true && !destinationReady) {
    return {
      ok: false,
      fullSchemaSynced: false,
      usersLinked: 0,
      profilesSynced: 0,
      customerAccountsSynced: 0,
      customerTransactionsSynced: 0,
      customerSupportSynced: 0,
      mirroredTables: {
        users: cloudUsers.length, cards: cloudCards.length, transactions: cloudTransactions.length,
        loans: cloudLoans.length, investments: cloudInvestments.length,
        complianceCodes: cloudCompliance.length, supportMessages: cloudSupport.length,
      },
      warnings: ['Destination schema is incomplete. No records were written. Apply and verify both customer-dashboard and full mirror migrations first.'],
      message: 'Sync blocked: the customer dashboard tables, profiles table, and all Cloud SQL mirror tables must exist before data can be written.',
    };
  }

  // 1. Link only already-existing Supabase Auth users; never provision unknown passwords.
  const authByEmail = await loadSupabaseAuthUsersByEmail(client);
  const knownAuthUids = new Set(authByEmail.values());
  const linkedUsers = cloudUsers.filter((row) => (row.uid && knownAuthUids.has(row.uid)) || authByEmail.has(row.email.trim().toLowerCase())).length;
  if (options.confirm !== true) {
    const status = destinationStatus;
    return {
      ok: destinationReady,
      fullSchemaSynced: status.fullCloudSqlSchemaReady,
      usersLinked: linkedUsers,
      profilesSynced: 0,
      customerAccountsSynced: 0,
      customerTransactionsSynced: 0,
      customerSupportSynced: 0,
      mirroredTables: {
        users: cloudUsers.length,
        cards: cloudCards.length,
        transactions: cloudTransactions.length,
        loans: cloudLoans.length,
        investments: cloudInvestments.length,
        complianceCodes: cloudCompliance.length,
        supportMessages: cloudSupport.length,
      },
      warnings: [
        ...(destinationReady ? [] : ['Required Supabase schema is incomplete. Apply both migrations before attempting a sync.']),
        ...(countCheckUnavailable ? ['One or more destination row counts could not be read; reconciliation is incomplete.'] : []),
      ],
      message: destinationReady
        ? `PREVIEW ONLY — source rows: ${JSON.stringify(sourceCounts)}. Existing destination rows: ${JSON.stringify(destinationCounts)}. ${linkedUsers} legacy users match existing Supabase Auth accounts. Matching counts alone do not prove row-level equality. No records have been changed.`
        : 'PREVIEW BLOCKED — required Supabase tables are missing. No records have been changed. Apply both migrations before syncing.',
    };
  }
  if (options.confirm === true && countCheckUnavailable) {
    return {
      ok: false, fullSchemaSynced: false, usersLinked: 0, profilesSynced: 0,
      customerAccountsSynced: 0, customerTransactionsSynced: 0, customerSupportSynced: 0,
      mirroredTables: { users: 0, cards: 0, transactions: 0, loans: 0, investments: 0, complianceCodes: 0, supportMessages: 0 },
      warnings: ['Destination row counts are unavailable. No records were written because reconciliation could not be established.'],
      message: 'Sync blocked: destination row-count checks must be available before importing customer data.',
    };
  }

  if (options.confirm === true && (options.backupVerified !== true || !options.backupReference?.trim())) {
    return {
      ok: false, fullSchemaSynced: false, usersLinked: 0, profilesSynced: 0,
      customerAccountsSynced: 0, customerTransactionsSynced: 0, customerSupportSynced: 0,
      mirroredTables: { users: 0, cards: 0, transactions: 0, loans: 0, investments: 0, complianceCodes: 0, supportMessages: 0 },
      warnings: ['A verified, restorable Cloud SQL backup must be confirmed and its backup reference recorded before any write.'],
      message: 'Sync blocked. Verify a restorable backup of the original Cloud SQL database, then provide its backup reference.',
    };
  }

  const { data: syncRun, error: syncRunError } = await client
    .from('cloudsql_sync_runs')
    .insert({
      status: 'running',
      backup_reference: options.backupReference!.trim(),
      source_counts: sourceCounts,
      destination_counts_before: destinationCounts,
      warnings: [],
    })
    .select('id')
    .single();
  if (syncRunError || !syncRun?.id) {
    return {
      ok: false, fullSchemaSynced: false, usersLinked: 0, profilesSynced: 0,
      customerAccountsSynced: 0, customerTransactionsSynced: 0, customerSupportSynced: 0,
      mirroredTables: { users: 0, cards: 0, transactions: 0, loans: 0, investments: 0, complianceCodes: 0, supportMessages: 0 },
      warnings: [`Unable to create sync recovery record: ${syncRunError?.message || 'unknown error'}`],
      message: 'Sync blocked because the recovery ledger could not record this attempt. No records were written.',
    };
  }

  const uidByUserId = new Map<number, string>();
  let usersLinked = 0;
  let profilesSynced = 0;

  for (const row of cloudUsers) {
    const cleanEmail = row.email.trim().toLowerCase();
    const uid = (row.uid?.trim() && knownAuthUids.has(row.uid.trim()) ? row.uid.trim() : '') || authByEmail.get(cleanEmail) || '';

    // Never create accounts with unknown temporary passwords and never mutate the source database.
    if (!uid) {
      warnings.push(`No existing Supabase Auth account matched legacy user record ${row.id}; linked profile and customer dashboard rows will be skipped.`);
    }

    if (uid) {
      uidByUserId.set(row.id, uid);
      if (row.uid !== uid) {
        usersLinked += 1;
      }

      const { error: profErr } = await client.from('profiles').upsert(
        {
          id: uid,
          full_name: row.fullName,
          phone: row.phone,
          county: row.county,
          country: row.country,
          home_address: row.homeAddress,
          city: row.city,
          state: row.state,
          postal_code: row.postalCode,
          date_of_birth: row.dateOfBirth,
          occupation: row.occupation,
          account_type: row.accountType,
          preferred_currency: row.preferredCurrency,
          preferred_language: row.preferredLanguage,
        },
        { onConflict: 'id' }
      );
      if (!profErr) {
        profilesSynced += 1;
      } else {
        warnings.push(`Profile sync skipped for ${cleanEmail}: ${profErr.message}`);
      }
    }
  }

  // 2. Sync into existing Supabase customer_accounts / customer_transactions / customer_support_messages
  let customerAccountsSynced = 0;
  let customerTransactionsSynced = 0;
  let customerSupportSynced = 0;

  const hasCustomerAccounts = await tableExistsInSupabase(client, 'customer_accounts');
  const accountIdByUserId = new Map<number, string>();

  if (hasCustomerAccounts) {
    for (const row of cloudUsers) {
      const uid = uidByUserId.get(row.id);
      if (!uid) continue;
      const active = getUserActiveCurrencyBalance({
        preferredCurrency: row.preferredCurrency as CurrencyCode,
        balanceUsd: row.balanceUsd,
        balanceEur: row.balanceEur,
        balanceJpy: row.balanceJpy,
        balanceKrw: row.balanceKrw,
      });

      const { data: upsertedAcct, error: acctErr } = await client
        .from('customer_accounts')
        .upsert(
          {
            user_id: uid,
            account_label: row.accountType || 'Private Checking',
            account_reference: row.accountNumber,
            currency: active.currency,
            balance: Number(active.balance),
            status: row.status,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'account_reference' }
        )
        .select('id')
        .maybeSingle();

      if (!acctErr && upsertedAcct?.id) {
        accountIdByUserId.set(row.id, upsertedAcct.id);
        customerAccountsSynced += 1;
      } else if (acctErr) {
        warnings.push(`Account sync warning (${row.accountNumber}): ${acctErr.message}`);
      }
    }
  }

  const hasCustomerTxs = await tableExistsInSupabase(client, 'customer_transactions');
  if (hasCustomerTxs) {
    const txRows = cloudTransactions
      .map((tx) => {
        const uid = uidByUserId.get(tx.userId);
        const accountId = accountIdByUserId.get(tx.userId);
        if (!uid || !accountId) return null;
        return {
          account_id: accountId,
          user_id: uid,
          reference: tx.reference,
          transaction_type: tx.type,
          currency: tx.currency,
          amount: Number(tx.amount),
          description: tx.description,
          status: tx.status,
          created_at: tx.createdAt ? tx.createdAt.toISOString() : new Date().toISOString(),
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (txRows.length > 0) {
      const { error: txErr } = await client
        .from('customer_transactions')
        .upsert(txRows, { onConflict: 'reference' });
      if (!txErr) {
        customerTransactionsSynced = txRows.length;
      } else {
        warnings.push(`Customer transactions sync warning: ${txErr.message}`);
      }
    }
  }

  const hasCustomerSupport = await tableExistsInSupabase(client, 'customer_support_messages');
  if (hasCustomerSupport && cloudSupport.length > 0) {
    const { data: existingSupaSupport } = await client
      .from('customer_support_messages')
      .select('user_id, subject, message');
    const existingKeys = new Set(
      (existingSupaSupport || []).map(
        (m: { user_id: string; subject: string; message: string }) =>
          `${m.user_id}::${m.subject}::${m.message}`
      )
    );
    const toInsert = cloudSupport
      .map((sm) => {
        const uid = uidByUserId.get(sm.userId);
        if (!uid) return null;
        const key = `${uid}::${sm.subject}::${sm.message}`;
        if (existingKeys.has(key)) return null;
        existingKeys.add(key);
        return {
          user_id: uid,
          subject: sm.subject,
          message: sm.message,
          status: sm.status,
          admin_reply: sm.adminReply ?? null,
          created_at: sm.createdAt ? sm.createdAt.toISOString() : new Date().toISOString(),
          replied_at: sm.repliedAt ? sm.repliedAt.toISOString() : null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (toInsert.length > 0) {
      const { error: supErr } = await client.from('customer_support_messages').insert(toInsert);
      if (!supErr) {
        customerSupportSynced = toInsert.length;
      } else {
        warnings.push(`Customer support sync warning: ${supErr.message}`);
      }
    }
  }

  // 3. Mirror full Cloud SQL banking tables if 20261212090000_cloudsql_full_schema_sync.sql is applied
  const fullSchemaReady = destinationReady;

  const mirroredTables = {
    users: 0,
    cards: 0,
    transactions: 0,
    loans: 0,
    investments: 0,
    complianceCodes: 0,
    supportMessages: 0,
  };

  if (fullSchemaReady) {
    if (cloudUsers.length > 0) {
      const { error } = await client.from('users').upsert(
        cloudUsers.map((u) => buildSupabaseUserMirrorRow(u, uidByUserId.get(u.id) ?? u.uid)),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.users = cloudUsers.length;
      else warnings.push(`Full users sync error: ${error.message}`);
    }

    if (cloudCards.length > 0) {
      const { error } = await client.from('cards').upsert(
        cloudCards.map((c) => ({
          id: c.id,
          user_id: c.userId,
          card_type: c.cardType,
          // Never copy full PAN or CVV into the destination mirror.
          card_number: c.cardNumber ? `••••••••••••${c.cardNumber.slice(-4)}` : '',
          expiry_date: c.expiryDate,
          cvv: '',
          cardholder_name: c.cardholderName,
          status: c.status,
          daily_limit: c.dailyLimit,
          created_at: c.createdAt ? c.createdAt.toISOString() : new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.cards = cloudCards.length;
      else warnings.push(`Full cards sync error: ${error.message}`);
    }

    if (cloudTransactions.length > 0) {
      const { error } = await client.from('transactions').upsert(
        cloudTransactions.map((t) => ({
          id: t.id,
          user_id: t.userId,
          reference: t.reference,
          type: t.type,
          currency: t.currency,
          amount: t.amount,
          recipient_name: t.recipientName ?? null,
          recipient_account: t.recipientAccount ?? null,
          bank_name: t.bankName ?? null,
          description: t.description,
          status: t.status,
          created_at: t.createdAt ? t.createdAt.toISOString() : new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.transactions = cloudTransactions.length;
      else warnings.push(`Full transactions sync error: ${error.message}`);
    }

    if (cloudLoans.length > 0) {
      const { error } = await client.from('loans').upsert(
        cloudLoans.map((l) => ({
          id: l.id,
          user_id: l.userId,
          amount: l.amount,
          currency: l.currency,
          term_months: l.termMonths,
          interest_rate: l.interestRate,
          purpose: l.purpose,
          status: l.status,
          created_at: l.createdAt ? l.createdAt.toISOString() : new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.loans = cloudLoans.length;
      else warnings.push(`Full loans sync error: ${error.message}`);
    }

    if (cloudInvestments.length > 0) {
      const { error } = await client.from('investments').upsert(
        cloudInvestments.map((inv) => ({
          id: inv.id,
          user_id: inv.userId,
          plan_name: inv.planName,
          asset_class: inv.assetClass,
          currency: inv.currency,
          amount_invested: inv.amountInvested,
          apy_percent: inv.apyPercent,
          status: inv.status,
          created_at: inv.createdAt ? inv.createdAt.toISOString() : new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.investments = cloudInvestments.length;
      else warnings.push(`Full investments sync error: ${error.message}`);
    }

    if (cloudCompliance.length > 0) {
      const { error } = await client.from('compliance_codes').upsert(
        cloudCompliance.map((cc) => ({
          id: cc.id,
          user_id: cc.userId,
          code_type: cc.codeType,
          code_value: cc.codeValue,
          fee_amount: cc.feeAmount,
          fee_currency: cc.feeCurrency,
          payment_status: cc.paymentStatus,
          payment_bank_name: cc.paymentBankName ?? null,
          payment_account_name: cc.paymentAccountName ?? null,
          payment_account_number: cc.paymentAccountNumber ?? null,
          payment_routing_info: cc.paymentRoutingInfo ?? null,
          payment_instructions: cc.paymentInstructions ?? null,
          payment_reference: cc.paymentReference ?? null,
          paid_at: cc.paidAt ? cc.paidAt.toISOString() : null,
          note: cc.note ?? null,
          is_active: cc.isActive,
          used_at: cc.usedAt ? cc.usedAt.toISOString() : null,
          created_at: cc.createdAt ? cc.createdAt.toISOString() : new Date().toISOString(),
        })),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.complianceCodes = cloudCompliance.length;
      else warnings.push(`Full compliance codes sync error: ${error.message}`);
    }

    if (cloudSupport.length > 0) {
      const { error } = await client.from('support_messages').upsert(
        cloudSupport.map((sm) => ({
          id: sm.id,
          user_id: sm.userId,
          sender_role: sm.senderRole,
          subject: sm.subject,
          message: sm.message,
          admin_reply: sm.adminReply ?? null,
          status: sm.status,
          created_at: sm.createdAt ? sm.createdAt.toISOString() : new Date().toISOString(),
          replied_at: sm.repliedAt ? sm.repliedAt.toISOString() : null,
        })),
        { onConflict: 'id' }
      );
      if (!error) mirroredTables.supportMessages = cloudSupport.length;
      else warnings.push(`Full support messages sync error: ${error.message}`);
    }

    const { error: seqError } = await client.rpc('sync_cloudsql_sequences');
    if (seqError) {
      warnings.push(`Sequence alignment skipped: ${seqError.message}`);
    }
  } else {
    warnings.push(
      'Run supabase/migrations/20261212090000_cloudsql_full_schema_sync.sql in your Supabase SQL Editor to enable full cards, loans, investments, and compliance table mirroring.'
    );
  }

  const postSyncCounts = Object.fromEntries(await Promise.all(
    mirrorTableNames.map(async (table) => [table, await exactTableCount(client, table)] as const)
  )) as Record<string, number | null>;
  for (const table of mirrorTableNames) {
    const actual = postSyncCounts[table];
    const expected = sourceCounts[table];
    if (actual === null || actual < expected) {
      warnings.push(`Row-count reconciliation failed for ${table}: expected at least ${expected}, destination reports ${actual ?? 'unavailable'}.`);
    }
  }

  const ledgerStatus = warnings.length === 0 ? 'completed' : 'partial';
  const { error: ledgerUpdateError } = await client
    .from('cloudsql_sync_runs')
    .update({
      status: ledgerStatus,
      destination_counts_after: postSyncCounts,
      warnings,
      finished_at: new Date().toISOString(),
    })
    .eq('id', syncRun.id);
  if (ledgerUpdateError) {
    warnings.push(`Recovery ledger finalization failed: ${ledgerUpdateError.message}. Treat this attempt as interrupted and reconcile before retrying.`);
  }

  const message = warnings.length === 0
    ? `Sync completed and mirror-table row-count checks passed. Backup reference: ${options.backupReference?.trim()}.`
    : `Sync is incomplete or requires review. The recovery ledger records this attempt where available. Some tables may have been written; retry deterministic upserts only after reviewing counts and warnings. Do not cut over.`;

  return {
    ok: warnings.length === 0,
    fullSchemaSynced: fullSchemaReady,
    usersLinked,
    profilesSynced,
    customerAccountsSynced,
    customerTransactionsSynced,
    customerSupportSynced,
    mirroredTables,
    warnings,
    message,
  };
}
