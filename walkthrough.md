# Security Summary

**Verified Review Date:** 2026-12-10
**Scope:** Full-stack audit across the Express API (`server.ts`), PostgreSQL persistence (`src/db/bankingRepo.ts`, `src/db/schema.ts`), authentication & rate-limiting middleware (`src/middleware/auth.ts`, `src/middleware/rateLimit.ts`), pure banking engine (`src/utils/bankingEngine.ts`), React Client & Admin UI (`src/components/**`), and downloadable PHP/MySQL bundle (`src/utils/phpMysqlBundle.ts`).
**Resolved Findings:** 6 resolved, 0 open critical/high risks.

### Issues Resolved

| Area | Finding | Resolution |
| --- | --- | --- |
| Numerical Input Validation | `Number("abc") <= 0` evaluated to `false`, allowing `NaN` or non-finite inputs to pass initial validation on loan, balance adjustment, bill, and investment routes. | Added `parsePositiveFiniteAmount` and `parsePositiveIntId` in `src/utils/bankingEngine.ts` and enforced them across every financial endpoint and `:id` route parameter in `server.ts` and `src/db/bankingRepo.ts`. |
| Transaction Concurrency | Multi-step balance debits, FX switches, investment redemptions, loan disbursements, and pending deposit/withdrawal approvals lacked row-level locking inside database transactions. | Added PostgreSQL `SELECT ... FOR UPDATE` row locks (`.for('update')`) inside `db.transaction` blocks across `updateUserPreferences`, `switchUserCurrency`, `updateUserProfile`, `executeUserTransfer`, `payUserBill`, `createInvestmentPosition`, `redeemInvestmentPosition`, `adminAdjustUserBalance`, `adminProcessLoan`, and `adminProcessPendingTransaction`. |
| Brute-Force Protection | Sign-in, registration, admin login/claim, assistant chat, and 6-digit wire clearance verification routes had no per-client request throttling. | Created sliding-window rate limiter (`src/middleware/rateLimit.ts`) with bounded memory eviction and applied throttling to `/api/auth/login`, `/api/accounts/register`, `/api/admin/login`, `/api/admin/claim`, `/api/transfers/verify-clearance`, and `/api/assistant/chat`. |
| Blocked Account Session Enforcement | Previously issued bearer tokens remained usable for blocked accounts on read/profile/currency endpoints, and blocked users needed strict rejection at sign-in. | Enforced `row.status === 'blocked'` rejection in `authenticateClientUser` and `BlockedAccountError` (HTTP `403`) in `resolveAuthenticatedClient` across all authenticated user endpoints. |
| Code Generation & Delivery | Compliance code/card digit generation relied on `Math.random()`, and an earlier draft introduced outbound SMTP email delivery of clearance codes. | Upgraded `randomDigits` to Web Crypto CSPRNG (`crypto.getRandomValues`), removed `src/utils/emailService.ts`, and delivered unlocked `COT`, `TAX`, and `IMF` codes strictly inside the authenticated client's account (Portal & Support Desk inbox) with `LOCKED-UNPAID` masking until paid. |
| Exported PHP/MySQL Template | `api/transfer.php` performed balance and clearance-code checks outside an atomic database transaction, lacked secure cookie defaults, and omitted POST/ID guards in `api/admin_action.php`. | Wrapped `api/transfer.php` checks and balance debit in `$pdo->beginTransaction()` + `FOR UPDATE`, hardened `includes/auth.php` session cookies and blocked-account checks, and added HTML escaping (`ENT_QUOTES`, `UTF-8`). |

### Safeguards Verified

