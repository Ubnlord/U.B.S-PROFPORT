import type { AdminDashboardPayload, UserDashboardPayload, BankUser, BankTransaction, BankLoan, BankInvestment, SupportMessage } from '../types/banking.ts';

const numericId=(value:string)=>{let h=2166136261;for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0)%2147483647;};

export async function loadUserDashboard(userId:string) {
  const [profileRes,accountsRes,cardsRes,txRes,loansRes,investmentsRes,supportRes]=await Promise.all([
    (await import('./supabase.ts')).supabase.from('user_profiles').select('*').eq('id',userId).single(),
    (await import('./supabase.ts')).supabase.from('accounts').select('*').eq('user_id',userId).order('created_at',{ascending:true}),
    (await import('./supabase.ts')).supabase.from('payment_cards').select('*').eq('user_id',userId),
    (await import('./supabase.ts')).supabase.from('transactions').select('*').eq('user_id',userId).order('created_at',{ascending:false}).limit(100),
    (await import('./supabase.ts')).supabase.from('loans').select('*').eq('user_id',userId).order('created_at',{ascending:false}),
    (await import('./supabase.ts')).supabase.from('investments').select('*').eq('user_id',userId).order('created_at',{ascending:false}),
    (await import('./supabase.ts')).supabase.from('support_messages').select('*').eq('user_id',userId).order('created_at',{ascending:false}),
  ]);
  const failure=[profileRes,accountsRes,cardsRes,txRes,loansRes,investmentsRes,supportRes].find(x=>x.error);
  if(failure?.error) throw failure.error;
  return {profile:profileRes.data,accounts:accountsRes.data||[],cards:cardsRes.data||[],transactions:txRes.data||[],loans:loansRes.data||[],investments:investmentsRes.data||[],support:supportRes.data||[]};
}

export function toLegacyDashboard(raw:any):UserDashboardPayload {
  const p=raw.profile||{};
  const account=raw.accounts?.[0]||{};
  const user:BankUser={
    id:numericId(p.id||''),uid:p.id,email:p.email||'',fullName:p.full_name||'',role:'user',status:p.status||'active',
    preferredCurrency:p.preferred_currency||'USD',preferredLanguage:p.preferred_language||'en',
    profileImage:p.profile_image,phone:p.phone,county:p.county,country:p.country,homeAddress:p.home_address,
    city:p.city,state:p.state,postalCode:p.postal_code,dateOfBirth:p.date_of_birth,occupation:p.occupation,
    accountType:p.account_type||account.account_type||'Private Checking',accountNumber:account.account_reference||'DEMO-PENDING',
    iban:'SIMULATION ONLY',balanceUsd:account.currency==='USD'?Number(account.balance):0,
    balanceEur:account.currency==='EUR'?Number(account.balance):0,balanceJpy:account.currency==='JPY'?Number(account.balance):0,
    balanceKrw:account.currency==='KRW'?Number(account.balance):0,requireTaxCode:false,requireCotCode:false,requireImfCode:false,createdAt:p.created_at
  };
  const transactions:BankTransaction[]=(raw.transactions||[]).map((x:any)=>({id:numericId(x.id),userId:user.id,reference:x.reference,type:x.transaction_type,currency:x.currency,amount:Number(x.amount),recipientName:x.recipient_name,recipientAccount:x.recipient_reference,bankName:x.institution_name,description:x.description||'Demo transaction',status:x.status,createdAt:x.created_at}));
  const loans:BankLoan[]=(raw.loans||[]).map((x:any)=>({id:numericId(x.id),userId:user.id,amount:Number(x.amount),currency:x.currency,termMonths:x.term_months,interestRate:Number(x.interest_rate),purpose:x.purpose,status:x.status,createdAt:x.created_at}));
  const investments:BankInvestment[]=(raw.investments||[]).map((x:any)=>({id:numericId(x.id),userId:user.id,planName:x.plan_name,assetClass:x.asset_class,currency:x.currency,amountInvested:Number(x.amount_invested),apyPercent:Number(x.apy_percent),status:x.status,createdAt:x.created_at}));
  const supportMessages:SupportMessage[]=(raw.support||[]).map((x:any)=>({id:numericId(x.id),userId:user.id,senderRole:x.sender_role,subject:x.subject,message:x.message,adminReply:x.admin_reply,status:x.status,createdAt:x.created_at,repliedAt:x.replied_at}));
  return {user,cards:[],transactions,loans,investments,complianceCodes:[],supportMessages};
}
