# Approach Document: DueDude (Expense Splitter Web App)

## 1. Understanding the Problem

### Target Users and Real-World Situations
When students or colleagues share day-to-day expenses, tracking everything in a WhatsApp chat or a phone notes app breaks down fast. Messages get buried, people forget whether a small transfer was already paid, and nobody wants to be the person nagging roommates over PKR 450.

This app is built around three common situations we see regularly in university and daily life:
1. **Hostel / Flat Roommates (e.g., "Hostel Room 12"):** Four roommates sharing monthly utility bills, Wi-Fi, drinking water cans, and late-night grocery runs. Expenses happen all month, different people pay each time, and roommates usually settle up when pocket money or salaries arrive at the start of the month. They need category and date filters to check where money went and a clear running balance.
2. **Friends on a Trip (e.g., "Murree Weekend Trip"):** One friend pays PKR 18,000 upfront for the hotel, another pays PKR 6,500 for fuel and tolls, and someone else covers dinner. Not everyone joins every activity (for example, two people skip chairlift tickets), so some expenses apply only to a subset of the group. At the end of the trip, everyone wants the shortest list of bank/Raast transfers so they can clear all dues in minutes.
3. **University / Office Lunch Groups:** Friends ordering food together where items have different prices (one person orders a PKR 1,200 meal while another gets a PKR 450 roll). Equal splitting would be unfair here, so custom exact-amount splits are necessary.

### Product Model Decision: Choosing How Groups and Accounts Work
Before locking in the requirements, I compared three ways to structure user accounts, groups, and balances:

* **Option A: Global Friend List + Cross-Group Balance Aggregation**
  * *How it works:* Users add both individual friends (outside any group) and groups, and the system merges debts across multiple groups into one overall balance per friend, with an optional setting to toggle debt simplification on or off.
  * *Why I rejected it:* Merging debts across separate groups makes balances much harder to verify by hand, and toggling debt simplification on/off after partial settlements makes past payment paths confusing. It adds heavy UI and query complexity without helping our core use cases.
* **Option B: Link-Only Guest Access (No Accounts)**
  * *How it works:* Anyone with a shared group URL picks their name from a dropdown and adds expenses without signing up.
  * *Why I rejected it:* The assignment requires user accounts (sign up, log in, log out). Also, without real accounts, anyone with the link can pick another member's name or delete records with no accountability.
* **Option C (Chosen): Authenticated, Group-Scoped Ledger**
  * *How it works:* Every user has an authenticated account, and all expenses, splits, balances, and settlements live strictly inside a specific group. Inside each group, debt simplification is always active and organized into three focused views: **Balances & Settle Up**, **Expenses / History**, and **Members / Invites**.
  * *Why I picked it:* It meets the authentication requirement, keeps every group's math self-contained (the sum of net balances inside any group is always zero), and keeps the mobile interface simple and uncluttered.

### Core Assumptions
* **Single Currency (PKR):** All groups operate in Pakistani Rupees (PKR) with precision down to paisas (2 decimal places). Friends splitting hostel or local trip bills pay in one currency.
* **Single Payer per Expense:** Each logged expense has one member who paid the bill (`paid_by`). If two friends split payment at the counter (e.g., Ali paid PKR 2,000 and Sara paid PKR 1,000), they can log two separate expense entries. This keeps the expense form fast on mobile and avoids nested multi-payer validation bugs.
* **Trust Within a Group (With Visibility):** Any member of a group can add, edit, or delete an expense in that group, just like roommates sharing a physical notebook. Every expense records who created it and timestamps so changes aren't hidden.
* **Off-App Actual Money Transfer:** Friends pay each other in real life using cash, Raast, JazzCash, or EasyPaisa, and use **Settle Up** in the app to record that the payment happened.

### What Is Out of Scope (and Why)
1. **In-App Payment Processing (JazzCash / EasyPaisa / Raast / Stripe APIs):** Integrating real payment rails requires merchant verification, webhooks, and handling failed bank transfers. Recording manual settlements solves the actual tracking problem with zero financial risk.
2. **Multi-Currency Conversion:** Supporting USD/PKR/EUR inside one group raises questions about whether to lock exchange rates on the expense date or the settlement date. Keeping everything in PKR keeps balances exact.
3. **Non-Group 1-on-1 Expenses:** Two people who want to track shared expenses can simply create a 2-person group. Avoiding a separate "Friends" ledger cuts duplicate backend routes and UI screens in half.
4. **Leaving a Group While Owing or Being Owed Money:** Allowing a user with a non-zero balance to leave a group breaks the rule that group balances sum to zero. Instead, removing/leaving is restricted unless that member's net balance in the group is `PKR 0.00`.
5. **Stretch Features Until MVP Is Tested:** Features like CSV export, category/monthly charts, percentage/share splits, and AI receipt scanning are strictly deferred until all 7 MVP requirements pass hand-calculated and end-to-end tests.

---

## Tech Stack and Service Decisions

Every tool chosen below runs on its free tier. Instead of picking defaults blindly, I checked how each service behaves under free-tier limits (especially during deployment and grading) before locking anything in.

### 1. Frontend, Backend, and Hosting
* **Option A: Separate React (Vite) Frontend + Express REST API on Render**
  * *Why I rejected it:* Splitting frontend and backend means managing two deployments, cross-origin cookies/CORS, and duplicated validation logic. Worse, Render's free web service spins down after 15 minutes of inactivity, causing a 30–50 second freeze on the first request when someone opens the live link. Render's free Postgres also deletes itself after 30 days.

