# Project Plan: DueDude (Expense Splitter Web App)

## 1. Feature & Task Breakdown (2-Day Schedule)

The build follows the 7-part risk-first vertical order from `docs/01-approach.md`. All **Must Have** tasks correspond directly to the 7 required MVP features and security/data invariants; **Nice to Have** tasks are strictly deferred until every Must Have task is live and passing tests.

### Day 1: Core Math, Walking Skeleton, Auth, Groups, and Expense CRUD (~9.5 hrs)

| ID | Step / Feature | Concrete Tasks | Priority | Est. Time |
| :--- | :--- | :--- | :--- | :--- |
| **T1** | **Step 1: Pure Money & Simplification Module** | Implement `parsePkrToPaisa` (comma-stripping, string-split integer math), `formatPaisaToPkr`, `calculateEqualSplit` (sorted `user_id` remainder rule), `validateCustomSplit`, `computeNetBalances`, and `simplifyDebts` (deterministic greedy with `user_id` tie-breaking). Encode all 8 pre-calculated test cases in `Vitest`. | Must Have | 1.5 hrs |
| **T2** | **Step 2: Project Setup, DB Schema & RLS Firewall** | Scaffold Next.js (TypeScript, Tailwind), configure Drizzle with Supabase transaction pooler (`{ prepare: false }`), push all 7 tables + SQL `CHECK` constraints, enable `ROW LEVEL SECURITY` with zero public policies on all `public` tables, and add `/api/cron/keep-alive` (`CRON_SECRET`-guarded `SELECT 1`) + `vercel.json` once-daily cron. | Must Have | 1.5 hrs |
| **T3** | **Step 2b: Auth, Custom SMTP & Walking Skeleton Deploy** | Wire `@supabase/ssr` cookie session refresh, sign-up/login/logout pages, configure Custom SMTP in Supabase Auth, set Supabase Site URL + redirect allow-list to the Vercel domain (with `emailRedirectTo` carrying `?next=`), run idempotent `users` profile `INSERT ... ON CONFLICT DO NOTHING` strictly inside Sign-Up, Login, and `/auth/callback` (never on read requests), add `.env.example` + `.gitignore`, and deploy to Vercel to verify live auth + DB pooler early. | Must Have | 1.5 hrs |
| **T4** | **Step 3: Server Authorization & Validation Guards** | Build `requireAuth()` (read-only `getUser()`, never `getSession()`), `requireGroupMember(userId, groupId)`, `requireGroupOwner(userId, groupId)`, a `safeNextPath()` helper matching `/^\/(?![/\\])/` (blocking `https://`, `//evil.com`, and `/\evil.com`), and shared `Zod` schemas verifying active membership (`left_at IS NULL`) for new payers/splits plus locking edits/deletes/restores on historical entries involving departed members. Actions on existing records load `group_id` from the record itself. | Must Have | 1.0 hr |
| **T5** | **Step 4: Groups & Shareable Invite Link** | Create group (`owner` role + `>= 128-bit` cryptographic `invite_token`), list user's groups on dashboard, build `/invite/[token]` preview (group name + member count only, no member names/emails/balances) + explicit `POST` join (`ON CONFLICT DO UPDATE SET left_at = NULL` for re-joins) preserving `?next=/invite/[token]`, plus owner link-reset, zero-balance soft-leave (`left_at`, auto-promoting earliest active member if sole owner leaves), and blocking group delete unless all balances are `0`. | Must Have | 1.5 hrs |
| **T6** | **Step 5: Expenses (Add, Basic Feed, Edit, Soft Delete)** | Build mobile-first Add/Edit Expense form (equal split live preview requiring `amount_paisa >= participants.length` + custom exact split with live `"Remaining PKR"` counter), basic group expense list, atomic `db.transaction()` split replacement on edit, soft delete (`deleted_at`, `deleted_by`) with confirmation, blocking edit/delete on entries involving departed (`left_at`) members, and Save button disabled while pending. Restore UI is built in T9. | Must Have | 2.5 hrs |

### Day 2: Balances, Settle Up, Filtered History, QA, and Optional Stretch (~8.5 hrs MVP)

