# dbscope

**Read-only database schema inspector for PostgreSQL (NeonDB & Supabase) and MongoDB.**

`dbscope` lets developers inspect database catalogs, table structures, constraints, indexes, foreign-key relationships, RLS policies, and inferred document schemas without ever storing target connection strings or target database contents.

---

## Key Features

- **Zero-Persistence Architecture** — Target connection URIs live strictly in memory for the active request/session, are never persisted to disk or database, and auto-clear on idle (`15 min`) or hidden tab (`5 min`).
- **PostgreSQL Introspection (Neon & Supabase)** — Inspects schemas, tables, views, materialized views, columns, `PK`/`FK`/`CHECK` constraints, indexes, triggers, RLS policies, interactive ERD graphs (`@xyflow/react`), and synthetic type-based example row previews. Supports direct (`5432`) and Supavisor pooler (`5432` / `6543`) connections, grouping Supabase managed schemas cleanly.
- **MongoDB Introspection** — Inspects databases, collections, validators, indexes, estimated document counts, and on-demand `$sample` field type/presence inference.
- **Developer Exports** — Generates SQL DDL, Drizzle (`pg-core`), Prisma, TypeScript, Mongoose, Markdown + ERD, and JSON schema exports directly in the browser.
- **Hardened Security Model** — Strict URI parsing, SSRF host suffix & port allowlisting, DNS resolution with IP pinning, TLS verification (`rejectUnauthorized: true` + SNI), read-only transactions (`BEGIN READ ONLY`), Upstash Redis rate limiting, and Better Auth with mandatory TOTP 2FA (see [docs/SECURITY.md](docs/SECURITY.md)).
- **Super Admin Console (`/admin`)** — User lifecycle management, metadata-only usage telemetry, append-only audit logs with IP & device details, global kill switch, and HMAC-hashed host blocklist.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript (strict)
- **Styling & UI:** Tailwind CSS v4, Base UI / shadcn, Lucide Icons, `@xyflow/react`
- **Auth & Rate Limiting:** Better Auth (sessions + TOTP 2FA), Upstash Redis & `@upstash/ratelimit`
- **App Database:** Neon PostgreSQL + Drizzle ORM
- **Target Drivers:** `pg` (PostgreSQL / Neon / Supabase), `mongodb` + `mongodb-schema`

---

## Testing Account

For quick evaluation and testing without setting up an authenticator app, the following standard user account has **2FA disabled**:

| Field | Value |
| :--- | :--- |
| **Email** | `user@dbscope.com` |
| **Password** | `UserMKBjT8Mt` |
| **Role** | `user` (access to `/inspector` and `/read-only-setup`) |

> **Note:** All other accounts (including `super_admin`) enforce mandatory password change on first login and TOTP 2FA enrollment.

---

## Getting Started

### 1. Prerequisites
- Node.js 20+
- A Neon PostgreSQL database for `dbscope` app state (`DATABASE_URL`)
- An Upstash Redis instance for rate limiting and session secondary storage

### 2. Environment Setup
Copy `.env.example` to `.env.local` and configure the required values:

```bash
cp .env.example .env.local
```

Key environment variables (see [`.env.example`](.env.example) for full details):

- `DATABASE_URL` — App database connection string
- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUDIT_HASH_PEPPER` — Auth & audit secrets (`32+` chars)
- `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_INITIAL_PASSWORD` — Initial admin seed credentials
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` — Upstash Redis credentials
- `ALLOWED_PG_HOST_SUFFIXES` — Defaults to `.neon.tech,.supabase.co,.pooler.supabase.com`
- `ALLOWED_PG_PORTS` — Defaults to `5432,6543`
- `ALLOWED_MONGO_HOST_SUFFIXES` — Defaults to `.mongodb.net`
- `ALLOWED_MONGO_PORTS` — Defaults to `27017`

### 3. Install, Migrate & Seed

```bash
npm install
npm run db:migrate
npm run db:seed
```

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Create optimized production build |
| `npm run start` | Start production server |
| `npm run typecheck` | Run TypeScript compiler check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm test` | Run Vitest unit test suite |
| `npm run db:generate` | Generate Drizzle migrations |
| `npm run db:migrate` | Apply Drizzle migrations |
| `npm run db:seed` | Seed the initial `super_admin` user |

---

## Security Documentation

For the full threat model, SSRF protections, data retention policy, and incident response runbook, see [docs/SECURITY.md](docs/SECURITY.md).