* **Option B (Chosen): Full-Stack Next.js (App Router, TypeScript, Tailwind CSS) Deployed on Vercel**
  * *Why I picked it:* Keeping the React UI and backend API routes/server actions in one Next.js repo lets both sides share the exact same TypeScript types and `Zod` validation schemas. Vercel's free hobby tier deploys straight from GitHub, and serverless functions have a short cold start (usually well under a second) instead of a container that has to boot for nearly a minute. Tailwind CSS keeps mobile-first styling (designing for a 375px phone screen first) quick and consistent.

### 2. Database and Query Layer
* **Option A: NoSQL Document Store (Firebase Firestore / MongoDB Atlas)**
  * *Why I rejected it:* Shared expenses are strictly relational (`users`, `groups`, `group_members`, `expenses`, `expense_splits`, `settlements`). Document databases make it awkward to enforce foreign keys or filter history simultaneously by date range, category, and participating member, and partial writes can easily leave splits out of sync with expenses.
* **Option B: Neon Serverless PostgreSQL**
  * *Why I rejected it:* Neon was a very close second choice because it gives 1 GB of free Postgres and auto-wakes in ~300ms instead of pausing after a week. Neon now also offers a managed auth add-on, so auth alone is not a deciding factor. What tipped it: Neon has no file storage (needed if I reach the receipt-photo stretch goal), so I would still add a separate storage provider, while Supabase gives database, auth, and storage in one project and one set of keys.
* **Option C (Chosen): Supabase PostgreSQL Accessed Server-Side via Drizzle ORM**
  * *Why I picked it:* Supabase gives real PostgreSQL (foreign keys, `CHECK` constraints), authentication, and 1 GB of file storage in one dashboard. One important catch I accounted for: the standard `supabase-js` HTTP client cannot wrap inserting an `expense` row and multiple `expense_splits` rows into a single client-side transaction without writing custom SQL stored procedures. To solve that cleanly, I am connecting **Drizzle ORM** on the Next.js server directly to Supabase's Postgres transaction pooler so every expense write runs inside an atomic `db.transaction(...)` block, and no database table is exposed directly to browser JavaScript.
  * *Handling the free-tier pause limit:* Free Supabase projects pause after 7 days of zero traffic. To make sure the database doesn't fall asleep before grading, I will add a `/api/cron/keep-alive` endpoint (`SELECT 1`) triggered once a day by a free Vercel Hobby Cron job (strictly once daily per Hobby limits) and protected with Vercel's `Authorization: Bearer <CRON_SECRET>` header so unauthenticated traffic cannot spam the database pooler.

### 3. Authentication
* **Option A: External Auth Provider Separate from the DB (e.g., Clerk / Firebase Auth + Postgres)**
  * *Why I rejected it:* Keeping auth users in a separate cloud service while expenses live in Postgres creates a data-sync problem whenever I need to join `paid_by` IDs with user names and emails.
* **Option B: Custom JWT + `bcrypt` Built from Scratch**
  * *Why I rejected it:* Completely doable, and avoids external auth limits, but writing session cookie rotation and middleware boilerplate from scratch takes away time from testing the balance math and UI flows.