| ID | Step / Feature | Concrete Tasks | Priority | Est. Time |
| :--- | :--- | :--- | :--- | :--- |
| **T7** | **Step 6: Balances & Debt Simplification View** | Query active (`deleted_at IS NULL`) group expenses, splits, and settlements directly (without filtering out `left_at` rows so historical math stays zero-sum); run tested `computeNetBalances` and `simplifyDebts`; render per-member `+ / -` balance cards and simplified `"Who Pays Whom"` transfer cards. | Must Have | 1.5 hrs |
| **T8** | **Step 6b: Settle Up Flow** | Build 1-tap pre-filled **Settle Up** modal from suggested transfers + custom payment entry, warn on over-settlements, enforce `paid_by <> paid_to`, and support one-tap **soft-delete + re-record** for mistyped settlements (blocked if either party has `left_at IS NOT NULL`). | Must Have | 1.5 hrs |
| **T9** | **Step 7: Unified History & Multi-Criteria Filters** | Merge active expenses and settlements chronologically (`date DESC, created_at DESC`), add combined filters for **date range (from/to)**, **category** (`"All"` shows expenses + settlements; expense categories hide settlements; `"Settlements"` shows repayments only), and **member involved** (`paid_by` or split participant for expenses; `paid_by` or `paid_to` for settlements), plus a toggleable `"Deleted Items"` restore drawer. | Must Have | 2.0 hrs |
| **T10** | **Step 7b: Mobile Responsiveness, Security Check & Demo Seed** | Audit all screens at `375px` mobile viewport, verify `anon`-key REST block via `curl`, seed pre-verified test account with realistic group data, and complete `README.md`. | Must Have | 2.0 hrs |
| **T11** | **Buffer for Debugging & Edge-Case Fixes** | Time reserved for Vercel build/cookie quirks, mobile overflow fixes, or extra regression tests. | Must Have | 1.5 hrs |
| **S1** | **Direct Email Group Invites (`group_invites`)** | Send direct join-link emails via SMTP and show pending invites on the invitee's dashboard alongside the shareable link. | Nice to Have | 1.0 hr |
| **S2** | **Export Group Expenses to CSV** | Server/client CSV download of filtered group expenses & settlements formatted in PKR. | Nice to Have | 0.5 hr |
| **S3** | **Spending Charts (By Category & Month)** | Breakdown bar/donut chart of active expenses (`settlements` excluded so repayments aren't double-counted). | Nice to Have | 1.0 hr |
| **S4** | **Split by Percentage or Shares** | Extend split engine with largest-remainder paisa distribution + unit tests. | Nice to Have | 1.0 hr |
| **S5** | **AI Receipt Amount Extraction** | Upload receipt image (`Supabase Storage` / memory) to extract total, date, and title into the Add Expense form for human confirmation. | Nice to Have | 1.5 hrs |

---

## 2. Entity-Relationship Diagram & Schema Summary

All monetary columns store integer paisas in `BIGINT`. Active balance and history queries always filter `deleted_at IS NULL`.

```mermaid
erDiagram
    users ||--o{ groups : "creates"
    users ||--o{ group_members : "joins"
    groups ||--o{ group_members : "has"
    groups ||--o{ group_invites : "issues"
    users ||--o{ group_invites : "sends"
    groups ||--o{ expenses : "contains"
    users ||--o{ expenses : "pays (paid_by)"
    expenses ||--|{ expense_splits : "divides into"
    users ||--o{ expense_splits : "owes share"
    groups ||--o{ settlements : "records"
    users ||--o{ settlements : "pays (paid_by)"
    users ||--o{ settlements : "receives (paid_to)"

    users {
        uuid id PK "Matches Supabase Auth user id"
        text email UK "Unique, lowercase"
        text full_name "Display name"
        timestamptz created_at
    }

    groups {
        uuid id PK
        text name "e.g. Hostel Room 12"
        text description "Optional"
        text invite_token UK "Random token, rotatable by owner"
        uuid created_by FK
        timestamptz created_at
    }

    group_members {
        uuid id PK
        uuid group_id FK "UNIQUE with user_id"
        uuid user_id FK "UNIQUE with group_id"
        text role "owner or member"
        timestamptz joined_at
        timestamptz left_at "Nullable soft-leave (requires 0 balance)"
    }

    group_invites {
        uuid id PK
        uuid group_id FK
        text invited_email "Lowercase"
        uuid invited_by FK
        text token UK
        text status "pending, accepted, or revoked"
        timestamptz expires_at
        timestamptz created_at
    }

    expenses {
        uuid id PK
        uuid group_id FK
        text description
        bigint amount_paisa "CHECK > 0"
        text category "food, rent, transport, utilities, entertainment, other"
        date expense_date "Calendar date (no UTC shift)"
        uuid paid_by FK
        text split_type "equal or exact"
        uuid created_by FK
        uuid updated_by FK "Nullable"
        timestamptz deleted_at "Nullable soft-delete"
        uuid deleted_by FK "Nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    expense_splits {
        uuid id PK
        uuid expense_id FK "ON DELETE CASCADE"
        uuid user_id FK "ON DELETE RESTRICT, UNIQUE with expense_id"
        bigint amount_paisa "CHECK > 0"
    }

    settlements {
        uuid id PK
        uuid group_id FK
        uuid paid_by FK "CHECK paid_by <> paid_to"
        uuid paid_to FK
        bigint amount_paisa "CHECK > 0"
        date settled_date
        text note "Optional"
        uuid created_by FK
        timestamptz deleted_at "Nullable soft-delete"
        uuid deleted_by FK "Nullable"
        timestamptz created_at
    }
```

### Key Indexes & Constraints
* **Unique Constraints:** `group_members(group_id, user_id)`, `expense_splits(expense_id, user_id)`, `groups(invite_token)`, `users(email)`.
* **Row-Level SQL Checks:** `expenses.amount_paisa > 0`, `expense_splits.amount_paisa > 0`, `settlements.amount_paisa > 0`, and `settlements.paid_by <> settlements.paid_to`.
* **Server-Transaction Invariants:** `SUM(expense_splits.amount_paisa) === expenses.amount_paisa`; equal splits require `amount_paisa >= participants.length`; `paid_by` / `paid_to` / `split.user_id` on new entries must be active (`left_at IS NULL`); editing/deleting/restoring entries involving a `left_at` member is blocked; leaving requires `net === 0` (auto-promoting earliest active member if sole owner leaves); deleting a group requires all member balances to be `0`.
* **Balance Query Rule:** Never `INNER JOIN group_members ... WHERE left_at IS NULL` when summing balances. Query `expenses`, `expense_splits`, and `settlements` filtered strictly by `group_id` and `deleted_at IS NULL`.
* **Filter Indexes:** `expenses(group_id, expense_date DESC)`, `expenses(group_id, category)`, `expense_splits(user_id, expense_id)`, `settlements(group_id, settled_date DESC)`.

---

## 3. Main User Flows & Screen Navigation

### 3.1 Overall Screen Map
```mermaid
flowchart LR
    Auth["Login / Sign Up"] --> Dash["Groups Dashboard"]
    Invite["Invite Link (/invite/token)"] -->|"Not logged in (?next=...)"| Auth
    Invite -->|"Logged in -> POST Join"| GroupPage["Group Workspace"]
    Dash -->|"Select or Create Group"| GroupPage
    GroupPage --> Tab1["Tab 1: Balances & Settle Up"]
    GroupPage --> Tab2["Tab 2: History & Filters"]
    GroupPage --> Tab3["Tab 3: Members & Invites"]
    Tab1 -->|"1-Tap Settle Up"| SettleModal["Settle Up Modal"]
    Tab1 -->|"+ Add Expense"| ExpModal["Add / Edit Expense Sheet"]
    Tab2 -->|"Edit Expense"| ExpModal
    Tab2 -->|"Soft Delete / Restore"| ActionConfirm["Confirm Delete / Inline Restore"]
```

### 3.2 Flow A: Add or Edit an Expense
```mermaid
flowchart TD
    Start(["User clicks + Add Expense or Edit"]) --> Fill["Enter Description, PKR Amount, Date, Category, Paid By"]
    Fill --> Mode{"Split Mode?"}
    Mode -->|"Equal Split"| SelectEq["Select ≥1 active members"]
    SelectEq --> CalcEq["Live preview: base = floor(total/k), first R sorted user_ids get +1 paisa"]
    Mode -->|"Custom Exact Split"| EnterEx["Enter exact PKR share per participant"]
    EnterEx --> CheckClient{"Client check: sum(splits) == total?"}
    CheckClient -->|"No"| ShowDiff["Show live Remaining / Over PKR badge & disable Save"]
    ShowDiff --> EnterEx
    CalcEq --> Submit["Submit to Server Action"]
    CheckClient -->|"Yes"| Submit
    Submit --> Guard{"requireGroupMember & all participants active (left_at IS NULL)?"}
    Guard -->|"No"| Err403["Return 403 / Validation Error"]
    Guard -->|"Yes"| ServerMath{"Parse strings to integer paisas & verify sum(splits) === amount_paisa?"}
    ServerMath -->|"No"| Err400["Return 400 Exact-Sum Error"]
    ServerMath -->|"Yes"| Tx["db.transaction: Insert/Update expense, replace expense_splits atomically"]
    Tx --> Refresh(["Recompute group balances & refresh UI"])
```

### 3.3 Flow B: View Balances & Settle Up
```mermaid
flowchart TD
    Open(["User opens Group Balances Tab"]) --> Fetch["Fetch active (deleted_at IS NULL) expenses, splits, settlements"]
    Fetch --> Compute["Run computeNetBalances() & simplifyDebts() in TypeScript"]
    Compute --> Render["Show Member Net Cards (+Owed / -Owes) & Minimum Payment List"]
    Render --> TapSettle["User taps 'Settle Up' on a suggested transfer (or Custom Settle)"]
    TapSettle --> PreFill["Modal pre-fills Payer, Receiver, Today's Date, Suggested PKR Amount"]
    PreFill --> OverCheck{"Entered amount > current debt owed?"}
    OverCheck -->|"Yes"| Warn["Display non-blocking warning: 'Amount exceeds current debt; balance will flip'"]
    OverCheck -->|"No"| SaveClick["User confirms Record Payment"]
    Warn --> SaveClick
    SaveClick --> ServerCheck{"requireGroupMember & paid_by != paid_to & amount_paisa > 0?"}
    ServerCheck -->|"No"| Err["Return validation error"]
    ServerCheck -->|"Yes"| InsertSettle["Insert row into settlements table"]
    InsertSettle --> ReRender(["Recompute net balances -> settled debt disappears immediately"])
```

### 3.4 Flow C: Joining a Group via Shareable Invite Link
```mermaid
flowchart TD
    Click(["Friend opens /invite/[token]"]) --> Authed{"Authenticated session?"}
    Authed -->|"No"| RedirectLogin["Redirect to /login?next=/invite/[token]"]
    RedirectLogin --> CompleteAuth["User logs in or signs up -> redirected back to /invite/[token]"]
    Authed -->|"Yes"| Lookup
    CompleteAuth --> Lookup{"Valid invite_token?"}
    Lookup -->|"No (expired/reset)"| InvalidMsg["Show 'Invalid or reset invite link' message"]
    Lookup -->|"Yes"| Preview["Show Group Name & Active Count Only (no emails/names) + 'Join Group' POST button"]
    Preview --> Confirm["User clicks Join Group (POST)"]
    Confirm --> UpsertMember["Upsert group_members (ON CONFLICT DO UPDATE SET left_at = NULL)"]
    UpsertMember --> GoGroup(["Redirect to /groups/[id]"])
```

---

## 4. Wireframes of Key Screens (`DueDude`)

All 9 mobile-first screen wireframes (`390px` primary layout, scaling to a centered responsive container on desktop) are stored in `docs/wireframes/`. The visual language uses a unified **Matte Black (`#111111`) header/summary surface** transitioning into a **Pure White (`#FFFFFF`) curved bottom sheet** with `Inter` typography and semantic color pills exclusively for balance direction and categories.

*(Implementation note: early mockup frames display a temporary working title alongside a few static placeholder strings, such as the `33.00 / 33.00 / 33.4` label or extra `Payment Method` pill. In the live **DueDude** build, these are replaced by the exact server-validated rules from Section 5: `PKR 33.34 / 33.33 / 33.33` paisa math, our exact 6 categories `Food, Rent, Transport, Utilities, Entertainment, Other`, and `Date + Optional Note` on Settle Up.)*

### 4.1 Auth, Invite & Dashboard
| 1. Auth (Log In / Sign Up) | 2. Invite Link Join (`/invite/[token]`) | 3. Groups Dashboard |
| :---: | :---: | :---: |
| ![Auth Screen](wireframes/01-auth.png) | ![Invite Link Join](wireframes/02-invite-join.png) | ![Groups Dashboard](wireframes/03-dashboard.png) |

### 4.2 Group Workspace Tabs
| 4. Balances & Settle Up | 5. Unified History & Filters | 6. Members & Invite Link |
| :---: | :---: | :---: |
| ![Group Balances](wireframes/04-group-balances.png) | ![Group History](wireframes/05-group-history.png) | ![Group Members](wireframes/06-group-members.png) |

### 4.3 Expense & Settlement Sheets
| 7. Add Expense (Equal Split) | 8. Add Expense (Custom Exact) | 9. Settle Up Modal |
| :---: | :---: | :---: |
| ![Add Expense Equal](wireframes/07-add-expense-equal.png) | ![Add Expense Custom](wireframes/08-add-expense-custom.png) | ![Settle Up Modal](wireframes/09-settle-up.png) |

---

## 5. Testing Plan & Hand-Calculated Test Cases

### 5.1 Three Testing Layers
1. **Unit Tests (`Vitest`, Automated, Pre-Code Driven):** Run against `src/lib/ledger/` covering string-to-paisa parsing, equal/custom splits, net balance calculation, greedy debt simplification, soft-delete/soft-leave rules, and a universal property check asserting `sum(netBalances) === 0` after every test case.
2. **Database & Security Checks:**
   * Verify atomic rollback: trigger a custom split mismatch inside the expense handler and confirm neither `expenses` nor `expense_splits` commits a partial row.
   * Verify Default-Deny RLS Firewall: run `curl "<SUPABASE_URL>/rest/v1/expenses?select=*" -H "apikey: <ANON_KEY>"` against the live project and confirm it returns `[]` / permission denied.
   * Verify cross-group isolation: confirm User A (not in Group B) receives `403` when attempting to view, add, edit, or delete records in Group B.
   * Verify tampered IDs: as a member of Group A, call the edit/delete expense action with Group A's ID but an expense ID that belongs to Group B, and confirm it is rejected (the server must use the expense's stored `group_id`).
   * Verify open-redirect guard: `/login?next=https://evil.example`, `/login?next=//evil.example`, and `/login?next=/\evil.example` must all land on `/dashboard`, never an external host.
   * Verify cron protection: calling `GET /api/cron/keep-alive` without `Authorization: Bearer <CRON_SECRET>` returns `401 Unauthorized`.
   * Verify secrets: `git ls-files` shows no `.env`, and the browser bundle contains only `NEXT_PUBLIC_SUPABASE_URL` and the `anon` key.
