# ClubSync — Club Budget, Expense & Operations Portal

**Team Fun — AIROST 26/27 Project (Problem 1: _Club Budget and Expense Tracker_)**

ClubSync is a full-stack club finance and operations web application built to replace fragmented spreadsheets, paper receipts, and unstructured chat approvals with real-time club budget tracking, OCR & AI-assisted receipt claims, transparent two-stage audits, role-protected AI helpdesk guidance, and unified club operations.

> **Live Vercel Demo URL:** `https://utm-club-member-finance-manager-utm.vercel.app/`

---

## Key Features

### 1. Authentication & Role-Based Access
- Email and password sign-up, login, and password recovery powered by **Supabase Auth**.
- PIN-protected Admin/Owner mode unlocking (`verify_role_passcode` PostgreSQL RPC) across **`member`**, **`treasurer`** (Admin), and **`owner`** roles.
- Granular per-admin permissions (`can_manage_activities`, `can_manage_finance`, `can_manage_claims_fees`, `can_manage_equipment`, `can_manage_transport`, `can_manage_posters_polls`, `can_manage_members`, `can_view_sensitive_profiles`, `can_manage_public_page`) plus a trigger-protected `public.users` role guard.

### 2. Unified Cashbook Ledger & Financial Sheet (`LedgerSection.tsx`)
- Unified **Bank** & **Cash** running cashbook combining Opening Balances, manual Ledger `IN`/`OUT` entries, Verified Member & Guest Activity Fees, and Approved Claim disbursements.
- **Dedicated Optional Receipt / Proof Column:** Attach, trace, preview, replace, or remove supporting proof (`PDF`, `JPG`, `PNG`, `WebP`, and documents) directly on desktop rows, mobile cards, the inline `+ Add Row` entry bar, or the Add/Edit Record modal.
- **In-App Proof Preview & Multi-Sheet Export:** Preview uploaded images and PDFs inside the app (including Claim Receipt + Payout Proof switching) and export `.xlsx` workbooks with live Excel formulas (**SheetJS `XLSX`**) and a `Receipt / Proof` column.
- Optional **Per-Event Budget Caps (`budgets.allocated_amount`)** with color-coded health progress bars (`< 80%` Healthy, `80%–99%` Near Budget Limit, `>= 100%` Over Budget), collapsible **Visual Spend Breakdown**, Unpaid Fees tracking, and **Budget Plan** variance view.

### 3. Multi-Receipt OCR & AI PDF Auto-Fill Claims
- Drag-and-drop and live camera capture (`ReceiptDropzone.tsx`) with multi-receipt vertical JPG stitching and **browser-side OCR (`tesseract.js` + `receiptParser.ts`)** for image receipts.
- **Server-Side AI PDF Receipt Auto-Fill (`/api/receipt-pdf-scan`):** Automatically extracts merchant, date, and total RM from uploaded PDF receipts using `GEMINI_API_KEY` on the server when configured.
- **Live Remaining-Budget Preview** in both `ClaimFormModal.tsx` and `AuditReviewModal.tsx`.
- Automated fuzzy **Duplicate Claim Detection (`duplicateClaimDetector.ts`)**, configurable **Two-Stage Approval** (Treasurer verification + Owner final sign-off), and **Pre-Claim** cash advances with cap settlement.

### 4. Events, Public Registration & Anti-Cheat Equipment Loans
- Flexible activity formats (In-Person Events, Online Activities, Self-Paced Programs, and Fee Collections) with RSVPs, carpool/transport coordination, and **QR Entry Passes (`jsQR`)**.
- Shareable, admin-customizable **Public Landing Page & Guest Event Registration (`/e/[slug]`)** with receipt uploads, lookup codes, and status tracking.
- **Equipment Inventory & Approval Workflow (`EquipmentSection.tsx`):** Enforces pending approval for restricted equipment, requires **admin return verification** (`Return Pending` → verified returned) to prevent self-return cheating, and supports admin/owner-editable available stock counts.

### 5. Gemini AI Helpdesk & Portal Bot (`FloatingChatDock.tsx`)
- **Club Lounge**, **Direct Messages**, **Member Directory**, and **AI Helpdesk / Portal Bot** inside `FloatingChatDock.tsx`.
- **Server-Only Gemini AI Integration (`/api/helpdesk`):** Calls the Google Gemini REST API strictly on the server using `x-goog-api-key` (`GEMINI_API_KEY` is never exposed to the browser), with model fallback, timeout handling, and a **Stop** generation button.
- **Strict Role & Permission Confidentiality:** Enforces client- and server-side sanitization so members never see club financials or admin-only data, never sends PII (IC numbers, bank numbers, private emails/phones) to AI, and restricts direct navigation buttons (`actionTab`) to permitted views/forms only.
- **Automatic Offline/Rule-Based Fallback (`chatbotEngine.ts`):** Seamlessly falls back to the local rule-based **Portal Bot** & custom admin FAQ rules (`ChatbotTrainerModal.tsx`) if `GEMINI_API_KEY` is unset or offline.

