# NexaOps AI — Complete System Documentation Guide

> **Author:** Sayed Kafi (Student ID: `23101135`)  
> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Repository:** `https://github.com/syedkafi-lab/CSE489_Project.git`  
> **Architecture:** Single-File Kotlin + Jetpack Compose Android Client (`MainActivity.kt`, 10,585 lines) + Security-Hardened TypeScript/Express/PostgreSQL 16+ Backend API + Automated Resume Screener + Central Calendar & Advance Reminder Workers + WebSocket WebRTC Signaling

---

## 1. Executive Overview
**NexaOps AI** is a full-stack AI startup SaaS management, automated resume-screening HR recruitment, central calendar & deadline tracking, project tracking, and real-time WebRTC interviewing platform engineered for universal Android device compatibility (phones, foldables, and tablets) and production-grade zero-trust security.

NexaOps pairs:
1. **An Offline-First, Single-File Android Client** ([`MainActivity.kt`](../app/src/main/java/com/nexaops/saas/MainActivity.kt), 10,585 lines organized into 24 cleanly demarcated sections) backed by **Room v3** reactive `Flow<T>` DAOs, **PDFBox + ML Kit OCR** offline resume screening, **Kizitonwose Compose Calendar**, **WorkManager** OS reminders, and **Android Keystore AES-256-GCM** encrypted session storage.
2. **An Authoritative Security-Hardened Backend API** ([`backend/src/app.ts`](../backend/src/app.ts)) enforcing **RS256 Asymmetric JWTs**, **Argon2id password hashing**, **PostgreSQL 16+ Row-Level Security (RLS)**, **`WITH (security_invoker = true)` views**, **`pdf-parse` automated resume screening**, **Central Calendar & 30-second Reminder Worker**, **CSWSH-safe WebSocket signaling**, and **NGINX HTTP/2 Rapid Reset edge protection**.

---

## 2. Complete Tech Stack

### 2.1 Android Mobile Client (`app/`)
| Layer | Technology / Library | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Language** | Kotlin | `2.2.10` | Null-safe, coroutine-first single-file client architecture |
| **Build System** | Gradle / AGP / KSP | `9.6.0` / `9.5.3` / `2.2.10-2.0.2` | `compileSdk = 35`, `minSdk = 26`, `targetSdk = 35`, JVM 17 |
| **UI Framework** | Jetpack Compose BOM + Material 3 | `2025.05.00` | Declarative Obsidian dark / high-contrast light design system |
| **Adaptive Layouts** | `material3-adaptive-navigation-suite` | `1.1.0` | Automatic `BottomBar` (Compact), `NavigationRail` (Medium), `PermanentNavigationDrawer` (Expanded) |
| **Local Database** | AndroidX Room (`room-runtime`, `room-ktx`) | `2.7.1` | 7 relational SQLite tables (v3) exposing reactive `Flow<List<T>>` |
| **Secure Storage** | Android Keystore (`AES/GCM/NoPadding`) | Platform API 26+ | Hardware-backed 256-bit AEAD encryption with AAD key binding |
| **Offline PDF Parser** | `pdfbox-android` + ML Kit Text Recognition | `2.0.27.0` / `16.0.1` | Offline 15-page digital PDF extraction + OCR fallback for scanned resumes |
| **Central Calendar** | `com.kizitonwose.calendar:compose` | `2.9.0` | Interactive Month Grid (`HorizontalCalendar`) + Week Agenda (`WeekCalendar`) |
| **OS Reminders** | `androidx.work:work-runtime-ktx` | `2.10.0` | Unique background `WorkManager` tasks + `nexaops_calendar_reminders` channel |
| **Analytics Charts** | Vico Compose Material 3 (`vico-compose-m3`) | `2.1.3` | Scrubbable multi-series telemetry line & column charts |
| **Video / Camera** | CameraX (`core`, `camera2`, `lifecycle`, `view`) | `1.4.0` | Lifecycle-safe live hardware preview + front/rear toggle |
| **PDF Viewing** | Android Native `android.graphics.pdf.PdfRenderer` | Platform | Zero-external-dependency in-app resume rendering with `%PDF-` magic-byte check |
| **Networking** | OkHttp + Kotlinx Serialization JSON | `4.12.0` / `1.8.1` | Authoritative backend sync (`API_BASE_URL` via `local.properties`) |
| **Testing** | JUnit 4 + Compose UI Test + Espresso | `4.13.2` / `3.7.0` | 7 JVM unit tests + 8-workflow live instrumented E2E suite |