* **Option C (Chosen): Supabase Auth (`@supabase/ssr` HTTP-Only Cookie Sessions + Custom Free SMTP)**
  * *Why I picked it:* Lives in the same project as my Postgres database, links directly to my public `users` profile table, and handles password hashing and session cookies cleanly in Next.js middleware.
  * *Handling the free-tier email limit:* Supabase's built-in test mail server caps outgoing emails at **2 per hour** and is meant only for addresses on the project's own team, so real users would not get their confirmation emails. Instead of disabling email verification, I am connecting **Custom SMTP** in Supabase Auth (a Gmail App Password or Brevo's free relay, roughly 300–500 emails per day). This covers Supabase's own auth emails (sign-up confirmation, password reset). It does **not** send my app's own emails: if I build email group invites (nice-to-have), my Next.js server sends them itself with the same SMTP credentials through a mail library.
  * *Redirect configuration:* Supabase's "Site URL" defaults to `localhost:3000`, so confirmation links in emails would point to my laptop. I will set the Site URL and allowed redirect URLs to the Vercel domain, and pass the `?next=` invite path through `emailRedirectTo` so a friend who signs up from an invite link lands back on that invite after confirming. The instructor's test account is created already confirmed, so no email step is needed to log in.

### 4. Testing and Diagrams
* **Unit Testing: Vitest (over Jest):** Vitest runs TypeScript files natively without extra Babel configuration, so I can test the integer-paisa split rules and debt-simplification algorithm directly as I write them.
* **Diagrams: Mermaid in Markdown:** ER diagrams and user-flow charts will be written in Mermaid inside `docs/02-plan.md` so they stay version-controlled and render directly on GitHub.

---

## 2. Breaking It Down

### Build-Order Strategy: Options Considered
* **Option A: UI-First (Build All Screens with Mock Data, Wire Backend Last)**
  * *Why I rejected it:* Building forms and pages before finalizing the split math and database transactions almost always leads to rewriting form state on the last day when custom-split validation or remainder paisas don't match what the backend expects.
* **Option B: Horizontal Layer-by-Layer (All DB, Then All APIs, Then All UI, Deploy at the End)**
  * *Why I rejected it:* Nothing is testable in a browser or on the live server until the final hours. If cookie sessions, SMTP callbacks, or connection pooler settings behave differently on Vercel than on `localhost`, discovering that right before the deadline is too risky.
* **Option C (Chosen): Core Math First → Walking Skeleton Deploy → Vertical Feature Slices**
  * *Why I picked it:* I isolate and unit-test the pure money/simplification logic first, deploy a minimal authenticated app ("walking skeleton") to Vercel early on Day 1 to verify production config, and then build complete vertical slices (database query + server validation + UI) one feature at a time. Every commit leaves the app in a working state.

### The 7 Parts and Why They Are Ordered This Way
1. **Pure Money & Debt-Simplification Module + Unit Tests (`Vitest`):** Functions for rupee-to-paisa conversion, equal splits with remainder paisas, custom split sum checks, net balances, and minimum-payment simplification. Built first because it has zero UI/DB dependencies and holds the highest logic risk.
2. **Database Schema (Drizzle), Auth + Custom SMTP, and First Vercel Deploy:** Create the SQL tables, hook up Supabase Auth with custom SMTP, add `/api/cron/keep-alive` (guarded by `CRON_SECRET`), and deploy to Vercel immediately. Doing this second proves cookies, redirects, and the Postgres transaction pooler work on the live URL from Day 1.
3. **Server-Side Group Authorization & Validation Layer:** Drizzle connects as the database owner role, and Postgres does not apply Row-Level Security to the table owner, so RLS gives my server queries no protection. Every server action therefore checks the session itself (`supabase.auth.getUser()`, which verifies the token with Supabase, not the unverified `getSession()`), then calls `requireGroupMember(userId, groupId)` and validates input with `Zod` (`paid_by` and every split participant must be active members of that group). When an action targets an existing record (edit expense `X`), the `group_id` is read **from record `X` in the database**, never taken from the request body; otherwise a member of group A could send group A's ID with an expense ID from group B. Built before feature forms so no route is accidentally left open.
4. **Groups and Member Invites (Shareable Link first, Email as Nice-to-Have):** Create groups and join via a unique invite link (`/invite/[token]` with an explicit `POST` join button and `?next=` preserved across login/sign-up). The `next` value must match `/^\/(?![/\\])/` (a single leading `/` not followed by `/` or `\`), blocking external URLs as well as protocol-relative bypasses like `//evil.com` or `/\evil.com`. Before joining, `/invite/[token]` displays only the group name and active member count, never member names, emails, or balances. Direct email invites come after the MVP. Needed before expenses because bills can only be split among joined group members.
5. **Expenses Slice (Add, Basic List, Edit, Delete):** Build the expense form (equal + custom exact splits) alongside the group expense list so editing and deleting can be tested immediately. Following collaborative group-ledger rules, any active member of the group can add, edit, or soft-delete entries (unless the entry involves a former member who already left, see Section 3), backed by visible `"Added by / Updated by"` attribution, a delete confirmation prompt, and atomic SQL transactions.
6. **Balances and Settle Up Slice:** Feed the group's expenses and settlements into the tested math module from Step 1 to show each member's net balance (`+` owed / `-` owes) and the simplified payment list. Includes one-tap pre-filled **Settle Up** recording, plus one-tap **soft-delete + re-record** in case someone mistypes a settlement (e.g., `PKR 40,000` instead of `PKR 4,000`).
7. **Unified History Filters, Mobile Polish, and Demo Account Seed:** Combine expenses and settlements into a filterable chronological feed (by **date range, category, and member**), test every screen at `375px` mobile width, and seed the pre-verified instructor test account. Stretch features are touched only after Step 7 is live and verified.

### Risky or Hard Parts and How I Will Deal With Them First
* **Indivisible Splits and Post-Settlement Edits:** Splitting `PKR 100` three ways leaves 1 leftover paisa, and editing or deleting an older expense after a settlement can flip who owes whom. I deal with this in **Step 1** using integer paisas and recalculating net balances dynamically from `(Expenses + Settlements)` rather than mutating stored balance counters, backed by unit tests before writing any UI.
* **Broken Splits When Editing Expenses:** If a 4-way expense is edited into a 3-way split, naive row updates can leave the 4th person's old split behind, or fail halfway and leave `sum(splits) !== total`. In **Step 5**, every create/edit runs inside one `db.transaction()` that validates the exact paisa sum on the server, updates the expense, deletes its previous split rows, and inserts the new splits atomically.
* **Production Auth, SMTP, and Pooler Surprises:** Default Supabase mail limits (2/hr) and serverless Postgres connection pooling (`{ prepare: false }` on port `6543`) commonly break apps during late deployment. Configuring custom SMTP and deploying the walking skeleton in **Step 2** gets those infrastructure issues out of the way on Day 1.
* **Losing Invite Context During Sign-Up:** If an unauthenticated friend opens a group invite link, gets sent to `/signup`, and lands on an empty dashboard afterward, the invite flow feels broken. In **Step 4**, the invite URL is preserved via `?next=/invite/[token]` through sign-up/login so they return straight to the group join confirmation page.

---

## 3. Data Model

### Entities and How They Fit Together
Think of the database as a shared group ledger where we record raw facts (who joined, what bills were paid, how each bill was divided, and what repayments were made) and derive everything else from those facts:

1. **`users`:** Public user profile (`id` matching the Supabase Auth UUID, `email`, `full_name`, `created_at`). Instead of attaching a hidden SQL trigger to `auth.users` (which isn't tracked cleanly in ORM migrations and can crash sign-up if metadata is missing), I run an idempotent `INSERT ... ON CONFLICT (id) DO NOTHING` strictly during Sign-Up, Login, and `/auth/callback`. Keeping it out of `requireAuth()` prevents every read-only page load from running a Postgres write, avoids row-lock contention on parallel Server Component fetches, and prevents overwriting display-name updates.
2. **`groups`:** A shared space like `"Hostel Room 12"` (`id`, `name`, `description`, `invite_token` unique random string with at least 128 bits of cryptographic entropy via `crypto.randomBytes(16).toString('base64url')`, `created_by`, `created_at`). Keeping `invite_token` separate from `groups.id` means the group owner can reset a leaked WhatsApp invite link without breaking the group's primary ID. Deleting a group is blocked unless **every member's net balance is `PKR 0.00`**, so cascade deletion cannot wipe unpaid debt. *(Shareable link is my primary MVP invite path; `group_invites` below adds optional direct email tracking.)*
3. **`group_members`:** Connects users to groups (`group_id`, `user_id`, `role` as `'owner' | 'member'`, `joined_at`, `left_at` nullable, with `UNIQUE(group_id, user_id)`).
   * *Why `role` exists:* Day-to-day bills and settlements stay collaborative for all members, while group-level destructive actions (deleting a settled group, resetting the invite link, or removing a settled-up member) require `role = 'owner'`. If the sole `'owner'` leaves (at `PKR 0.00` balance) while other active members remain, ownership automatically promotes to the earliest-joined active member (`ORDER BY joined_at ASC`) so no group is ever left ownerless. Re-joining via invite link clears `left_at = NULL` using `ON CONFLICT (group_id, user_id) DO UPDATE`.
4. **`group_invites` *(Nice-to-have alongside shareable link)*:** Tracks email invites (`id`, `group_id`, `invited_email`, `invited_by`, `token`, `status`, `expires_at`).
5. **`expenses`:** The header of a shared bill (`id`, `group_id`, `description`, `amount_paisa` as `BIGINT`, `category`, `expense_date` as `DATE`, `paid_by`, `split_type` as `'equal' | 'exact'`, `created_by`, `updated_by`, `deleted_at`, `deleted_by`, `created_at`, `updated_at`).
   * *Why `DATE` instead of a timestamp for `expense_date`:* Avoids timezone shifts where a bill logged for `"Nov 27"` in Pakistan (`UTC+5`) turns into `"Nov 26"` when stored as midnight UTC. (`created_at` still stores a full timestamp to break ties on the same day.)
   * *Why `split_type` is saved:* If someone edits an equal-split bill's total from PKR 1,200 to PKR 1,500, the Edit modal knows it was originally `'equal'` and recalculates shares automatically instead of treating it like hardcoded custom numbers.
6. **`expense_splits`:** Each participant's share of one bill (`id`, `expense_id` cascading on hard group/expense cleanup, `user_id` restricted on delete, `amount_paisa` as `BIGINT`, `UNIQUE(expense_id, user_id)`). Only members with a share `> 0` get a row so member-filtered history stays accurate.
7. **`settlements`:** A recorded repayment between two members (`id`, `group_id`, `paid_by`, `paid_to`, `amount_paisa` as `BIGINT`, `settled_date` as `DATE`, `note`, `created_by`, `deleted_at`, `deleted_by`, `created_at`), with a SQL check `paid_by <> paid_to` so nobody can record a payment to themselves.

### Major Schema Decisions and Trade-Offs

#### 1. Stored Balances vs. Calculated on Read (and SQL Views vs. TypeScript)
* **Option A: Stored Mutable Balances (`balance_paisa` column updated on every write)**
  * *Trade-off:* Reads are instant (`O(1)`) even for huge ledgers, which is why large banking systems snapshot balances. The downside is write fragility: every edit, split change, or expense deletion has to reverse the old numbers and apply the new ones. If one update bug or concurrent edit slips through, stored balances drift out of sync with the visible expense history.
* **Option B (Chosen): Calculate on Read from Active Records (in Pure TypeScript)**
  * *Why I picked it:* A hostel or trip group typically has dozens or a few hundred entries, not millions. Summing active rows (`WHERE deleted_at IS NULL`) on read means there is no cached balance column that can drift away from the actual history when old expenses are edited or deleted. If a group ever grew huge in the future, caching could be added later without changing the ledger tables.
  * *Why compute in TypeScript instead of a SQL View:* Putting the net-balance formula (`Expenses Paid - Splits Owed + Settlements Paid - Settlements Received`) in pure TypeScript functions lets me run my hand-calculated `Vitest` test cases directly against the exact code used in production, without spinning up a database to test math edge cases.

#### 2. Separate `settlements` Table vs. Recording Settlements Inside `expenses`
* **Option A: Store a Settlement as a Special Expense (`is_settlement = true`)**
  * *Why I rejected it:* It makes fetching a combined feed slightly shorter, but repayments aren't spending. They have no category and always involve exactly two people. Mixing them into `expenses` risks double-counting repayments in category totals or spending charts if any query forgets `WHERE is_settlement = false`.
* **Option B (Chosen): Dedicated `settlements` Table**
  * *Why I picked it:* Keeps spending and repayments cleanly separated, enforces `CHECK (paid_by <> paid_to)` at the table level, and still merges easily with expenses in chronological order on the History screen.

#### 3. Soft Delete and Soft Leave vs. Hard Row Deletion
* **Option A: Hard `DELETE` on `expenses` and `group_members`**
  * *Why I rejected it:* If a member accidentally (or unfairly) deletes a PKR 15,000 hotel expense, hard deletion wipes it permanently with no trace of who removed it. Similarly, if a settled-up member (`PKR 0` balance) leaves a group and we delete their `group_members` row, historical views lose their membership context.
* **Option B (Chosen): Soft Delete (`deleted_at`, `deleted_by`) and Soft Leave (`left_at`)**
  * *Why I picked it:* Setting `deleted_at` removes an expense or settlement from active balances while letting group members view deleted items (with who deleted them) and restore mistakes in one click. Setting `left_at` (allowed only when that member's net balance is `0`) hides former members from *new* splits while preserving past bills.
  * *Important nuance (Ledger Lock & SQL JOIN Trap):*
    1. **Do NOT filter ledger rows by `left_at IS NULL` when computing balances:** Balance queries must read directly from `expenses`, `expense_splits`, and `settlements` filtered **only by `group_id = $1 AND deleted_at IS NULL`**, never `INNER JOIN group_members ... WHERE left_at IS NULL`, which would drop a departed member's settlements and break the remaining members' zero-sum balances. Former members are excluded only from the UI split picker for *new* bills and hidden from Balances once their net is `0`.
    2. **Lock historical entries involving departed members:** Editing, soft-deleting, or restoring any expense or settlement where a participant (`paid_by`, `paid_to`, or any `expense_splits.user_id`) has `left_at IS NOT NULL` is blocked on the server (until that person re-joins). Otherwise, changing an old bill would create a non-zero "zombie debt" for someone who no longer has access to the group.
    3. **Composite FK boundary:** A composite foreign key `(group_id, paid_by) -> group_members(group_id, user_id)` on `expenses` and `settlements` proves the payer was once a member of that group, but it cannot cover `expense_splits` (which has no `group_id` column) and cannot prove someone is *currently* active (`left_at IS NULL`). Both checks run in server validation inside the transaction.

#### 4. Enforcing Rules & Security: Client RLS vs. Server Transactions + Default-Deny RLS Firewall
* **What SQL `CHECK` can and cannot guarantee:** Row-level `CHECK` constraints enforce `amount_paisa > 0` and `paid_by <> paid_to`, **but a SQL `CHECK` on one row cannot verify that sibling `expense_splits` rows add up to `expenses.amount_paisa`.** That zero-sum guarantee depends on inserting/replacing an expense and its splits inside a single server `db.transaction()` after validating `sum(splits) === amount_paisa` in server code (backed by unit tests asserting group net balances always sum to `0`).
* **Option A for Access Control: Browser `supabase-js` + Full RLS Policies + `SECURITY DEFINER` RPCs**
  * *Why I rejected it:* Writing RLS policies on `group_members` that query `group_members` commonly triggers infinite recursion, and requires custom SQL `SECURITY DEFINER` functions just to preview an invite link or save multi-row splits.
* **Option B (Chosen): Server-Side Drizzle Checks + Default-Deny RLS Firewall**
  * *Why I picked it:* Since `@supabase/ssr` still sends the public `anon` key to the browser for authentication, leaving RLS off on `public` tables would let anyone in DevTools query `/rest/v1/expenses` directly. Instead, I am enabling `ROW LEVEL SECURITY` on every `public` table with **zero permissive policies** (blocking all direct client REST access by default), while all legitimate reads and writes go through Next.js server routes using Drizzle and my `requireGroupMember()` guard. The app never needs Supabase's `service_role` key at runtime, and the database URL stays a server-only environment variable (never prefixed `NEXT_PUBLIC_`).

---

## 4. Money and Calculation Logic

### 1. How Money Is Stored and Parsed
* **Option A: Floating-Point Rupees (`FLOAT` / JS `number` decimals)**
  * *Why I rejected it:* Binary floats cannot represent `0.1` or `0.01` cleanly (`0.1 + 0.2 === 0.30000000000000004`, and `19.99 * 100 === 1998.9999999999998`). Even tiny rounding residue breaks strict checks like `sum(splits) === total` or `netBalance === 0`.
* **Option B: SQL `NUMERIC(12, 2)` / `DECIMAL`**
  * *Why I rejected it:* Exact inside Postgres, but JavaScript has no native decimal type, so Postgres drivers return `NUMERIC` columns as strings (`"33.33"`). Every calculation in TypeScript would then need a decimal library, and one accidental `Number(val)` brings float bugs right back. (To be fair, drivers return `BIGINT` as a string by default too, because it can exceed JavaScript's safe range. The difference is that integer paisa values stay far inside the safe range, so one setting, Drizzle's `mode: 'number'`, turns them into plain numbers without losing anything.)
* **Option C (Chosen): Integer Paisas (`BIGINT` in Postgres, Safe Integers in TypeScript)**
  * *Why I picked it:* Every amount is stored in paisas (`1 PKR = 100 paisas`, so `PKR 100.50` becomes `10050`). Addition, subtraction, integer division (`Math.floor(total / k)`), and remainders (`total % k`) stay exact in standard JS integers (safe up to ~PKR 90 trillion; I cap single bills at a sensible `PKR 10,000,000`). Formatting back to `"PKR 100.50"` happens only when displaying on screen.
  * *Parsing user input safely:* People in Pakistan naturally type commas like `"12,000"`. Before validating, my parser trims spaces and strips commas (`input.trim().replace(/,/g, "")`), checks `/^\d+(\.\d{1,2})?$/` (rejecting negative numbers or extra decimals like `"10.555"`), splits on `"."`, pads fractional digits to two places, and computes `rupees * 100 + paisas` using integers, never `parseFloat(x) * 100`. Removing every comma also accepts lakh-style grouping (`"1,00,000"`). A typo such as `"1,2,3"` becomes `123`, so the form always shows the parsed amount (`PKR 123.00`) before saving.

### 2. Indivisible Splits (`PKR 100` Split Three Ways) and Fairness
`PKR 100.00` is `10,000` paisas. Divided across 3 people, each base share is `Math.floor(10000 / 3) = 3,333` paisas (`PKR 33.33`), leaving a remainder of `R = 10000 % 3 = 1` paisa (`PKR 0.01`). In any $k$-way equal split, `0 <= R < k`, so `R` people must pay `base + 1` and the rest pay `base`.

* **Option A: Random Assignment (`Math.random()`)**
  * *Why I rejected it:* Statistically even over time, but non-deterministic: the live split preview shown in the form (`33.34 / 33.33 / 33.33`) wouldn't match what the server recalculates on save, and unit tests would become flaky.
* **Option B: Rotate Extra Paisas Starting from `paid_by`**
  * *Why I rejected it:* It rotates nicely when friends take turns paying, **but** it creates a weird edit side effect: if someone edits an expense just to fix *who paid the waiter* (`Ali` → `Sara`), everyone's share of the meal shifts by 1 paisa even though the meal itself didn't change.
* **Option C (Chosen): First `R` Participants Sorted by `user_id`**
  * *How it works & fairness:* Sort selected participant IDs ascending with a plain character comparison (not `localeCompare`, which can order differently on different devices); the first `R` people get `base + 1` (`3,334` paisas = `PKR 33.34`) and the rest get `base` (`3,333` paisas = `PKR 33.33`). It works identically even if the payer isn't part of the split (e.g., Ali buys lunch for Sara and Usman). For equal splits, `amount_paisa` must be at least `participants.length` (minimum 1 paisa per person) so zero-paisa rows are never silently dropped and forgotten when reopening the Edit form.
  * *Is it fair?* Slightly biased by 1 paisa per indivisible bill toward whoever sorts first. Across 100 uneven bills, that adds up to at most `100 paisas = PKR 1.00`. Accepting a sub-rupee cumulative difference keeps the split 100% predictable, unaffected by payer edits, and trivial to verify by hand. *(For custom exact splits, every share is entered explicitly and rejected unless `sum(splits) === amount_paisa`; if percentage/share stretch splits are added later, they would use the largest-remainder method instead.)*

### 3. Reducing Balances to the Fewest Payments
Instead of keeping a messy web of who bought tea or fuel for whom, we first collapse every member $u$ to a single net balance across active (`deleted_at IS NULL`) records:
$$\text{net}[u] = (\text{expensesPaid}[u] - \text{splitsOwed}[u]) + (\text{settlementsPaid}[u] - \text{settlementsReceived}[u])$$
If `net > 0`, the group owes them (**creditor**). If `net < 0`, they owe the group (**debtor**). If `net === 0`, they are already settled and make zero transfers.

* **Option A: Pairwise Direct Netting Only**
  * *Why I rejected it:* Only cancels direct back-and-forth debts between two people; chains like `Usman -> Sara -> Ali` still take 2 transfers instead of routing `Usman -> Ali` in 1.
* **Option B: Exact Zero-Sum Subset Search (Bitmask DP / Backtracking, $O(3^M)$)**
  * *Why I rejected it:* Finding the strict minimum number of transfers is NP-hard in general (equivalent to partitioning $M$ unsettled members into the maximum number of disjoint zero-sum subgroups). For a 4–10 person hostel or trip group, $O(3^M)$ actually runs fast enough and beats greedy in rare cases where subgroups cancel cleanly (for example, `{+700, +400, +400, -800, -350, -350}` settles in **4** transfers by exact search vs. **5** by greedy). However, recursive bitmask code is much harder to read, explain, and check by hand, making subtle bugs far likelier.
* **Option C (Chosen): Deterministic Greedy Largest-Debtor-to-Largest-Creditor Matching**
  * *Why I picked it:* Greedy is a clean 2-approximation that guarantees **at most $M - 1$ payments**, eliminates every debt chain, and is short enough to trace step-by-step on paper.
  * *Algorithm in plain steps:*
    1. Calculate `net[u]` in paisas for everyone in the group and assert `sum(net) === 0`.
    2. Put members with `net > 0` into `creditors` (`owed = net`) and `net < 0` into `debtors` (`owes = -net`), dropping zeros.
    3. Loop while both lists have entries:
       * Sort `creditors` highest-first and `debtors` highest-first, breaking equal-amount ties by `user_id` *(so two phones never display conflicting payment pairs when two people are owed the exact same amount)*.
       * Match top debtor `D` with top creditor `C` for `pay = min(D.owes, C.owed)`.
       * Record `"D pays C [pay]"`, subtract `pay` from both, and remove whoever reaches `0`.
       * *(Re-sorting a list each round is $O(M^2 \log M)$, which runs in microseconds for real group sizes.)*

#### Worked Example (4 Friends, 2 Creditors, 2 Debtors)
Suppose **Ali, Bilal, Sara, and Usman** take a weekend trip:
1. **Ali** pays **PKR 10,000** for the Hotel, split equally 4 ways (`2,500` each → 3 raw IOUs).
2. **Sara** pays **PKR 6,000** for Transport, split equally 4 ways (`1,500` each → 3 raw IOUs).
3. **Bilal** pays **PKR 1,000** for Snacks, custom split between Bilal (`500`) and Usman (`500`) (→ 1 raw IOU).
*(Bill-by-bill, that's **7 separate IOUs**. Netting direct pairs only helps Ali↔Sara, which owe each other in both directions, so it still leaves **6 transfers**.)*

* **Step 1: Net Balances:**
  * **Ali:** `10,000 - (2,500 + 1,500 + 0) = +6,000` *(creditor)*
  * **Sara:** `6,000 - (2,500 + 1,500 + 0) = +2,000` *(creditor)*
  * **Bilal:** `1,000 - (2,500 + 1,500 + 500) = -3,500` *(debtor)*
  * **Usman:** `0 - (2,500 + 1,500 + 500) = -4,500` *(debtor)*
  * *Zero-sum check:* `+6,000 + 2,000 - 3,500 - 4,500 = 0`.
* **Step 2: Greedy Rounds:**
  * **Round 1:** Largest debtor **Usman (`4,500`)** pays largest creditor **Ali (`6,000`)** → **PKR 4,500**. Usman hits `0` (done); Ali drops to `+1,500`.
  * **Round 2:** Remaining creditors re-sort to `[Sara: 2,000, Ali: 1,500]` *(Sara now overtakes Ali!)*. Remaining debtor **Bilal (`3,500`)** pays **Sara (`2,000`)** → **PKR 2,000**. Sara hits `0` (done); Bilal has `1,500` left.
  * **Round 3:** **Bilal (`1,500`)** pays **Ali (`1,500`)** → **PKR 1,500**. Both hit `0`.
* **Result:** **3 clean payments** (`Usman -> Ali: PKR 4,500`, `Bilal -> Sara: PKR 2,000`, `Bilal -> Ali: PKR 1,500`), and Sara never has to send Ali a rupee. *(If someone later records an over-settlement, such as Usman sending Ali PKR 5,000 instead of 4,500, the UI warns before saving, and the formula naturally flips Usman to `+500` without breaking zero-sum.)*

---

## 5. AI Strategy

### 1. Dividing Work Between Myself and AI
* **Option A: Prompting AI for End-to-End Features ("Build the expense splitter")**
  * *Why I rejected it:* When AI invents the schema, validation rules, UI, and tests all at once, subtle bugs hide inside its assumptions, such as using floating-point math, hard-deleting records without an audit trail, or writing unit tests that simply mirror its own broken code.
* **Option B (Chosen): I Own the Rules, Invariants, and Test Cases; AI Writes Boilerplate Within Those Guardrails**
  * *What I design and decide myself:* Data model constraints (`BIGINT` paisas, `deleted_at` soft deletes, `left_at` soft leave, `owner/member` roles), authorization boundaries (`requireGroupMember` + default-deny RLS), the exact remainder and greedy simplification rules, and the hand-calculated test cases worked out on paper first.
  * *What I delegate to AI:* Next.js page/form scaffolding, Tailwind mobile layouts, repetitive Drizzle schema/query boilerplate, `Zod` input schemas, and wiring UI state, which are tedious to type by hand and easy to inspect visually or catch with TypeScript.

### 2. Giving AI Context Without Drift
* **Option A: One Continuous Chat Thread Across the Entire Project**
  * *Why I rejected it:* Long chat histories suffer from attention drift. After 40 turns of debugging UI styling, an assistant starts forgetting early rules like integer paisas or `WHERE deleted_at IS NULL`.
* **Option B (Chosen): Repo Markdown Files as Shared Memory + Phase-Scoped Chats**
  * *How it works:* `docs/01-approach.md` and `docs/02-plan.md` store the locked schema, naming conventions, money rules, and task list directly in the repository. I split implementation into focused chat sessions per milestone (1. Core Math & DB/Auth Setup → 2. Groups, Expenses & Balances UI → 3. History Filters, QA & Deployment). At the start of each new session, I feed the assistant `01-approach.md`, `02-plan.md`, and the exact schema/type file it needs to touch, so every session starts with clean context and zero guesswork.

### 3. How I Check That AI Output Is Correct
1. **Hand-Calculated Tests Before Code:** Before asking AI to write the split or simplification functions, I work out the test inputs and exact paisa outputs by hand in `02-plan.md` and encode them in `Vitest` (plus a property check asserting `sum(netBalances) === 0` after every operation). If AI code fails a pre-committed number, the code gets fixed, never the test.
2. **Line-by-Line Audit of Money and Database Queries:** Every query or handler that touches money or group data is checked manually against four questions:
   * Does it reject floats (`parseFloat` banned; integer paisas only)?
   * Does it filter `WHERE deleted_at IS NULL` so deleted bills don't sneak back into balances?
   * Does it wrap multi-row writes (`expenses` + `expense_splits`) inside one `db.transaction()`?
   * Does it call `requireGroupMember(userId, groupId)` before reading or mutating anything?
3. **Live Security & Mobile Checks:** After deploying the walking skeleton, I run a `curl` request against `/rest/v1/expenses` using the browser's public `anon` key to confirm the default-deny RLS firewall returns zero rows, and test forms on a `375px` mobile viewport in DevTools.

---

## 6. Risks and Mitigation Plan

### Technical Risks
1. **Supabase Free-Tier Limits (2 Emails/Hour Mailer & 7-Day Idle Pause)**
   * *What could go wrong:* Supabase's built-in test mail server blocks sign-ups after 2 emails in an hour, and free databases pause if zero queries run for 7 straight days (for example, if grading happens a week after submission).
   * *Plan:* Connect free Custom SMTP (`smtp.gmail.com` App Password / Brevo SMTP, 300–500 emails/day) in Supabase Auth, pre-verify the seeded instructor test account in `README.md`, and add a once-daily Vercel Cron job hitting `/api/cron/keep-alive` (`SELECT 1`, guarded by `CRON_SECRET`) so the database stays awake without allowing public spam.
2. **Serverless Connection Pooler Failures on Vercel**
   * *What could go wrong:* Prepared statements fail intermittently through Supabase's transaction pooler (`port 6543`) on serverless functions.
   * *Plan:* Pass `{ prepare: false }` to Drizzle's `postgres` client from the start and verify database writes on the live Vercel URL during Step 2 on Day 1, rather than waiting until submission night.
3. **Direct Browser Access via Public `anon` Key**
   * *What could go wrong:* Even though app queries run on the server via Drizzle, `@supabase/ssr` ships the project URL and `anon` key to the browser for login. If `public` tables leave RLS disabled, anyone in DevTools can read or wipe rows via REST.
   * *Plan:* Enable `ROW LEVEL SECURITY` with **zero permissive policies** on every `public` table so PostgREST denies all direct client queries by default.
4. **AI-Introduced Logic Bugs (Float Drift, Stale Splits on Edit, Missing Soft-Delete Filter)**
   * *What could go wrong:* AI-generated update handlers often forget `deleted_at IS NULL` or update splits in place (leaving orphan split rows when a 4-way split is edited down to 3 people).
   * *Plan:* Centralize active-record queries in shared server helpers, replace splits atomically (`DELETE` old splits + `INSERT` new splits inside one transaction), and cover edits, soft deletes, and remainder paisas in `Vitest`.
5. **Leaked Secrets and Tampered Requests**
   * *What could go wrong:* Committing `.env` would expose the database password and SMTP credentials. Separately, Next.js server actions are public POST endpoints, so anyone can call them with any IDs they like, even IDs that don't belong to them.
   * *Plan:* `.env` is listed in `.gitignore` from the first commit, with a `.env.example` containing placeholder values. Every server action does its own `getUser()` and membership check (not just the page or middleware), takes the `group_id` from the stored record, and the Save buttons are disabled while a request is in flight so a double tap on a phone does not create the same expense twice.

### Product Risks
1. **A Member Deleting an Expense Others Depend On**
   * *What could go wrong:* In a collaborative group, a roommate could accidentally tap delete on a PKR 18,000 rent bill, or delete an entry during a disagreement, wiping out money owed to the payer.
   * *Plan:* Require a confirmation dialog before deleting, and use **soft deletes** (`deleted_at`, `deleted_by`) instead of hard deletion. Deleted expenses drop out of active balances immediately, remain visible in a **"Deleted Items"** section showing *who* deleted them, and can be restored in one click by any active group member.
2. **Someone Leaving a Group With Unpaid Debt, or Owner Leaving / Deleting an Unsettled Group**
   * *What could go wrong:* If a member owing PKR 4,000 leaves, balances stop summing to zero. If a sole `'owner'` leaves without transfer, nobody can manage the group; if an owner deletes a group with unpaid debt, balances vanish; and if someone edits/restores a past bill involving a departed member, that departed user gets a zombie debt in a group they can no longer access.
   * *Plan:* Block leaving/removal on the server unless that member's net balance is `PKR 0.00`, use `left_at` (soft leave) to preserve past history, auto-promote the earliest active member if the sole owner leaves, block group deletion unless every member's balance is `PKR 0.00`, and lock historical entries involving a `left_at` member from edits, soft-deletes, or restores unless they re-join.
3. **Mistyped Expenses or Accidental Over-Settlements**
   * *What could go wrong:* Typing `PKR 40,000` instead of `PKR 4,000` when recording a settlement flips balances dramatically.
   * *Plan:* Settlements support one-tap **soft-delete + re-record** (keeping repayment records simple with no edit-history drift, while still letting members undo any typo), and the **Settle Up** form shows a clear warning whenever an entered payment is larger than what the payer currently owes.
4. **Leaked Group Invite Link**
   * *What could go wrong:* A group invite link forwarded into a large class WhatsApp group could let uninvited people join or peek at group members.
   * *Plan:* Generate `invite_token` with `>= 128` bits of randomness, show only group name and active member count on the pre-join preview (no names, emails, or balances), require an authenticated account + explicit `POST` click to join, and let the group `'owner'` regenerate the invite token to invalidate the old URL immediately.

