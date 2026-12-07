# dbscope Security Architecture & Operations

## 1. Threat Model

`dbscope` accepts user-supplied PostgreSQL and MongoDB connection strings to inspect database metadata. The primary threats mitigated by design are:

1. **Credential exfiltration**: Target database URIs and passwords are treated as ephemeral secrets. They travel only in HTTPS `POST` bodies, live in server memory for a single request, and are never persisted or logged.
2. **SSRF & internal network pivoting**: Strict URI parsing, whole-label host suffix allowlists (`ALLOWED_PG_HOST_SUFFIXES`, `ALLOWED_MONGO_HOST_SUFFIXES`), port allowlists (`ALLOWED_PG_PORTS`, `ALLOWED_MONGO_PORTS`), IDNA/punycode rejection, CNAME internal-zone blocking, DNS resolution with public-IP-only enforcement (`ipaddr.js`), Postgres TCP IP pinning with TLS SNI (`servername` + `rejectUnauthorized: true`), and MongoDB SRV pre-validation.
3. **Unauthorized data access or mutation**: PostgreSQL runs exclusively inside `BEGIN READ ONLY ... ROLLBACK` with `default_transaction_read_only=on`, fixed hand-written catalog queries (no `pg_proc.prosrc`, `pg_authid`, `pg_shadow`, or table row reads), and strict statement/query timeouts. MongoDB runs only metadata commands and capped `$sample` (`allowDiskUse: false`, `maxTimeMS: 10000`, 8 MB byte cap), discarding sampled documents immediately without returning any field values.
4. **Account takeover & privilege escalation**: Public sign-up is disabled; 12–128 char password policy; forced temporary password change; mandatory TOTP 2FA with backup codes; 8h session expiry / 30m idle refresh; Upstash Redis progressive login lockout; server-side `requireReadyUser()` / `requireReadySuperAdmin()` guards on every protected route and API handler; Origin/Referer CSRF validation on all `POST` handlers.
5. **XSS & clickjacking**: Per-request CSP nonce via `src/proxy.ts` (`default-src 'self'`, `script-src 'self' 'nonce-…' 'strict-dynamic'`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`), `HSTS` (2 years, `includeSubDomains`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: DENY`, and `Cache-Control: no-store` on APIs and authenticated routes.

---

## 2. Data Inventory: Stored vs. Never Stored

### Stored in the app's own Neon database
- **Auth tables** (`user`, `session`, `account`, `verification`, `two_factor`): User identities, scrypt password hashes, encrypted TOTP secrets, hashed backup codes, session tokens, roles (`user` | `super_admin`), suspension state, and `dailyIntrospectionLimit`.
- **`audit_log` (append-only)**: `created_at`, `actor_user_id`, `action`, `target_user_id`, non-sensitive `metadata`, `ip_hash`, `user_agent_hash`. Protected by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger (`audit_log_immutable`).
- **`introspection_event`**: `created_at`, `user_id`, `engine` (`pg` | `mongo`), `host_hash` (32-char truncated HMAC-SHA256), `status`, coarse `error_code`, `duration_ms`, `object_count`.
- **`host_blocklist`**: `host_hash`, `created_at`, `created_by`.
- **`app_setting`**: Global `kill_switch` and `default_daily_quota`.

### Never stored anywhere (DB, Redis, logs, cookies, URLs, localStorage, sessionStorage)
- Target database URIs, passwords, or usernames
- Target database raw hostnames or IP addresses
- Target database schema contents, table/collection/column/field names, DDL, or sampled document values
- Raw driver error messages (mapped to coarse enum codes before returning or logging)

---

## 3. `super_admin` Visibility & Boundaries

- **Can see**: User accounts (name, email, role, suspension, 2FA status, quota, last login), aggregate usage counts, error code distributions, 8-char `host_hash` prefixes, append-only audit logs, global kill switch, and read-only env allowlists.
- **Cannot see**: Any target URI, raw hostname, schema metadata, table/collection/field names, or sampled data.
- **Cannot do**: Create or promote another `super_admin` via UI/API; impersonate users; suspend or delete themselves or the last active `super_admin`; view a user's temporary password after the one-time creation/reset dialog closes.

---

## 4. Incident Response Playbook

1. **Halt all target introspection immediately**:
   - Sign in as `super_admin` → `/admin/controls` → **Enable kill switch** (or set `app_setting` `key = 'kill_switch'`, `value = '{"enabled": true}'` directly in Neon). `secureRoute` checks the kill switch on every introspection request.
2. **Block a specific target host**:
   - `/admin/controls` → **Host blocklist** → submit the bare hostname (hashed immediately server-side).
3. **Revoke all active user sessions**:
   - Individual user: `/admin/users` → **Revoke** or **Suspend**.
   - Global emergency revocation: delete all rows from the `session` table in Neon and flush Better Auth keys in Upstash Redis.
4. **Rotate application secrets**:
   - Rotate `BETTER_AUTH_SECRET` in Vercel Production env vars (invalidates all signed cookies/sessions) and redeploy.
   - If `AUDIT_HASH_PEPPER` is compromised, rotate it in Vercel Production env vars (note: existing `host_blocklist` entries will need to be re-added under the new pepper).
   - Rotate `UPSTASH_REDIS_REST_TOKEN` and `DATABASE_URL` credentials if infrastructure access is suspected.

---

## 5. Vercel Deployment Checklist

- **Environment variables**: Scope `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_INITIAL_PASSWORD`, `AUDIT_HASH_PEPPER`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ALLOWED_PG_HOST_SUFFIXES`, `ALLOWED_MONGO_HOST_SUFFIXES`, `ALLOWED_PG_PORTS`, `ALLOWED_MONGO_PORTS`, and `TWO_FACTOR_ISSUER` to **Production** (separate credentials for Preview/Dev). Do **not** set `ALLOW_PRIVATE_HOSTS_FOR_DEV` in Production (and `src/env.ts` hard-forces it to `false` whenever `NODE_ENV === "production"`).
- **Function region**: Pin Vercel Serverless Functions to the region closest to your app's Neon database (e.g., `iad1` for `us-east-1`, `cle1` for `us-east-2`).
- **Node.js runtime & `maxDuration`**: With Next.js 16 `cacheComponents: true`, all route handlers execute on the Node.js runtime natively (Edge runtime is disallowed). All `/api/inspector/*` routes explicitly set `export const maxDuration = 30;` (justified by initial 8s + Neon scale-to-zero 15s connect retry + bounded metadata/sampling timeouts).
- **Deployment Protection**: Enable Vercel Authentication / Deployment Protection on Preview deployments so unauthenticated previews cannot reach staging backends.
- **Log retention**: Configure minimal log retention in Vercel / log drains; confirm logs contain only coarse error codes and hashed IPs (never raw URIs or driver messages).
- **MongoDB Atlas IP allowlists**: Vercel serverless outbound IPs are **not static** by default (unless Vercel Static IPs are enabled on your plan). Inform users connecting MongoDB Atlas clusters that they will need to allowlist Vercel's static egress IPs (if configured) or temporarily allow access while inspecting, and rotate/drop the temporary read-only user afterward.