### 6. Theme Studio, PWA & Network Resilience
- **Theme Studio & Appearance:** Composable mesh backdrops, animated effects, Liquid Glass UI, and full Dark Mode support.
- **Installable PWA:** Persistent **Install App** button available both before and after sign-in (`manifest.ts`).
- Persistent `NetworkStatusBanner.tsx`, loading skeletons (`loading.tsx`, `LoadingSkeletons.tsx`), `ErrorBoundary`, global `error.tsx`, custom `not-found.tsx`, and **Supabase Realtime** live sync + budget alerts.

---

## Tech Stack
- **Frontend:** Next.js `^15.5.29` (App Router), React `^19.0.0`, TypeScript `^5`, Tailwind CSS `^4.0.9`, Lucide React (`^0.477.0`)
- **Backend & Database:** Supabase (`@supabase/supabase-js ^2.49.1` — PostgreSQL, Auth, Storage, Realtime, RPC, RLS)
- **AI (Server-Only, Optional):** Google Gemini REST API via Next.js Route Handlers (`/api/helpdesk`, `/api/receipt-pdf-scan`)
- **Browser Processing:** `tesseract.js` (`^6.0.1`), SheetJS (`XLSX`), `jsQR`
- **Hosting & CI/CD:** Vercel & GitHub

---

## Prerequisites
- **Node.js** `v18+` or `v20+` and **npm**
- A **Supabase** project
- *(Optional)* A **Google Gemini API key** for the server-side AI Helpdesk and PDF receipt auto-fill

---

## Local Setup & Installation Steps

### Step 1: Clone the repository
```bash
git clone https://github.com/Chongcl/UTM-Club-member-finance-manager.git
cd utm-chess-finance
```

### Step 2: Install dependencies
```bash
npm install
```

### Step 3: Configure environment variables (Keep Keys Private!)
Copy `.env.example` to `.env.local` and fill in your credentials:
```bash
cp .env.example .env.local
```
Edit `.env.local` (never commit `.env.local` or real API keys to GitHub):
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key

# Server-only Gemini AI key (do NOT prefix with NEXT_PUBLIC_)
GEMINI_API_KEY=your-gemini-api-key-here
# Optional: override default fast model chain
# GEMINI_MODEL=gemini-2.5-flash
```
- **API Key Security:** `GEMINI_API_KEY` is read **only on the server** inside `/api/helpdesk` and `/api/receipt-pdf-scan`. It is never bundled into client JavaScript or exposed in the repository.
- **Graceful Fallback:** If `GEMINI_API_KEY` is omitted, the app still runs cleanly — the Helpdesk automatically uses the built-in local rule-based Portal Bot, and image receipt OCR continues working locally via Tesseract.

### Step 4: Database & Storage setup
Open your **Supabase Dashboard → SQL Editor → New Query** and configure the database and storage:
1. Run the base schema setup scripts (`supabase_phase1_flexible_activities.sql`, `supabase_change_email_rpc.sql`, `supabase_public_event_status_lookup.sql`) and chronological migrations inside `supabase/migrations/` (`20261121_*` through `20261129_ledger_receipts_and_rls.sql`).
2. Run `supabase/security_hardening.sql` to verify **Row-Level Security (RLS)** across all public tables, attach the role-escalation protection trigger (`trg_protect_user_role`), lock down `club_settings`, and protect the `receipts` storage bucket.
3. Ensure a storage bucket named **`receipts`** exists under **Supabase Dashboard → Storage** (the SQL policies allow receipt & QR uploads while blocking anonymous updates or deletions).

### Step 5: Run the development server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Build & Deployment Steps

### Production Build Check
```bash
npx tsc --noEmit && npm run build
npm run start
```
Verify there are zero TypeScript or Next.js build errors before deploying.

### Vercel Deployment
1. Push your repository to **GitHub**.
2. Import the repository into **Vercel** (set **Root Directory** to `utm-chess-finance` if deploying from the outer folder).
3. Under **Project Settings → Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY` *(optional, server-only secret for AI Helpdesk & PDF receipt auto-fill)*
4. Click **Deploy**. Every subsequent push to `main` automatically triggers a new Vercel production build.

---

