# Security Summary

**Reviewed Files**: 7 (`server.ts`, `firestore.rules`, `src/lib/adminAuth.ts`, `src/lib/ssentezo.ts`, `src/lib/pesapal.ts`, `src/lib/momoSync.ts`, `src/components/AdminDashboardView.tsx`, plus `src/lib/csv.ts`)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Admin Endpoint Lock | `server.ts` | 1003, 1051, 1559, 1807 | Admin diagnostic, balance, and MoMo receipt API routes checked Google Admin sign-in but did not require the secondary passcode unlock token. | High | Fixed | Added `requireAdminUnlocked` middleware verifying the in-memory `X-Admin-Unlock` session token on all admin-only routes and wired the token from `AdminDashboardView.tsx`. |
| Webhook Secret in URL | `server.ts` | 1672 | `POST /api/momo/incoming` accepted `MOMO_WEBHOOK_SECRET` in URL query parameters (`?secret=`), which can leak into server or proxy logs. | Medium | Fixed | Restricted verification strictly to the `x-momo-secret` HTTP header with timing-safe comparison and added burst rate limiting (60 requests/min/IP). |
| Response Security Headers | `server.ts` | 541 | Server exposed `X-Powered-By: Express` and lacked baseline browser security headers (`nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, production `HSTS`). | Low | Fixed | Disabled `x-powered-by` and added iframe- and Google-popup-safe security headers across responses. |
| Passcode Strength & Rate Limits | `server.ts`, `AdminDashboardView.tsx` | 922, 942, 367 | First-run passcode setup allowed 4-character numeric codes, failures were only rate-limited per account ID, and unlocked sessions had no idle timeout. | Medium | Fixed | Raised new setup minimum to 8 characters with alphanumeric input support, added per-IP failure tracking alongside per-account limits, and added a 15-minute inactivity auto-lock in the Admin Dashboard. |
| List Type Validation | `firestore.rules` | 48 | `isValidStringList` only verified that the first array element was a string, leaving later items unchecked. | Medium | Fixed | Tightened validation to verify indices `0..3` are strings with max length 128 and deployed updated rules after passing ESLint. |
| Admin Security Visibility | `server.ts`, `AdminDashboardView.tsx` | 905, 2837 | Admins had no live panel showing passcode source, active sessions, failed attempts, or webhook readiness. | Low | Fixed | Added `GET /api/admin/security-overview` (flags only, never secret values) and a **Security & system readiness** card at the top of **Admin Dashboard → Settings** with a **Lock now** button. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | All payment, webhook, and passcode secrets load exclusively from server environment variables (`process.env`) and are never returned to the browser. |
| Admin Auth & Sessions | `server.ts`, `src/lib/adminAuth.ts` | Verifies Google Firebase ID tokens cryptographically (`RS256`), enforces verified admin email + hashed secondary passcode (`scrypt`), and holds unlock tokens strictly in React memory. |
| Database Rules | `firestore.rules` | Global default deny, owner/admin scoping, server timestamp checks, atomic voucher redemption transactions, and strict plan fee enforcement. |
| CSV Exports | `src/lib/csv.ts` | Neutralizes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) before download. |
| DOM Rendering | `src/` | Zero raw HTML injection sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`) found across the codebase. |
| Dev Tooling Audit | `bun.lock` | `bun audit` flagged 3 moderate advisories solely inside build/lint dev tooling (`glob` / `minimatch` via `vite-plugin-pwa`, `eslint`, and `@firebase/eslint-plugin-security-rules`), not runtime dependencies bundled into the app. |

## PoC Verification

### Unauthenticated / Locked Admin API Access
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Secondary Admin Lock Enforcement |
| Impact | High |
| Affected File | `server.ts:499` (`requireAdminUnlocked`) |
| Test Scenario | `GET /api/admin/security-overview` and `GET /api/ssentezo/balance` called without a valid Bearer token or without `X-Admin-Unlock`. |

#### How It Was Fixed
Added `requireAdminUnlocked` right after `requireAuth` on `/api/admin/security-overview`, `/api/ssentezo/balance`, `/api/ssentezo/diagnostics`, `/api/pesapal/diagnostics`, and `/api/momo/receipts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request hits protected admin route | Enters `requireAuth` (`server.ts:345`) |
| 2 | Missing/invalid Bearer token returns `401`; valid non-admin or missing `X-Admin-Unlock` hits `requireAdminUnlocked` (`server.ts:499`) | Rejected with `403` and `passcodeRequired: true` |
| 3 | Request cannot read wallet balance, diagnostics, MoMo receipts, or security overview while locked | **Handled Safely** |

#### Conclusion
**Fix Verified** - Admin data and diagnostic endpoints now require both a verified Google Admin token and an active passcode unlock session.

### Webhook Secret Leakage via URL Query String
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Credential in URL |
| Impact | Medium |
| Affected File | `server.ts:1672` (`verifyMomoSecret`) |
| Test Scenario | `POST /api/momo/incoming?secret=testvalue` without an `x-momo-secret` header. |

#### How It Was Fixed
Removed `req.query.secret` from `verifyMomoSecret` so only the `x-momo-secret` HTTP header is accepted, compared using SHA-256 digests and `crypto.timingSafeEqual`, behind a 60 req/min/IP rate limiter.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/momo/incoming?secret=testvalue` arrives | Passes through rate limiter (`server.ts:1688`) |
| 2 | `verifyMomoSecret` reads only `req.headers['x-momo-secret']` (`server.ts:1676`) | Header is empty |
| 3 | Returns `401 Invalid webhook secret` (or `503` if unset) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Query-string secrets are ignored, keeping webhook credentials out of URL logs.