3. **Manual End-to-End & Mobile Viewport Checklist (`375px` width):**
   * Sign up → create group → copy invite link → open in incognito → sign up 2nd user via `?next=` redirect → join group → add equal & custom expenses → edit expense from 3-way to 2-way → filter history by date, category, and member → soft-delete & restore an expense → settle up → log out & log back in with instructor test account.

---

### 5.2 Hand-Calculated Test Cases (Worked Out Before Writing Code)

*(Note: `1 PKR = 100 paisas`. Participant IDs `u1 < u2 < u3 < u4 < u5 < u6` represent alphabetical/lexicographical `user_id` sort order.)*

#### Test Case 1: Assignment Brief Baseline (3-Way Equal Split)
* **Setup:** Members `u1 (Ali)`, `u2 (Sara)`, `u3 (Usman)`.
  * Expense 1: `u1` pays `PKR 9,000.00` (`900,000` paisas), equal split `[u1, u2, u3]` → `300,000` paisas (`PKR 3,000`) each.
  * Expense 2: `u2` pays `PKR 3,000.00` (`300,000` paisas), equal split `[u1, u2, u3]` → `100,000` paisas (`PKR 1,000`) each.
* **Hand Calculation (Net = Paid − Owed):**
  * `u1`: `900,000 - (300,000 + 100,000) = +500,000` (`+PKR 5,000.00`)
  * `u2`: `300,000 - (300,000 + 100,000) = -100,000` (`-PKR 1,000.00`)
  * `u3`: `0 - (300,000 + 100,000) = -400,000` (`-PKR 4,000.00`)
  * *Zero-sum check:* `500,000 - 100,000 - 400,000 = 0`.