## Project Structure

```text
utm-chess-finance/
├── .env.example                       # Environment variable placeholders (no secrets)
├── package.json                       # Scripts & dependencies (next, react, supabase-js, tesseract.js)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── helpdesk/route.ts      # Server-only Gemini AI helpdesk & role/PII sanitizer
│   │   │   └── receipt-pdf-scan/route.ts # Server-only Gemini PDF receipt auto-fill endpoint
│   │   ├── e/[slug]/page.tsx          # Public guest event registration & QR pass lookup page
│   │   ├── error.tsx                  # Global client route error boundary
│   │   ├── globals.css                # Tailwind CSS v4 styles
│   │   ├── layout.tsx                 # Root App Router layout & metadata
│   │   ├── loading.tsx                # App Router transition loading UI
│   │   ├── manifest.ts                # Installable PWA web manifest
│   │   ├── not-found.tsx              # Branded 404 fallback page
│   │   └── page.tsx                   # Main portal entry point
│   ├── components/
│   │   ├── ActivityLogSection.tsx     # Audit trail & soft-delete restore console
│   │   ├── AuditReviewModal.tsx       # Claim review, 2-stage approval & live budget impact
│   │   ├── BudgetModal.tsx            # Activity/event creator with budget cap & fee tiers
│   │   ├── ChatbotTrainerModal.tsx    # Admin rule CRUD, variable picker & unanswered inbox
│   │   ├── CinematicHub.tsx           # Announcements carousel & interactive polls
│   │   ├── ClaimFormModal.tsx         # 3-step claim & pre-claim wizard with OCR/PDF auto-fill
│   │   ├── ClubSyncApp.tsx            # Core portal orchestrator & Supabase Realtime listener
│   │   ├── EquipmentSection.tsx       # Equipment inventory, approvals & admin return check
│   │   ├── ErrorBoundary.tsx          # Per-section React Error Boundary
│   │   ├── EventOperationsModal.tsx   # RSVPs, carpool & QR attendance management
│   │   ├── FloatingChatDock.tsx       # Club Lounge, DMs, People directory & Gemini AI Helpdesk
│   │   ├── LedgerSection.tsx          # Unified cashbook, optional Receipt/Proof column & Excel export
│   │   ├── LoadingSkeletons.tsx       # Dashboard, Ledger & Claims skeleton loaders
│   │   ├── MemberProfileModal.tsx     # Member summary modal
│   │   ├── MobileBottomNav.tsx        # Responsive bottom navigation bar
│   │   ├── Navbar.tsx                 # Top navigation, role switcher, PWA install & drawer
│   │   ├── NetworkStatusBanner.tsx    # Offline/reconnecting & query retry banner
│   │   ├── NotificationBell.tsx       # Live reminders (loans, claims, 80%/100% budget alerts)
│   │   ├── PreClaimReviewModal.tsx    # Pre-claim approval & cash advance disbursement review
│   │   ├── ProfileSection.tsx         # Member profile, DuitNow QR & email/password updates
│   │   ├── PublicLandingEditorModal.tsx # Customizer for public landing page sections & FAQs
│   │   ├── PublicLandingPage.tsx      # Public club homepage, PWA install & sign-in portal
│   │   ├── QrScannerModal.tsx         # Camera/image QR attendance & lookup scanner
│   │   ├── ReceiptDropzone.tsx        # Drag-and-drop/camera, JPG stitch, Tesseract OCR & PDF scan
│   │   └── RecordHistoryModal.tsx     # Field-level edit diff modal
│   └── lib/
│       ├── activityConfig.ts          # Activity format, schedule & fee-tier helpers
│       ├── chatbotEngine.ts           # Role/permission sanitizer & offline rule-based chatbot engine
│       ├── duplicateClaimDetector.ts  # Fuzzy duplicate receipt/claim matching
│       ├── equipment.ts               # Equipment normalization, approval & stock helpers
│       ├── history.ts                 # Soft-delete & edit audit trail helpers
│       ├── memberLookup.ts            # Member matching across directory & profiles
│       ├── notifications.ts           # Live reminders builder (equipment, claims, budgets)
│       ├── publicLanding.ts           # Public landing page config defaults & types
│       ├── receiptParser.ts           # Deterministic Malaysian receipt parser & anomaly flags
│       ├── supabase.ts                # Supabase client & core TypeScript interfaces
│       └── whatsapp.ts                # WhatsApp helper utilities
└── supabase/
    ├── security_hardening.sql         # RLS enforcement, role trigger & storage hardening
    └── migrations/                    # Incremental SQL schema, RLS & Realtime migrations
```