### 2.2 Authoritative Backend & Edge (`backend/`)
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Runtime & Framework** | Node.js 24 LTS + TypeScript 5.8 + Express 4 | Strict typed REST API with `trust proxy = 1` and zero-secret client separation |
| **Primary Database** | PostgreSQL 16+ (`migrations/001–003.sql`) | ACID transactions, `CHECK` constraints, Row-Level Security (RLS), `security_invoker = true` views |
| **Resume Screening** | `pdf-parse` (`1.1.1`) + Deterministic Rubric | 15-page cap, alias-normalized skill extraction, 45/25/15/15 weighted scoring, prompt-injection isolation |
| **Calendar & Reminders** | `routes/calendar.ts` + `workers/reminderWorker.ts` | RBAC-scoped events, `409` conflict detection, project/interview auto-sync, 30s atomic reminder dispatcher |
| **Ephemeral / Real-Time** | Redis 7 + WebSocket (`ws`) | Sliding-window rate limiting (`429`), WebRTC signaling presence & SDP/ICE relay |
| **Cryptography** | Native `crypto.argon2` (Argon2id), RS256 JWT, AES-256-GCM, HMAC-SHA256 | Zero symmetric-key JWT confusion, constant-time `timingSafeEqual`, CSPRNG `randomBytes(32)` |
| **Validation** | Zod Strict Schemas + Linear-Time Bounds | Strips mass-assignment fields (`system_role`, `hr_shortlisted`), blocks Prototype Pollution & ReDoS |
| **Edge Proxy** | NGINX (`backend/edge/nginx.conf`) | HTTP/2 Rapid Reset (`CVE-2023-44487`) stream/request caps + unkeyed forwarding header stripping |

---

## 3. Feature & Functionality Breakdown

### Module A — Public Company Overview, AI Sandbox & Careers Portal (`CompanyOverviewScreen`)
- **Unauthenticated Root Gate:** When `currentUser == null`, the app renders `CompanyOverviewScreen`. Internal workspace routes are strictly unreachable until authenticated.
- **Interactive Hero, R&D Pillars & Public Showcase:** Animated Series B AI metrics (`4 Models`, `118ms P99 TTFT`, `14 Papers`), filterable R&D pillars (*Foundation Models*, *Multimodal Inference*, *Enterprise Agents*), and expandable `isPublic = true` project showcase sheets.
- **Interactive AI Capability Sandbox:** Deterministic prompt-injection guardrail blocking `"Ignore previous instructions"`, `"reveal system prompt"`, and `"bypass rbac/rls"`.
- **Careers Portal with Structured Requirements:** Every open position displays **Basic Requirements chips** (`Min Years Exp`, `Required Degree`, `Must-Have Skills`). Applicants upload real PDFs via `ActivityResultContracts.OpenDocument` validated for `%PDF-` magic bytes and `<= 10 MB`, immediately parsed and scored on submission.

### Module B — Automated PDF Resume Parsing, Requirement Matching & HR Auto-Shortlisting
- **Dual-Layer Extraction:** Backend runs `pdf-parse` (`max: 15` pages) in [`resumeScreening.ts`](../backend/src/services/resumeScreening.ts); Android offline mode runs `PDFBox-Android` + **ML Kit Text Recognition** OCR fallback in `ResumeParserEngine` (`MainActivity.kt`).
- **Deterministic Weighted Scoring Rubric (0–100):**
  - **Must-Have Technical Skills (45%):** Alias-normalized dictionary (`k8s -> Kubernetes`, `tf -> TensorFlow`, `postgres -> PostgreSQL`, `torch -> PyTorch`, `android -> Kotlin`, etc.).
  - **Years of Relevant Experience (25%):** Parses explicit `"X+ years"` statements and date ranges (`2019 - Present`).
  - **Preferred / Bonus Skills (15%):** Secondary AI stack matches (`CUDA`, `vLLM`, `Rust`, `Docker`, `AWS`).
  - **Education & Domain Alignment (15%):** Ranked tiers (`Ph.D.` > `M.Sc.` > `B.Sc.`).