* **Expected Simplified Payments (2 transfers):**
  1. `u3 (Usman) -> u1 (Ali): 400,000 paisas (PKR 4,000.00)`
  2. `u2 (Sara) -> u1 (Ali): 100,000 paisas (PKR 1,000.00)`

#### Test Case 2: Indivisible Equal Split (`PKR 100.00 ÷ 3`) + Non-Participant Payer
* **Setup:** Group has `[u1, u2, u3, u4]`. `u4` pays `PKR 100.00` (`10,000` paisas) split equally among `[u3, u1, u2]` *(passed unsorted; payer `u4` is NOT in the split)*.
* **Hand Calculation:**
  * Sorted participants: `[u1, u2, u3]`, `k = 3`.
  * `base = floor(10000 / 3) = 3,333` paisas, remainder `R = 10000 % 3 = 1`.
  * First `R = 1` sorted ID (`u1`) gets `3,334` paisas (`PKR 33.34`); `u2` gets `3,333` (`PKR 33.33`); `u3` gets `3,333` (`PKR 33.33`). Sum = `10,000` paisas.
  * Net balances: `u4: +10,000`, `u1: -3,334`, `u2: -3,333`, `u3: -3,333` (`sum = 0`).
* **Expected Output:**
  * Split shares: `{ u1: 3334, u2: 3333, u3: 3333 }` (unchanged even if `paid_by` is edited from `u4` to `u2`).
  * Simplified payments: `u1 -> u4: 3,334`, `u2 -> u4: 3,333`, `u3 -> u4: 3,333`.

