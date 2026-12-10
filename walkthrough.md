# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Tenant Data Access | `server.ts` | 772 | Authenticated users shared global arrays for vault files, alerts, findings, AI assistant messages, orders, and workspace drafts. | High | Fixed | Segregated state into isolated `TenantBucket` partitions keyed by `tenantId` plus strict `ownerId` checks (`canAccessUserOwnedItem`) across every REST route and AI context builder. |
| Authentication Bypass & Hardcoded Credentials | `server.ts` / `src/pages/Login.tsx` | 1178 | Login accepted hardcoded demo/SSO passwords and forged SSO flags without verifying identity credentials. | High | Fixed | Removed all hardcoded bypasses, enforced salted `scrypt` password verification (`verifyScryptHash`), added one-time primary admin bootstrap (`/api/auth/claim-admin`), Google OAuth verification (`/api/auth/sso-google`), and isolated sandbox demo accounts. |
| Duplicate Signup Account Overwrite | `server.ts` / `src/pages/Signup.tsx` | 3010 | New registrations could overwrite or share another user's enclave state and omitted enforcing a real passphrase. | High | Fixed | Enforced `>= 8` char passphrase validation, returned HTTP `409` for duplicate emails, and provisioned a dedicated `tnt_*` isolated tenant for every new signup. |
| Session Token Exposure in Web Storage | `src/services/skyguardApi.ts` / `src/features/auth/AuthContext.tsx` | 14 | Session bearer tokens and user profile objects were stored in `localStorage` and `sessionStorage`. | High | Fixed | Moved auth tokens strictly into memory, issued `HttpOnly` `SameSite=Lax` `sg_session` cookies on the server (`setSessionCookie`), and purged legacy storage keys on boot and logout. |
| Cross-Site Request Forgery on Cookie Sessions | `server.ts` | 1022 | Cookie-authenticated state mutations lacked an origin and custom-header check. | Medium | Fixed | Added an origin/referer verification and required the `X-Requested-With: SkyGuard-Client` header on cookie-authenticated write requests. |
| Password Reset Token Disclosure & Bypass | `server.ts` / `src/pages/ForgotPassword.tsx` / `src/pages/ResetPassword.tsx` | 3128 | Password reset used a hardcoded fallback token and could reset credentials without validating token ownership. | High | Fixed | Generated single-use random tokens stored as SHA-256 hashes with a 15-minute TTL, verified with `timingSafeEqual`, revoked all prior sessions (`revokeAllUserSessions`), and returned a uniform HTTP response without leaking tokens. |
| Privilege Escalation via Role Switching | `server.ts` | 1436 | Any session could escalate its own role to `owner` via `/api/auth/role`. | High | Fixed | Recorded immutable `baseRole` per user and denied any role switch whose rank exceeds the account's `baseRole`. |
| Unbounded Read-Only Role Writes | `server.ts` | 808 | Write and admin endpoints only verified authentication without blocking `viewer` accounts or non-admin exports. | High | Fixed | Added `requireWriteRole` on state-modifying endpoints and `requireAdminRole` on sensitive endpoints such as `/api/skyguard/backup/export` and threshold/API-key administration. |
| Server-Side Request Forgery (SSRF) | `server.ts` | 865 | Outbound webhook tests and webhook registration accepted arbitrary internal/loopback/metadata IP URLs. | High | Fixed | Added `validateSafeOutboundWebhookUrl` enforcing HTTPS/HTTP only, blocking localhost, private IPv4/IPv6 ranges, and cloud metadata IPs after DNS resolution, with manual redirect handling. |
| Path Traversal in Vault Storage | `server.ts` | 834 | File downloads, scans, and deletions trusted stored file path strings directly. | Medium | Fixed | Confined every disk file operation through `resolveSafeVaultFilePath` anchored strictly inside `VAULT_UPLOAD_DIR`. |
| Unsafe External URL Attributes | `src/pages/WhiteLabel.tsx` | 39 | User-editable logo and custom legal link fields were bound directly to `<img>` and `<a>` tags without scheme checks. | Medium | Fixed | Filtered URLs through `safeHttpUrl` so only `http:` and `https:` URLs are rendered, blocking `javascript:` or unsafe schemes. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & AI Access | `server.ts` | `GEMINI_API_KEY` stays strictly server-side inside `getServerGeminiClient()` and is never exposed in client bundles. |
| AI Assistant Context Scoping | `server.ts` | `/api/skyguard/assistant/chat` filters findings, vault documents, emails, and message history strictly to the signed-in caller's `tenantId` and `userId`. |
| Unauthenticated API Surface | `server.ts` | Global `/api` guard rejects unauthenticated requests with `401` across all private endpoints while `/api/health` exposes only sanitized operational booleans. |
| Cross-User Cache Isolation | `src/features/auth/AuthContext.tsx` | User-scoped local draft caches are wiped immediately on sign-out and whenever the authenticated user ID changes. |

## PoC Verification

### 1. Cross-Tenant File & Data Isolation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Data Access |
| Impact | High |
| Affected File | `server.ts:772` (`getTenantBucket`, `canAccessUserOwnedItem`, `/api/vault/items/:id/download`) |
| Test Scenario | User A (`alice@tenant-a.example`) uploads `alice-secret.txt` (`TOP_SECRET_ALICE_CANARY_99123`), logs a finding, analyzes an email, saves workspace UI state, creates an alert, and places an order; User B (`bob@tenant-b.example`) requests Alice's vault item IDs, searches for `ALICE`, downloads the file, queries findings/emails/orders/assistant/audit logs, and exports a backup. |