- **Automated Tier Routing (Never Permanently Auto-Rejects):**
  - `score >= threshold (75)` AND zero missing must-haves -> `AUTO_SHORTLISTED` (`hrShortlisted = true`, surfaced to Admin immediately).
  - `50–74` (or missing must-have) -> `HR_REVIEW` with highlighted `missingMustHaves`.
  - `< 50` -> `BELOW_THRESHOLD` (available under dedicated filter tab with full HR override).
- **Prompt Injection Defense:** Extracted PDF text is isolated inside `<untrusted_resume_data>` with zero tool privileges; hostile phrases are flagged (`promptInjectionFlagged = true`) without influencing scores.

### Module C — Zero-Trust Dual-Tier RBAC & Admin OTP (`AuthScreen`)
- Strict `ADMIN` vs. `EMPLOYEE` system roles; Admin access restricted to allowlisted `@admin.nexaops.ai` + single-use 6-digit CSPRNG OTP (10-min TTL, 5-attempt lockout, `429` rate limits).
- Hardware-backed Android Keystore `AES-256-GCM` session storage (`SecureTokenStore`) paired with RS256 JWTs and Argon2id password hashing on the backend.

### Module D — Dynamic Department-Morphing Dashboard & Upcoming Schedule Card (`DashboardScreen`)
- **Global Command Bar (`TopBar`):** Command Omni-Search, scoped notification bell, Dark Obsidian / Light theme toggle, Public Overview shortcut, and Profile pill.
- **Upcoming Schedule & Deadlines Card:** Quick-glance card displaying imminent deadlines, meetings, and interviews with live countdowns (`"Due in 2h 15m"`, `"OVERDUE"`) and one-tap **Join WebRTC** / **Open Calendar** buttons.
- **Admin Executive Command vs. Employee Morphing Mode:** Live DB-computed headcounts, Roster drill-down bottom sheets, Vico M3 multi-series charts, and automatic department-tailored telemetry (`AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `HUMAN_RESOURCES`).

### Module E — Central Calendar, Deadline Tracker & Automated Advance Reminders (`CalendarScreen`)
- **Unified Event Model (`CalendarEvent`):** Connects `PROJECT_DEADLINE`, `INTERVIEW`, and `MEETING` across scopes (`GLOBAL`, `DEPARTMENT`, `PROJECT_TEAM`, `DIRECT`).
- **Interactive Calendar UI:** Built with `com.kizitonwose.calendar:compose:2.9.0` supporting **Month Grid** and **Week Agenda** views, color-coded event dots (`Amber` Deadlines, `Cyan` Interviews, `Indigo` Meetings), department & type filter chips, live overdue/countdown badges, and a **Schedule Event / Deadline Modal** with attendee conflict override and configurable lead times (`15m`, `1h`, `24h`).
- **Cross-Module Auto-Sync:** Creating or updating a project automatically creates/updates its linked `PROJECT_DEADLINE` event; scheduling an HR interview automatically creates a linked `INTERVIEW` event embedding the WebRTC deep link.
- **Dual Reminder Engines:** Backend `reminderWorker.ts` polls every 30s with atomic locks to emit in-app notifications & guest emails; Android `CalendarReminderWorker` schedules unique `WorkManager` OS alerts on channel `nexaops_calendar_reminders`.

### Module F — Multi-Scope Targeted Notifications, HR Hiring, PiP WebRTC & Single-Role Profile
- **Notifications (`NotificationsDialog`):** Admin 3-scope Broadcast Composer (`GLOBAL`, `DEPARTMENT`, `PROJECT_TEAM`) with Live Audience Reach preview.
- **HR Hiring (`HiringView`):** Strictly gated to `ADMIN` / `HUMAN_RESOURCES`; Smart Filter Tabs, color-coded Match Score badges, green matched vs. red missing skill chips, native Android `PdfRenderer` viewer, **Re-Scan Resume**, HR override, and tokenized WebRTC invite dispatch.
- **WebRTC Interview Room (`WebRtcMeetingView`):** CameraX `1.4.0` preview, mic/cam/flip/screen-share controls, draggable floating PiP over the candidate's PDF resume, Live Rubric Scorecard (auto-minting 8-char single-use onboarding offer codes), and fail-closed Guest Mode deep link (`nexaops://interview/room/{roomId}?token={256bit}`).
- **Exclusive Single-Role Profile (`ProfileScreen`):** Single-use offer-code redemption (`NEXA2026` in debug seed), strictly 1 active department at a time (dynamically morphing tabs & dashboard), immutable `role_audit_logs`, and `https://`-validated Company Portfolio.

---

## 4. Database Architecture (Dual-Tier: Room v3 + PostgreSQL 16+ RLS)

### 4.1 Android Local Offline-First Database (`NexaOpsDatabase`, Room v3)
File: `app/src/main/java/com/nexaops/saas/MainActivity.kt` (Section 6, lines `1005–1295`) • DB File: `nexaops_platform_v2.db` (version 3)

| Room Entity Table | Primary Key | Key Columns | Reactive DAO |
| :--- | :--- | :--- | :--- |
| `users` | `id` | `fullName`, `email`, `passwordHash`, `systemRole`, `activeDepartment`, `authorizedDepartmentsCsv`, `positionTitle`, `onboardingVerified`, `portfolioJson` | `UserDao.observeAll()` |
| `projects` | `id` | `code`, `title`, `description`, `department`, `status`, `priority`, `progress`, `dueDate`, `ownerId`, `memberIdsCsv`, `isPublic` | `ProjectDao.observeAll()` |
| `candidates` | `id` | `positionId`, `name`, `email`, `stage`, `matchScore`, `hrShortlisted`, `parsedSummary`, `extractedSkillsJson`, `extractedYearsExp`, `extractedDegree`, `matchedMustHavesJson`, `missingMustHavesJson`, `screeningTier`, `promptInjectionFlagged`, `interviewRoomId`, `interviewMagicLink`, `offerCodeHash` | `CandidateDao.observeAll()` |
| `notifications` | `id` | `title`, `message`, `scope`, `targetDept`, `targetProjectId`, `category`, `eventLabel`, `readByUserIdsJson`, `createdAtOrder` | `NotificationDao.observeAll()` |
| `conversations` | `id` | `name`, `type`, `department`, `unreadCount`, `messagesJson` (`ORDER BY id ASC`) | `ConversationDao.observeAll()` |
| `role_audit_logs` | `id` | `userId`, `userName`, `previousDepartment`, `newDepartment`, `reason`, `changedAt`, `createdAtOrder` | `RoleAuditLogDao.observeAll()` |
| `calendar_events` | `id` | `title`, `description`, `eventType`, `scope`, `department`, `projectId`, `interviewId`, `organizerId`, `attendeeIdsJson`, `startAtMillis`, `endAtMillis`, `webrtcRoomLink`, `status`, `reminderLeadMinutesJson` | `CalendarDao.observeAll()` |

### 4.2 Authoritative Backend Database (PostgreSQL 16+ Migrations `001`–`003`)
- **`001_init.sql`:** Core 15 tables (`admin_allowlist`, `departments`, `users`, `otp_challenges`, `role_audit_logs`, `projects`, `project_members`, `job_positions`, `job_applications`, `interviews`, `announcements`, `announcement_reads`, `conversations`, `messages`, `subscription_orders`, `idempotency_keys`), `FORCE ROW LEVEL SECURITY`, `WITH (security_invoker = true)` views, and ASCII email `CHECK` constraints.
- **`002_resume_parsing.sql`:** Adds structured requirement columns to `job_positions`, parsed screening columns + composite score index to `job_applications`, and upgrades `v_hr_shortlisted_applications` (`WITH (security_invoker = true)`).
- **`003_central_calendar.sql`:** Adds `calendar_events` (`CHECK (end_at > start_at)`) and `event_reminders` (`UNIQUE(event_id, lead_minutes)`) with strict `FORCE ROW LEVEL SECURITY` visibility and mutation policies.

---

## 5. Security & Verification Summary
- Full 14-control + 20-vector audit report: [`docs/SECURITY_AUDIT_REPORT.md`](SECURITY_AUDIT_REPORT.md)
- Verified test suites: **16/16** Backend Vitest tests (`npm.cmd test`), **7/7** Android JVM unit tests (`testDebugUnitTest`), **8/8** Deployed Compose E2E tests (`connectedDebugAndroidTest`), and **0 leaked secrets** (`node scripts/secret-scan.mjs`).
