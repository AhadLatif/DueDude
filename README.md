# DueDude

A group expense splitter for roommates, trips, and shared households built around **PKR (`Rs`)**.

**Live Demo:** [duedude.vercel.app](https://duedude.vercel.app)

DueDude tracks every bill and repayment in integer **paisas** (`100 paisas = PKR 1`). Group balances come straight from active ledger rows instead of mutable counters, and a greedy simplifier reduces debts into a short list of transfers.

## Core Features

### Accounts and Auth
- **Cookie-based sessions:** Email and password login powered by Supabase Auth and `@supabase/ssr`.
- **Cross-device email verification:** Uses `token_hash` links at `/auth/callback`, so confirmation works even when opened in a different browser or mail app.
- **Interactive demo:** Full browser-local sandbox at `/demo` (stored in `localStorage`) so visitors can explore balances, splits, and settlements before creating an account.
- **Rate limiting and cooldowns:** Distributed Upstash Redis REST limits on login, sign-up, password reset, and authenticated writes paired with live UI cooldown timers and Vercel Firewall at the Edge.
- **Account controls:** Includes `/forgot-password`, `/reset-password`, profile editing at `/profile`, and balance-gated account deletion.
- **Safe deletion:** Accounts with `PKR 0.00` net balance across all groups can be deleted. Shared ledger history stays zero-sum by clearing personal fields and renaming the profile to `"Deleted User"`.

### Groups, Invites, and Guests
- **Isolated ledgers:** Create separate groups for flats, trips, events, and shared budgets.
- **Invite links:** Group owners can generate and rotate 128-bit random tokens at `/invite/[token]`.
- **Offline members:** Add guest participants (`is_guest = true`) who do not have a DueDude account.
- **Balance-safe membership:** Members cannot leave or be removed while they still owe money or are owed money.
- **Ownership handoff:** When a sole owner leaves a group with active members left, ownership moves to the earliest-joined active member.

### Expenses and Splits
- **Six categories:** Categorize bills under `food`, `rent`, `transport`, `utilities`, `entertainment`, or `other`.
- **Equal and custom splits:** Split evenly or type exact PKR shares per participant.
- **Deterministic remainders:** Uneven equal splits assign extra paisas in sorted `user_id` order, so editing who paid never changes individual shares.
- **Strict validation:** Every write checks `sum(splits) === amount_paisa` on the server before saving.

### Balances and Settlements
- **Live math:** Calculates each member's net balance as `Total Paid - Total Share`.
- **Debt simplification:** Runs a greedy algorithm with sorted `user_id` tie-breaking to minimize transfers.
- **Settle Up records:** Logs repayments with a calendar date and optional note, warns before over-paying, and uses soft-delete plus re-record instead of in-place edits.

### History and Recovery
- **Unified feed:** Filters expenses and settlements together by date range, category, and member.
- **Deleted Items:** Soft-deleted records stay recoverable with actor attribution and one-click restore.
- **Departed member lock:** Entries involving someone who already left (`left_at`) cannot be edited, deleted, or restored.

### Mobile and Desktop Experience
- **Responsive shell:** Native `<dialog>` bottom sheets and a persistent root-level bottom navigation dock on mobile (`< lg`), paired with a collapsible two-level dark sidebar and KPI cards on desktop (`lg+`).
- **Typography:** Self-hosted `Plus Jakarta Sans` for UI text paired with `Inter` for tabular numeric figures and balances.
- **Saved layouts and pins:** Supports pinned groups (stored in PostgreSQL) and switchable `Cards`, `List`, and `Tiles` dashboard views synced with a cookie and `localStorage` to avoid load flicker.
- **Light prefetching:** Keeps the top 3 recently opened groups in `localStorage` and warms static route shells sequentially during browser idle time without triggering background database reads.

## Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| Framework | Next.js 15.5, React 19 | App Router, Server Components, Server Actions, `useOptimistic` |
| Language | TypeScript 5 | Strict static typing |
| Styling & UI | Tailwind CSS 4, Lucide, react-hot-toast | Design tokens in `src/app/globals.css`, self-hosted `Plus Jakarta Sans` + `Inter` numbers, icons, toasts |
| Database & ORM | Supabase PostgreSQL (`ap-south-1`), Drizzle ORM, `postgres` v4 | Pooled queries over Supavisor port `6543` (`prepare: false`, `max_pipeline: 1`) |
| Auth | Supabase Auth, `@supabase/ssr` | HTTP-only cookie sessions, `getClaims()`, `getUser()` |
| Rate Limiting | Vercel Firewall, Upstash Redis REST | Edge IP throttle plus zero-dependency atomic Lua limits with SHA-256 keys and fail-open fallback |
| Validation & Tests | Zod 4, Vitest 3 | Schema validation, Unicode input cleanup, unit and guard tests |
| Hosting & CI | Vercel (`bom1` Mumbai), GitHub Actions | Typecheck, lint, test, and production build checks |

## Architecture and Data Integrity

1. **Integer-paisa math**
   Currency strings are sanitized to strip commas and hidden control characters, then parsed into `BIGINT` paisas using string math. No floating-point arithmetic is used on balances or splits.

2. **Ledger-derived balances**
   Balances are aggregated from active `expenses`, `expense_splits`, and `settlements` rows (`deleted_at IS NULL`). Soft deleting or restoring any item updates balances cleanly without stale counter columns.

3. **Row locks and idempotency**
   Mutating transactions take a `SELECT ... FOR UPDATE` lock on the parent group row (`src/db/locks.ts`) so concurrent writes serialize under PostgreSQL `READ COMMITTED` isolation. Submissions carry a client `clientId` UUID to deduplicate retries, and expense edits verify `expectedUpdatedAt` to block silent overwrites.

4. **Server auth and default-deny RLS**
   Page reads verify session JWT claims via `getClaims()` and fall back to `getUser()`. All mutating Server Actions confirm the live session via `requireAuth()` (`getUser()`), enforce `requireGroupMember()` or `requireGroupOwner()`, and resolve `group_id` from the database rather than form inputs. Drizzle uses the database owner role, while all 7 public tables enable RLS with zero permissive client policies so direct browser access via Supabase Data API stays blocked.

5. **Consistent timezones**
   Date-only calendar values (`YYYY-MM-DD`) format in `UTC` so dates never shift across midnight (`src/lib/dates.ts`). Audit timestamps render in `Asia/Karachi` so server HTML matches local PKR users.

6. **Rate limiting and abuse protection**
   Vercel Firewall absorbs abusive POST bursts and `/invite/` floods at the Edge. On the server, `src/lib/rate-limit/` enforces atomic Lua fixed windows over Upstash Redis REST with SHA-256 hashed identifiers (zero raw IPs or emails stored), a 2-minute wrong-password lockout (cleared on successful login), 60-second email cooldowns on sign-up and password reset, per-user write limits (`30 / 60s`), and strict 1500ms fail-open fallback so an outage never blocks real users.


## Project Layout

```text
├── .github/workflows/ci.yml   # CI workflow (typecheck, lint, test, build)
├── docs/
│   ├── 01-approach.md         # Architecture, data model, and math design
│   ├── 02-plan.md             # Implementation plan and test matrix
│   ├── design-system/         # Color, spacing, and typography tokens
│   └── wireframes/            # Mobile-first screen wireframes
├── drizzle/                   # SQL migrations and Drizzle snapshots
├── scripts/apply-rls.mjs      # Default-deny RLS check and enforcement script
├── src/
│   ├── app/                   # App Router pages, Server Actions, route handlers
│   ├── components/            # UI primitives, sidebars, dashboard, and group views
│   ├── db/                    # Drizzle schema, Supavisor pool, locks, retry helpers
│   ├── lib/
│   │   ├── auth/              # Server auth and group permission guards
│   │   ├── demo/              # Browser-local /demo store, seed data, and selectors
│   │   ├── groups/            # Group queries, pins, view mode, MRU, history helpers
│   │   ├── ledger/            # Integer-paisa split, balance, debt math
│   │   ├── navigation/        # Sequential idle shell prefetcher and nav store
│   │   ├── observability/     # Telemetry and token URL redaction
│   │   ├── rate-limit/        # Zero-dependency Upstash Redis REST limiter and cooldowns
│   │   ├── supabase/          # Browser, server, and middleware SSR clients
│   │   └── validation/        # Zod schemas and input sanitization
│   └── middleware.ts          # Auth session refresh and route protection
├── package.json
├── pnpm-lock.yaml
└── vercel.json                # Mumbai compute region and daily keep-alive cron
```


## Local Setup

### Prerequisites
- **Node.js** `>= 22` (CI uses Node 24)
- **pnpm** `11.5.0` (pinned via `packageManager` in `package.json`)
- A **Supabase** project with PostgreSQL and Authentication enabled

### 1. Install dependencies
```bash
git clone <repository-url>
cd <repository-directory>
pnpm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```

| Variable | Purpose |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Supabase publishable key for `@supabase/ssr` |
| `DATABASE_URL` | Server-only PostgreSQL transaction pooler URL (port `6543`) |
| `NEXT_PUBLIC_APP_URL` | App base URL (`http://localhost:3000` in local dev) |
| `CRON_SECRET` | Bearer secret required by `GET /api/cron/keep-alive` |
| `UPSTASH_REDIS_REST_URL` | Optional Upstash Redis REST URL for distributed rate limits and cooldowns |
| `UPSTASH_REDIS_REST_TOKEN` | Optional Upstash Redis REST token paired with `UPSTASH_REDIS_REST_URL` |
| `DRIZZLE_LOG` | Optional dev SQL query logging (`"1"` enables, `"0"` disables) |


### 3. Configure Supabase Authentication
In **Supabase Dashboard -> Authentication -> URL Configuration**:
- Set **Site URL** to your app URL (`http://localhost:3000` locally, or `https://duedude.vercel.app` in production).
- Add `http://localhost:3000/auth/callback` (and your production `/auth/callback` URL) to **Redirect URLs**.

Under **Authentication -> Email Templates**, point verification links at `/auth/callback` with `token_hash` so cross-device verification works:
```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next={{ .RedirectTo }}">Confirm email address</a>
```
Use `type=recovery` for password resets and `type=email_change` for email changes (`type=signup` and `redirect_to` are also handled by `src/app/auth/callback/route.ts`).

For testing outside team-member limits, configure custom SMTP under **Authentication -> Emails -> SMTP Settings** and disable link tracking so verification URLs are not rewritten.

### 4. Apply migrations and start dev server
```bash
pnpm db:migrate
pnpm dev
```
Open `http://localhost:3000`.

## Scripts and Testing

| Script | Purpose |
| :--- | :--- |
| `pnpm dev` | Start local Next.js dev server with Turbopack |
| `pnpm build` | Build production bundle |
| `pnpm start` | Serve production build locally |
| `pnpm test` | Run Vitest unit and server-action guard tests |
| `pnpm test:watch` | Run Vitest in watch mode |
| `pnpm typecheck` | Run `tsc --noEmit` |
| `pnpm lint` | Run ESLint |
| `pnpm db:generate` | Generate SQL migrations from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply pending migrations in `drizzle/` |
| `pnpm db:rls` | Apply and verify default-deny RLS on all 7 public tables |

Run the full verification suite before commits:
```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```
Currently the test suite covers **32 test files** and **131 tests**. GitHub Actions (`.github/workflows/ci.yml`) runs typecheck, lint, tests, and production build on pushes to `main` and pull requests.

## Production Deployment

DueDude runs on Vercel in the **Mumbai (`bom1`)** region alongside Supabase PostgreSQL in **Mumbai (`ap-south-1`)**.
- Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL`, `NEXT_PUBLIC_APP_URL` (`https://duedude.vercel.app`), `CRON_SECRET`, and (optionally) `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` in Vercel Environment Variables.
- `vercel.json` schedules a daily cron call to `GET /api/cron/keep-alive` at `06:00 UTC` with `Authorization: Bearer <CRON_SECRET>` to keep both Supabase Postgres and Upstash Redis warm.