#### Test Case 3: String-to-Paisa Parsing & Custom Split Exact-Sum Validation
* **Inputs & Expected Outputs:**
  1. `"12,500.50"` total with custom splits `u1: "5,000.50"` (`500,050`) and `u2: "7,500"` (`750,000`) → Sum `1,250,050 === 1,250,050` → **Valid**.
  2. `"19.99"` → Parsed to exact `1,999` paisas *(verifying no `19.99 * 100 = 1998.9999999999998` float truncation)*.
  3. `"100.00"` (`10,000` paisas) with custom splits `{ u1: 3333, u2: 3333, u3: 3333 }` → Sum `9,999 != 10,000` → **Rejected** (off by 1 paisa).
  4. `"10.555"`, `"-50"`, `"0"`, and equal split of `"0.02"` (`2` paisas) across 3 people (`amount_paisa < participants.length`) → **All Rejected**.

#### Test Case 4: 4-Person Multi-Creditor Dynamic Lead Swap
* **Setup:** Members `u1 (Ali)`, `u2 (Bilal)`, `u3 (Sara)`, `u4 (Usman)`.
  * E1: `u1` pays `1,000,000` (`PKR 10,000`), equal 4-way (`250,000` each).
  * E2: `u3` pays `600,000` (`PKR 6,000`), equal 4-way (`150,000` each).
  * E3: `u2` pays `100,000` (`PKR 1,000`), custom split `{ u2: 50,000, u4: 50,000 }`.
* **Hand Calculation:**
  * Net balances: `u1: +600,000`, `u3: +200,000`, `u2: -350,000`, `u4: -450,000` (`sum = 0`).
  * Round 1: `u4 (450,000) -> u1 (600,000)` pays `450,000` (`u4` → `0`, `u1` → `+150,000`).
  * Round 2: Creditors re-sort to `[u3: 200,000, u1: 150,000]`. `u2 (350,000) -> u3 (200,000)` pays `200,000` (`u3` → `0`, `u2` → `150,000` owed).
  * Round 3: `u2 (150,000) -> u1 (150,000)` pays `150,000` (both → `0`).
* **Expected Simplified Payments (3 transfers):**
  1. `u4 -> u1: 450,000` (`PKR 4,500.00`)
  2. `u2 -> u3: 200,000` (`PKR 2,000.00`)
  3. `u2 -> u1: 150,000` (`PKR 1,500.00`)

#### Test Case 5: Tie-Breaking Stability & Exact Pair Cancellation
* **Setup:** Net balances `u1: +100,000`, `u2: +100,000`, `u3: -100,000`, `u4: -100,000` (`PKR 1,000` each).
* **Hand Calculation:**
  * Creditors tie at `100,000` → sorted by ID: `[u1, u2]`. Debtors tie at `100,000` → sorted by ID: `[u3, u4]`.
  * Round 1: `u3 -> u1: 100,000` (both hit `0` in one step).
  * Round 2: `u4 -> u2: 100,000` (both hit `0`).
* **Expected Simplified Payments (2 transfers, < M−1):** `u3 -> u1: 100,000`, `u4 -> u2: 100,000` (identical output even if input records are passed in reverse order `[u4, u2, u3, u1]`).