| Control | Verification Status |
| --- | --- |
| Password & Session Security | Passwords hashed with per-user 16-byte random salt via `crypto.scryptSync` and verified with `crypto.timingSafeEqual`; HMAC-SHA256 bearer tokens enforce expiration and role isolation (`requireUserSession` / `requireAdminSession`). |
| Server-Side Secret Isolation | `GEMINI_API_KEY` and `ADMIN_PASSCODE` are used exclusively inside `server.ts` and `src/utils/geminiAssistant.ts`; no private keys or credentials appear in client `src/` components. |
| HTTP Security Headers & Size Bounds | `X-Powered-By` disabled; `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and HTTPS HSTS headers configured; profile uploads restricted to validated image data URLs under 2 MB with strict text field length caps. |
| Automated Test Coverage | Unit tests in `src/utils/bankingEngine.test.ts` pass (`node:test`), verifying scrypt hashing, HMAC tamper detection, `COT -> TAX -> IMF` clearance rules, `parsePositiveFiniteAmount`, `parsePositiveIntId`, and `SlidingWindowRateLimiter`. |

---

## PoC Verification

### 1. Financial Amount & Identifier Parsing (`NaN` / Negative / Overflow Rejection)
- **Scenario:** Submitting malformed amounts (`"abc"`, `NaN`, `Infinity`, `-50`, `0`, `1e12`) or non-integer `:id` route parameters (`"abc"`, `"-1"`, `"1.5"`).
- **Trace:** `POST /api/loans`, `POST /api/transfers/wire`, `POST /api/investments`, `POST /api/admin/users/:id/balance`, and `:id` routes call `parsePositiveFiniteAmount(...)` and `parsePositiveIntId(...)` prior to any database mutation. Both return `null`, causing immediate HTTP `400` JSON responses without touching PostgreSQL. Verified by unit tests in `src/utils/bankingEngine.test.ts`.

### 2. Concurrent Transfer / Redemption Double-Spend Prevention
- **Scenario:** Simultaneous `POST /api/transfers/wire` or `POST /api/investments/:id/redeem` requests racing against a single balance or active position.
- **Trace:** In `src/db/bankingRepo.ts`, `executeUserTransfer`, `redeemInvestmentPosition`, `adminProcessLoan`, and `adminProcessPendingTransaction` open `db.transaction(...)` and issue `.for('update')` row locks on the `users` and target `complianceCodes` / `investments` / `loans` / `transactions` rows. Concurrent transactions serialize on the PostgreSQL row lock; the second transaction reads the already-debited balance or updated `'redeemed'` / `'completed'` status and aborts cleanly with an insufficient-balance or non-active error.

### 3. Blocked Account Access Revocation
- **Scenario:** A client with an active bearer token is set to `blocked` by an administrator and attempts `GET /api/me` or `PATCH /api/me/profile`, or attempts a fresh `POST /api/auth/login`.
- **Trace:** `authenticateClientUser` rejects `status === 'blocked'` at login, and `resolveAuthenticatedClient` checks `user.status === 'blocked'` on every request carrying a valid JWT/HMAC token, throwing `BlockedAccountError` mapped by `handleRouteError` to HTTP `403`.

### 4. Brute-Force Rate Limiting on Auth & Clearance Verification
- **Scenario:** Repeated rapid requests to `POST /api/auth/login`, `POST /api/admin/login`, or `POST /api/transfers/verify-clearance`.
- **Trace:** `SlidingWindowRateLimiter` records request timestamps per client key (`IP:email`, `IP`, or `userId`). Once `maxRequests` is exceeded within `windowMs`, `createRateLimitMiddleware` returns HTTP `429` with a `Retry-After` header. Verified via deterministic timestamp progression in `src/utils/bankingEngine.test.ts`.

### 5. In-Account Clearance Code Delivery & Unpaid Code Masking
- **Scenario:** Inspecting `GET /api/me` payload while `COT` / `TAX` / `IMF` codes exist in `'unpaid'`, `'payment_submitted'`, and `'paid'` states.
- **Trace:** `getUserDashboardData` passes every compliance code through `maskUnpaidComplianceCode`. Unpaid and pending-verification codes return `'LOCKED-UNPAID'` so codes cannot be read before admin verification; once marked `'paid'`, the CSPRNG-generated code is delivered to the client's account (`Clearance & Admin Settlement Desk` and Support Desk inbox) with one-click copy support and no outbound email transmission.
