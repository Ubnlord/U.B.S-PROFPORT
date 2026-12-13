# UBS-PROFORT

Multi-currency private client portal built with React 19, TypeScript, Vite, Tailwind CSS, Supabase Auth & Row-Level Security, and Vercel serverless endpoints.

## Stack & Architecture

- **Frontend (`src/`)**: React 19 + Vite SPA supporting public marketing/FX views (`HomePage`), Supabase customer registration and login (`CreateAccountView`, `ClientLoginView`), authenticated customer account/transaction/support dashboard (`SupabaseCustomerDashboard`), and role-verified read-only admin workspace (`AdminAccessView`, `SupabaseAdminDashboard`).
- **Vercel Serverless API (`api/`)**:
  - `api/health.ts` — runtime health check
  - `api/rates.ts` — live USD/EUR/JPY/KRW FX spot feed with fallback
  - `api/assistant/chat.ts` — Gemini AI assistant endpoint (`GEMINI_API_KEY`)
  - `api/auth/migrate-legacy.ts` — optional legacy PostgreSQL-to-Supabase account migration endpoint (`SUPABASE_SERVICE_ROLE_KEY` + legacy `SQL_*` credentials)
- **Local / Node Server (`server.ts` + `appServer.ts`)**: Express server with Vite middleware for local/AI Studio preview.
- **Database Migrations (`supabase/migrations/`)**: SQL verification and RLS-protected schema for `profiles`, `customer_records`, `customer_accounts`, `customer_transactions`, and `customer_support_messages`.

## Environment Variables

Copy `.env.example` for local development and set the same variables in Vercel **Settings -> Environment Variables**:

- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable (anon) key for browser use
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only Supabase service-role key (never prefix with `VITE_`)
- `GEMINI_API_KEY` — Server-only key for `/api/assistant/chat`
- `SESSION_SECRET` — Recommended 32+ character secret if running legacy Express session routes in production

## Scripts

- `npm run dev` — Start local development server on port 3000
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm run test` — Run unit tests (`tsx --test src/utils/bankingEngine.test.ts`)
- `npm run build` — Build production frontend bundle (`dist/`)