#### Test Case 6: Partial Settlement + Over-Settlement Direction Flip
* **Setup:** `u1` pays `800,000` (`PKR 8,000`) split equally with `u2` (`400,000` each). Initial net: `u1: +400,000`, `u2: -400,000`.
* **Step A (Partial Settlement):** `u2` pays `u1` `150,000` (`PKR 1,500`).
  * Net: `u1: +250,000`, `u2: -250,000` → Expected transfer: `u2 -> u1: 250,000`.
* **Step B (Over-Settlement):** `u2` pays `u1` `300,000` (`PKR 3,000`, `50,000` paisas more than owed).
  * `u1`: `800,000 - 400,000 - (150,000 + 300,000) = -50,000` (`-PKR 500.00`)
  * `u2`: `0 - 400,000 + (150,000 + 300,000) = +50,000` (`+PKR 500.00`)
* **Expected Simplified Payment:** Direction reverses cleanly to `u1 -> u2: 50,000 paisas (PKR 500.00)`.

#### Test Case 7: Soft-Deleted Expense Exclusion & Soft-Leave (`left_at`) Rules
* **Setup:** Starting from Test Case 1 (`u1 +500,000, u2 -100,000, u3 -400,000`):
  1. Soft-delete Expense 2 (`u2`'s `300,000` fuel bill gets `deleted_at = timestamp`).
  2. Recomputed net from active Expense 1 only: `u1: +600,000`, `u2: -300,000`, `u3: -300,000` (`sum = 0`).
  3. Attempt to set `left_at` on `u3` while `net = -300,000` → **Rejected** (`non-zero balance`).
  4. Record settlement `u3 -> u1: 300,000` → `u3` net becomes `0`, `u1` becomes `+300,000`, `u2` stays `-300,000`.
  5. Set `left_at` on `u3` → **Allowed**; remaining balances still sum to `0` (`u1 +300,000, u2 -300,000`, confirming `u3`'s historical settlement stays included in balance math). Attempting to include `u3` in a new split **OR** attempting to edit/delete/restore Expense 1 or `u3`'s settlement while `u3` has `left_at != null` → **All Rejected** (preventing zombie debt).

#### Test Case 8: Known Greedy vs. Exact Subset Boundary (6-Person Group)
* **Setup:** Net balances `u1: +70,000`, `u2: +40,000`, `u3: +40,000`, `u4: -80,000`, `u5: -35,000`, `u6: -35,000` (`sum = 0`).
* **Hand Calculation (Greedy Rounds):**
  1. `u4 (80,000) -> u1 (70,000): 70,000` (`u1: 0`, `u4: 10,000` left)
  2. `u5 (35,000) -> u2 (40,000): 35,000` (`u5: 0`, `u2: 5,000` left)
  3. `u6 (35,000) -> u3 (40,000): 35,000` (`u6: 0`, `u3: 5,000` left)
  4. `u4 (10,000) -> u2 (5,000): 5,000` (`u2: 0`, `u4: 5,000` left)
  5. `u4 (5,000) -> u3 (5,000): 5,000` (`u3: 0`, `u4: 0`)
* **Expected Output:** **5 transfers** totaling `150,000` paisas, clearing all 6 members to `0` (documented trade-off vs. 4-transfer exact subset partition).

---

## Changes

* **2026-11-28: Expanding Mobile Sheet Wireframes Into a Responsive Collapsible Desktop Workspace & Native `<dialog>` Bottom Sheets:**
  * *Original Day 1 Plan:* Center the curved-sheet layout inside a fixed `max-w-[430px]` mobile column across all devices so the exported phone wireframes worked identically everywhere without designing a separate desktop layout.
  * *Problem Found:* Keeping a phone-width box left desktop and wide-tablet screens mostly empty, while standard popups broke our curved-sheet aesthetic on phones. Moreover, our first desktop expansion draft drifted from the wireframe visual hierarchy by adding an unrequested explainer box, replacing filled `#10b981`/`#f43f5e` directional circles, hiding the mobile bottom dock, and leaving the desktop sidebar permanently fixed instead of collapsible.
  * *Updated Plan:* Preserved the exact mobile curved-sheet aesthetic and elevated bottom navigation (`MobileBottomNav` + `DashboardMobileDock` inside native top-layer `<dialog>` `SheetModal` drawers) on viewports below `lg`, while expanding `lg+` screens to a collapsible Matte Black left sidebar (`272px` <-> `76px` icon rail inside `WorkspaceShell`), larger KPI summary cards (`Overall Net Balance`, `Owed to You`, `You Owe`), and multi-column group cards matching the original component tokens and positioning.

* **2026-11-28: Co-locating Supabase & Vercel in Mumbai (`ap-south-1` / `bom1`) and Adding Optimistic Ledger Updates:**
  * *Original Day 1 Plan:* Use the default Supabase region (`Auto`) and default Vercel serverless deployment (`iad1`), and wait for `revalidatePath()` server round-trips to close modals and refresh group balances.
  * *Problem Found:* Supabase's `Auto` selector placed the database in Tokyo (`ap-northeast-1`), which added `~225 ms` per warm query (`~1.8s` cold) from Pakistan, while default Vercel `iad1` hosting would have routed every DB call across the Pacific. Waiting for server round-trips before closing Add Expense or Settle Up modals also made every edit feel sluggish.
  * *Updated Plan:* Provisioned a dedicated Mumbai (`ap-south-1`) Supabase project, pinned Vercel compute to `"regions": ["bom1"]` in `vercel.json`, added React 19 `useOptimistic` updates backed by `computeNetBalances()` and `simplifyDebts()`, and wired `react-hot-toast` for instant status feedback.

* **2026-11-29: Delaying User Profile Creation Until Email Verification & Speeding Up Read Auth:**
  * *Original Day 1 Plan:* Create the user's row in our `users` table immediately during Sign-Up, Login, and `/auth/callback`, and verify every page request over the network with Supabase Auth (`getUser()`).
  * *Problem Found:* When someone tried to sign up with an email that already had an account, Supabase Auth returned a fake success response (to avoid leaking whether that email was registered), but our immediate insert into `users` hit our unique email constraint and crashed, accidentally revealing that the email existed and creating unverified rows. Also, calling Supabase Auth over HTTPS on both middleware and page load added extra network wait time on every click.
  * *Updated Plan:* We stopped inserting into `users` during unconfirmed sign-up and now create/sync the profile only after the user verifies their email (`/auth/callback` or first login). For read-only page loads, we switched to local JWT signature checks (`getClaims()`) using Supabase's public keys, while keeping full server round-trip verification (`getUser()`) on every action that writes or deletes data.

* **2026-11-29: Aggregating Dashboard Balances in SQL Instead of Downloading Every Group's Full History:**
  * *Original Day 1 Plan:* Fetch active expenses, splits, and settlements into Node.js and run our TypeScript balance math for both the group page and the main dashboard.
  * *Problem Found:* That worked cleanly inside a single group, but on `/dashboard` (and in the desktop group-switcher sidebar on `/groups/[id]`) it meant downloading every historical bill and split from *all* of a user's groups on every visit, while also sending unused member email addresses to the browser.
  * *Updated Plan:* Inside `/groups/[id]`, we still load that single group's active entries and run our unit-tested TypeScript math (`computeNetBalances` and `simplifyDebts`), while the sidebar switcher now runs one small query fetching just group names and roles. On `/dashboard`, we switched per-group net totals to SQL `SUM ... GROUP BY` queries (keeping departed members' past bills included by filtering only `deleted_at IS NULL`), backed by a Vitest check proving the SQL summary matches `computeNetBalances()` to the paisa, and removed member emails from client payloads.

* **2026-11-29: Locking Groups During Writes, Preventing Empty Ownerless Groups & Adding Idempotency:**
  * *Original Day 1 Plan:* Check that a member's balance is `PKR 0.00` before letting them leave, promote the earliest active member if the owner leaves, and rely on disabling the Save button while a form is submitting to prevent duplicate entries.
  * *Problem Found:* Without a database lock, two things happening at once could corrupt group rules: Ali (at `PKR 0`) could tap **Leave Group** at the exact same moment Sara added a bill splitting dinner with Ali. Both transactions would see the old state and succeed, leaving a departed member owing money. Also, if everyone settled up and the very last member left, the group stayed in the database with zero owners, and a dropped mobile connection followed by a retry could submit the same settlement twice.
  * *Updated Plan:* Every transaction that modifies a group's bills, settlements, or members now locks that group's row first (`SELECT ... FOR UPDATE`) so concurrent edits in the same group run one at a time. We also blocked the sole remaining member from leaving (prompting them to delete the settled group instead), auto-rotated the group's invite link whenever an owner removes a member, and attached a client-generated UUID (`clientId`) plus an `updated_at` check so retries and simultaneous edits cannot create duplicates or silently overwrite changes.

* **2026-11-29: Adding Tracked SQL Migrations & Fixing `postgres` v4 Pipelining Stalls on Supabase Pooler:**
  * *Original Day 1 Plan:* Push schema changes with `drizzle-kit push`, apply Row-Level Security from a separate SQL script, and connect Drizzle to Supabase's port `6543` transaction pooler with `{ prepare: false }`.
  * *Problem Found:* Relying only on `db:push` and a separate RLS script meant schema changes weren't tracked in migration files and a new table could accidentally miss RLS. Worse, during live local testing against Mumbai (`ap-south-1`), pages froze for `18–23s` and threw `CONNECTION_DESTROYED` (`CANCEL_UNANSWERED`): `postgres` v4 pipelines multiple queries onto one socket by default (`max_pipeline: 100`), which caused parallel unnamed-statement queries to stall on Supabase's transaction pooler until our query timeout killed the connection.
  * *Updated Plan:* Declared `.enableRLS()` and partial active-row indexes directly on the tables in `src/db/schema.ts` with versioned SQL migrations under `drizzle/`, and configured the database pool with `max_pipeline: 1` and `max: 6` so each pooler socket finishes one query cleanly before sending the next, dropping warm parallel reads from timeouts down to ~380ms.

* **2026-12-01: Switching Email Confirmation to Cross-Device `token_hash` + `verifyOtp` & Adding Responsive Route Toast Notices:**
  * *Original Day 1 Plan:* Use Supabase's default PKCE `emailRedirectTo` link (`code` exchange) on `/auth/callback` and rely on inline form banners without cross-route toast feedback after redirects.
  * *Problem Found:* In production, Supabase's PKCE confirmation link failed when opened in another browser, device, or email in-app webview because the `pkce_*` code verifier cookie was missing there, bouncing users to `/login` with `"That confirmation link is invalid or has expired. Please log in or sign up again."` even though Supabase had already verified their account. In addition, `/auth/callback` needed to copy session cookies directly onto `NextResponse.redirect()`, and auth/group redirects gave no post-navigation toast confirmation.
  * *Updated Plan:* Updated `/auth/callback` (`src/app/auth/callback/route.ts`) to verify cross-device `token_hash` + `type` tokens via `supabase.auth.verifyOtp()` (retrying `type: "signup"` when `type === "email"`, with PKCE `code` exchange kept as a fallback), extract safe relative paths from `?next=` or `?redirect_to=`, and attach `setAll` session cookies directly onto `NextResponse.redirect()`. Paired this with the Supabase Confirm Signup template (`{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=signup`) plus `/**` redirect allow-list wildcards, and added a centralized `src/lib/toast-events.ts` (`?notice=...`) registry with `<RouteToastObserver />` + `useActionToast` in `src/components/ui/ToastProvider.tsx` so auth and group redirects show consistent toast feedback.

* **2026-12-01: MRU Group Switcher, Pagination & Sequential Shell-Only Prefetching (`PrefetchKind.AUTO`):**
  * *Original Day 1 Plan:* Render a flat list of all user groups in the sidebar and on `/dashboard` using default `<Link>` prefetching.
  * *Problem Found:* Rendering every group at once does not scale cleanly. On top of that, calling Next.js 15's `router.prefetch(href)` without `{ kind: "auto" }` defaults to `PrefetchKind.FULL` (`app-router-instance.js`), which fires full Postgres queries in the background and caches dynamic group balances in the 5-minute Router Cache, while `<Link prefetch={null}>` fires parallel viewport prefetches on mount before an idle queue can run.
  * *Updated Plan:* Split the group lists into `localStorage`-backed `Recent` (`top 3` MRU, keeping `GET` requests 100% read-only) and paginated `All Groups` (`10` per step in `SidebarGroupSwitcher`, `12` per page in `DashboardGroupGrid`). Forced `prefetch={false}` on group `<Link>` / `<NavigationLink>` rows, warmed only static route shells via `{ kind: "auto" }` through a sequential (`concurrency = 1`) `requestIdleCallback` queue (`200ms` spacing, skipping `saveData` / `2g`, plus `80ms` hover/touch-intent warmup), and paired that with single-pass context-aware skeletons in `groups/[id]/loading.tsx`.

* **2026-12-01: Pre-Deployment Security, Memory-Leak & Cascade-Order Hardening:**
  * *Original Day 1 Plan:* Rely on `ON DELETE CASCADE` from `groups` when deleting settled groups or solo accounts, check `users.email` uniqueness in `updateProfileEmailAction`, and keep navigation/prefetch caches in module memory.
  * *Problem Found:* In `drizzle/0000_initial_schema_rls.sql`, cascading `DELETE FROM groups` on a settled group with prior settlement rows deletes `group_members` before `settlements`, tripping `settlements_group_payer_member_fk` (`ON DELETE RESTRICT`) and leaving group-scoped `is_guest = true` rows orphaned in `public.users`. In addition, `updateProfileEmailAction` let an authenticated user probe whether an email already existed, `/auth/callback` called bare `decodeURIComponent` on raw cookie headers, and background prefetch timers needed cancellation on logout.
  * *Updated Plan:* Explicitly delete `settlements` and `expenses` before `groups` and clean up group-scoped `is_guest = true` rows inside the same transaction (`deleteGroupAction` and `deleteAccountAction`). Also returned a neutral non-enumerating notice in `updateProfileEmailAction`, guarded cookie decoding and `EmailOtpType` parsing in `/auth/callback`, and cancelled pending `requestIdleCallback`/`setTimeout` handles plus cross-account navigation snapshots via `clearWorkspaceNavStore()`.

* **2026-12-18: Interactive Browser-Local Demo (`/demo`), Persistent Mobile Dock, Unified Typography & Upstash REST Rate Limiting:**
  * *Context:* Preparing for public release highlighted four improvements: allowing visitors to explore the real interface before signing up, preventing the mobile bottom bar from remounting across routes, tightening typography and visual noise, and protecting public auth/write endpoints against brute-force and burst abuse without hurting latency or adding CAPTCHA friction.
  * *Updated Plan:* Added a browser-local `/demo` sandbox (`src/lib/demo/`) reusing the production ledger math and workspace components with strict `localStorage` validation and zero DB reads. Promoted `MobileBottomNav` into a persistent root `MobileNavProvider` in `src/app/layout.tsx`, paired self-hosted `Plus Jakarta Sans` UI text with `Inter` for `.tabular-nums` currency figures, standardized all text sizes to clean integers, and added zero-dependency Upstash Redis REST rate limiting (`src/lib/rate-limit/`) with SHA-256 hashed keys, a 2-minute wrong-password cooldown, per-user write throttles, live UI countdowns, fail-open timeouts, and daily keep-alive pings in `/api/cron/keep-alive`.