#### How It Was Fixed
State collections live inside per-tenant buckets created on signup or sandbox launch, and every item lookup filters by both `tenantId` and `ownerId` before returning data or allowing downloads, scans, updates, or deletions.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User B sends `GET /api/vault/items/<aliceItemId>/download` with User B's valid session. | Request enters download handler at `server.ts:2726` |
| 2 | `getTenantBucket(authUser)` resolves User B's isolated bucket; `canAccessUserOwnedItem` checks tenant and owner IDs (`server.ts:2734`). | Item is absent / ownership fails |
| 3 | Server responds with HTTP `404` / `403`, and User B's `/api/skyguard/knowledge/search`, `/api/skyguard/backup/export`, `/api/checkout/orders`, and `/api/skyguard/assistant/chat` omit all User A records. | **Handled Safely** |

#### Conclusion
**Fix Verified** — A signed-in user in one tenant cannot read, search, export, download, modify, or prompt the AI assistant about another user's files or records.

---

### 2. Authentication Bypass & Session Hijacking
#### Summary
| Field | Value |
|---|---|
| Issue Type | Hardcoded Credential Login & Storage Token Exposure |
| Impact | High |
| Affected File | `server.ts:1178`, `src/services/skyguardApi.ts:14` |
| Test Scenario | Client submits legacy password `SkyGuard-Sovereign-2026!` to `/api/auth/login`, submits a forged token to `/api/auth/sso-google`, reloads an authenticated session via `HttpOnly` cookie only, and sends a cookie-authenticated `POST` without `X-Requested-With` from an untrusted `Origin`. |

#### How It Was Fixed
Removed all hardcoded password and SSO token bypasses in favor of salted `scrypt` verification, verified Google OAuth userinfo calls, `HttpOnly` `sg_session` cookies, in-memory-only client tokens, and CSRF checks on cookie-authenticated mutations.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Login receives `SkyGuard-Sovereign-2026!` at `server.ts:1178` or forged token at `server.ts:1273`. | Rejected via `verifyScryptHash` / Google userinfo verification (`401`) |
| 2 | Legitimate `GET /api/auth/session` with `Cookie: sg_session=...` hits `resolveSessionFromRequest` (`server.ts:959`). | Session restores cleanly (`200`) with zero tokens in `localStorage` |
| 3 | Cookie-only `POST /api/vault/upload` with `Origin: https://evil-csrf-attacker.example` and no `X-Requested-With` hits `server.ts:1022`. | Blocked with HTTP `403` |

#### Conclusion
**Fix Verified** — Hardcoded credentials fail, sessions survive reloads via `HttpOnly` cookies, and cross-site cookie mutations are rejected.

---

### 3. Privilege Escalation & Read-Only Enforcement
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Bounds & Write Protection |
| Impact | High |
| Affected File | `server.ts:808`, `server.ts:1436`, `server.ts:5876` |
| Test Scenario | A `viewer` session attempts to elevate itself to `owner` via `POST /api/auth/role`, upload a vault file, create a security finding, run E2E encryption checks, and export a full backup. |

#### How It Was Fixed
Bound each account to an immutable `baseRole` enforced during role switches and added `requireWriteRole` and `requireAdminRole` guards on mutation and administrative endpoints.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Viewer sends `POST /api/auth/role` with `{ "role": "owner" }` to `server.ts:1436`. | `ROLE_RANK[nextRole] > ROLE_RANK[maxAllowedRole]` returns HTTP `403` |
| 2 | Viewer sends `POST /api/vault/upload`, `POST /api/skyguard/security/findings`, `POST /api/e2e/execute`, and `GET /api/skyguard/backup/export`. | `requireWriteRole` (`server.ts:808`) and `requireAdminRole` (`server.ts:821`) reject all requests (`403`) |

#### Conclusion
**Fix Verified** — Lower-privileged users cannot elevate roles or perform unauthorized writes or exports.

---

### 4. Password Reset Token Forgery & SSRF on Webhooks
#### Summary
| Field | Value |
|---|---|
| Issue Type | Insecure Password Recovery & Outbound SSRF |
| Impact | High |
| Affected File | `server.ts:865`, `server.ts:3178` |
| Test Scenario | Attacker submits static token `tk_rec_8910482_live` to `/api/auth/reset-password`, rotates credentials via authenticated flow to test old session revocation, and sends `http://169.254.169.254/latest/meta-data/`, `http://127.0.0.1:3000/api/health`, and `http://localhost:8080/admin` to webhook endpoints. |

#### How It Was Fixed
Replaced the static reset token with hashed single-use random tokens (`crypto.timingSafeEqual`) that revoke all prior user sessions upon password rotation, and restricted webhook URLs to public non-reserved hosts verified after DNS lookup.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/reset-password` receives `tk_rec_8910482_live` (`server.ts:3178`). | SHA-256 hash fails token match; rejected with `400` |
| 2 | Valid authenticated rotation completes at `server.ts:3222` and calls `revokeAllUserSessions(targetUser.id)`. | Prior bearer token fails with `401` |
| 3 | `POST /api/automation/webhook/test` and `POST /api/integrations/webhooks` call `validateSafeOutboundWebhookUrl` (`server.ts:865`). | Metadata IP, loopback IP, and `localhost` blocked with `400` |

#### Conclusion
**Fix Verified** — Static reset tokens are rejected, password rotation invalidates existing sessions, and private/metadata webhook destinations are blocked.
