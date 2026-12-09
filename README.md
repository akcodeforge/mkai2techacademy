# M KAI² TECH ACADEMY — Online Learning & Coaching Platform

> "Give Us Chance To Improve Your Life"
> Established 2024 | Lucknow, Uttar Pradesh, India

---

## Phase 1: Foundation Implementation Summary

### 1. Database Architecture & Migrations
- **Local Relational Database:** SQLite (`file:./dev.db`) managed through Prisma ORM with version-controlled migrations (`prisma/migrations/20261109073415_init/migration.sql`).
- **Production PostgreSQL Migration:** Generated and versioned in `prisma/migrations/production_postgresql_init.sql` (native PostgreSQL ENUMs, Decimals, JSONB, foreign keys, and indexes).
- **Core Entities Implemented (37+):**
  - **Identity & RBAC:** `User`, `StudentProfile`, `AdminProfile`, `AdminBatchAssignment`, `SubjectTeacherAssignment`, `SessionLease`, `PolicyAcceptance`, `Preference`, `PushSubscription`.
  - **Academic LMS:** `Category`, `Course`, `Batch`, `Subject`, `Chapter`, `Topic`, `Lecture`, `Material`, `LectureProgress`.
  - **Commerce & Ledgers:** `Order`, `Payment`, `Entitlement`, `Invoice`, `Refund`, `CreditNote`, `Coupon`, `CouponRedemption`, `RewardLedger`.
  - **Operations & CMS:** `AuditEvent`, `RecycleBinItem`, `Ticket`, `TicketMessage`, `Faculty`, `Testimonial`, `FAQ`, `BatchAnnouncement`, `AnnouncementPopup`, `Review`, `Wishlist`, `Notification`, `Certificate`.

### 2. Authentication & Authorization (RBAC)
- **Student Authentication:** Google OAuth callback handler with automatic referral code generation, welcome preferences, and mandatory policy acceptance tracking.
- **Admin Authentication:** Multi-tier authentication with **Mandatory Two-Factor Authentication (2FA)**.
  - TOTP via Authenticator apps (`otplib`) with QR code generation.
  - Email OTP fallback.
  - Single-use hashed backup recovery codes (stored via `bcryptjs`).
- **Admin Inactivity Timeout:** Enforces configurable session expiry (15, 30, or 60 minutes) for admin sessions.
- **Scope Isolation:**
  - `SUPER_ADMIN`: Academy-wide control over all courses, batches, financials, audit logs, and settings.
  - `BATCH_ADMIN`: Strictly scoped to assigned batches and subjects. Prevented from accessing unrelated batches, altering pricing, or viewing financial/audit logs.
  - `STUDENT`: Cannot access administrative routes; cannot alter registered email or mobile number directly.

### 3. Video Playback Session Lease Protocol
- Enforces single-device video streaming per student.
- Active video playback requires a server-issued lease with 30-second heartbeats.
- Simultaneous playback attempts on a second device receive `409 Conflict`.
- Stale sessions automatically release after 15 minutes of inactivity.

### 4. Administrative Audit Logging
- Immutable audit log tracking: actor, action, affected entity, old/new state snapshots, IP address, and browser user agent.
- Sensitive action alerts for deletions, permission alterations, and refunds.
- Batch Admins are strictly forbidden from viewing or modifying audit logs.

---

## Local Development Setup

### Prerequisites
- Node.js v20+ or v22+
- pnpm v10+

### Step-by-Step Setup
1. **Clone & Install Dependencies:**
   ```bash
   pnpm install
   ```

2. **Configure Environment:**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```

3. **Apply Database Migrations:**
   ```bash
   pnpm exec prisma migrate dev
   ```

4. **Seed Foundation Accounts & Catalog:**
   ```bash
   node scripts/seed.js
   ```

5. **Run Automated Test Suite:**
   ```bash
   node scripts/test-phase1.js
   ```

6. **Start Local Development Server:**
   ```bash
   pnpm dev
   ```
   Open `http://localhost:3000` in your browser.
