# NexaOps AI — Complete System Documentation Guide

> **Author:** Sayed Kafi (Student ID: `23101135`)  
> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Repository:** `https://github.com/syedkafi-lab/CSE489_Project.git`  
> **Architecture:** Single-File Kotlin + Jetpack Compose Android Client (`MainActivity.kt`) + Security-Hardened TypeScript/Express/PostgreSQL 16+ Backend API + WebSocket WebRTC Signaling

---

## 1. Executive Overview
**NexaOps AI** is a full-stack AI startup SaaS management, HR recruitment, project tracking, and real-time WebRTC interviewing platform engineered for universal Android device compatibility (phones, foldables, and tablets) and production-grade zero-trust security.

Unlike prototype apps that hardcode permissions in UI buttons, NexaOps pairs:
1. **An Offline-First, Single-File Android Client** ([`MainActivity.kt`](../app/src/main/java/com/nexaops/saas/MainActivity.kt), 8,573 lines organized into 23 cleanly demarcated sections) backed by **Room v2** reactive `Flow<T>` DAOs and **Android Keystore AES-256-GCM** encrypted session storage.
2. **An Authoritative Security-Hardened Backend API** ([`backend/src/app.ts`](../backend/src/app.ts)) enforcing **RS256 Asymmetric JWTs**, **Argon2id password hashing**, **PostgreSQL 16+ Row-Level Security (RLS)**, **`WITH (security_invoker = true)` views**, **CSWSH-safe WebSocket signaling**, and **NGINX HTTP/2 Rapid Reset edge protection**.

---

## 2. Complete Tech Stack

### 2.1 Android Mobile Client (`app/`)
| Layer | Technology / Library | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Language** | Kotlin | `2.2.10` | Null-safe, coroutine-first single-file client architecture |
| **Build System** | Gradle / AGP / KSP | `9.6.0` / `9.5.3` / `2.2.10-2.0.2` | `compileSdk = 35`, `minSdk = 26`, `targetSdk = 35`, JVM 17 |
| **UI Framework** | Jetpack Compose BOM + Material 3 | `2025.05.00` | Declarative Obsidian dark / high-contrast light design system |
| **Adaptive Layouts** | `material3-adaptive-navigation-suite` | `1.1.0` | Automatic `BottomBar` (Compact), `NavigationRail` (Medium), `PermanentNavigationDrawer` (Expanded) |
| **Local Database** | AndroidX Room (`room-runtime`, `room-ktx`) | `2.7.1` | 6 relational SQLite tables exposing reactive `Flow<List<T>>` |
| **Secure Storage** | Android Keystore (`AES/GCM/NoPadding`) | Platform API 26+ | Hardware-backed 256-bit AEAD encryption with AAD key binding |
| **Analytics Charts** | Vico Compose Material 3 (`vico-compose-m3`) | `2.1.3` | Scrubbable multi-series telemetry line & column charts |
| **Video / Camera** | CameraX (`core`, `camera2`, `lifecycle`, `view`) | `1.4.0` | Lifecycle-safe live hardware preview + front/rear toggle |
| **PDF Viewing** | Android Native `android.graphics.pdf.PdfRenderer` | Platform | Zero-external-dependency in-app resume rendering with `%PDF-` magic-byte check |
| **Networking** | OkHttp + Kotlinx Serialization JSON | `4.12.0` / `1.7.3` | Authoritative backend sync (`API_BASE_URL` via `local.properties`) |
| **Testing** | JUnit 4 + Compose UI Test + Espresso | `4.13.2` / `3.7.0` | Unit tests + 8-workflow live instrumented E2E suite |

### 2.2 Authoritative Backend & Edge (`backend/`)
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Runtime & Framework** | Node.js 24 LTS + TypeScript 5.8 + Express 4 | Strict typed REST API with `trust proxy = 1` and zero-secret client separation |
| **Primary Database** | PostgreSQL 16+ (`backend/migrations/001_init.sql`) | ACID transactions, `CHECK` constraints, Row-Level Security (RLS), `security_invoker = true` views |
| **Ephemeral / Real-Time** | Redis 7 + WebSocket (`ws`) | Sliding-window rate limiting (`429`), WebRTC signaling presence & SDP/ICE relay |
| **Cryptography** | Native `crypto.argon2` (Argon2id), RS256 JWT, AES-256-GCM, HMAC-SHA256 | Zero symmetric-key JWT confusion, constant-time `timingSafeEqual`, CSPRNG `randomBytes(32)` |
| **Validation** | Zod Strict Schemas + Linear-Time Bounds | Strips mass-assignment fields (`system_role`, `hr_shortlisted`), blocks Prototype Pollution & ReDoS |
| **File Security** | Isolated Storage Service + Magic-Byte Inspector | 10 MB cap, `%PDF-` / `PK` DOCX check + XXE `<!DOCTYPE>`/`<!ENTITY>` rejection, UUID renaming |
| **Edge Proxy** | NGINX (`backend/edge/nginx.conf`) | HTTP/2 Rapid Reset (`CVE-2023-44487`) stream/request caps + unkeyed forwarding header stripping |

---

## 3. Feature & Functionality Breakdown

### Module A — Public Company Overview, AI Sandbox & Careers Portal (`CompanyOverviewScreen`)
- **Unauthenticated Root Gate:** When `currentUser == null`, the app always renders `CompanyOverviewScreen`. Internal routes (`Dashboard`, `Projects`, `Hiring`, `Meet`, `Messages`, `Profile`) are strictly unreachable until authenticated.
- **Interactive Hero & R&D Focus Pillars:** Displays animated Series B AI metrics (`4 Models`, `118ms P99 TTFT`, `14 Papers`) and filterable R&D pillars (*Foundation Models*, *Multimodal Inference*, *Enterprise Agents*).
- **Public Project Showcase:** Expandable `ModalBottomSheet` cards exposing only `isPublic = true` research milestones.
- **Interactive AI Capability Sandbox:** Lets visitors test prompts against Nexa-3 with streamed token output and a **deterministic prompt-injection guardrail** blocking `"Ignore previous instructions"`, `"reveal system prompt"`, and `"bypass rbac/rls"` strings.
- **Dedicated Careers & PDF Resume Portal:** External candidates filter open roles by department and apply via `PublicPositionApplicationSheet`, using Android's `ActivityResultContracts.OpenDocument` picker to upload real PDF resumes validated for `%PDF-` magic bytes and <= 10 MB size.

### Module B — Zero-Trust Dual-Tier RBAC & Admin OTP (`AuthScreen`)
- **Strict 2-Tier System Role (`SystemRole.ADMIN` vs `SystemRole.EMPLOYEE`):** Public registration never accepts client-supplied admin roles.
- **Admin Allowlist + Single-Use 6-Digit OTP:** Admin login/registration requires an allowlisted `@admin.nexaops.ai` address plus a cryptographically random 6-digit OTP (10-minute TTL, max 5 failed attempts before lockout, atomic single-use consumption).
- **Department-Scoped Sub-Capabilities:** Employees hold strictly **one active department** (`UNASSIGNED`, `AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `HUMAN_RESOURCES`). Only `ADMIN` and `HUMAN_RESOURCES` can view applicants and `HiringScreen`.

### Module C — Dynamic Department-Morphing Command Dashboard (`DashboardScreen`)
- **Global Command Bar (`TopBar`):** Includes **Command Omni-Search** (instant cross-entity search across departments, projects, personnel, and announcements), scoped notification bell with live unread badge, Dark Obsidian / Light theme toggle, Public Overview shortcut, and Profile pill.
- **Admin Executive Command Mode:** Renders animated live headcount KPIs calculated directly from `usersFlow`, an interactive **Department Roster Grid** with employee & portfolio drill-down `ModalBottomSheet`, **Vico M3** multi-series velocity & resource charts, and immutable role-change audit logs.
- **Employee Department-Morphing Mode:** Automatically morphs KPIs and Vico telemetry charts via `AnimatedContent` based on `currentUser.activeDepartment`:
  - `AI_RESEARCH`: Model training accuracy/loss curve & research experiments.
  - `MLOPS_INFRA`: H100 GPU cluster utilization & inference latency.
  - `PRODUCT_ENG`: Sprint burndown & client deliverables.
  - `HUMAN_RESOURCES`: Open role funnel, shortlisted counts & interview queue shortcuts.

### Module D — Multi-Scope Targeted Notification & Broadcast Engine (`NotificationsDialog`)
- **Three Scopes:** `GLOBAL` (All Departments), `DEPARTMENT` (Single Department), and `PROJECT_TEAM` (Project Deadlines, Client Meetings, Milestones with timestamps).
- **Live Audience Reach Preview:** Computes exact recipient personnel count dynamically as the Admin toggles target scopes before clicking **Dispatch Scoped Broadcast**.
- **Per-User Visibility & Read Receipts:** Employees only see notifications matching `GLOBAL`, their `activeDepartment`, or projects they belong to.

### Module E — HR-Filtered Hiring Pipeline, Native PDF Viewer & WebRTC Dispatch (`HiringScreen`)
- **Role-Gated Access:** Strictly hidden and blocked for non-HR employees (`AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `UNASSIGNED`).
- **Applicant Counters & HR Shortlist Filter:** Shows per-role applied/shortlisted counts and an **"HR Shortlisted for Review"** filter chip for Admin executive review.
- **Native In-App `PdfRenderer` Viewer:** Renders uploaded candidate PDF resumes directly inside the inspection sheet without external apps or WebViews.
- **Automated Tokenized WebRTC Invite Dispatch:** Generates a single-use, 2-hour TTL, 256-bit CSPRNG deep link (`nexaops://interview/room/{roomId}?token={hex64}`), dispatches transactional email/calendar invite (with offline `mailto:` handoff), and queues the candidate.

### Module F — Picture-in-Picture WebRTC Interview Room & Fail-Closed Guest Mode (`WebRtcScreen`)
- **Live Hardware Media Stage:** CameraX `1.4.0` preview bound cleanly to `LifecycleOwner`, with mic mute, camera toggle, front/rear lens switch, screen-share toggle, live elapsed timer, and in-call chat drawer.
- **Draggable Floating PiP Overlay:** Interviewers tap **PiP** to collapse video into a draggable floating card while reviewing the candidate's native PDF resume underneath.
- **Live Rubric Scorecard & Auto Offer-Code Minting:** Structured 1–5 sliders (`Technical Depth`, `AI Fundamentals`, `Communication`); submitting `Hire` / `Strong Hire` automatically mints an 8-character single-use onboarding offer code.
- **Fail-Closed Guest Deep-Link Mode:** Launching `nexaops://interview/room/{roomId}?token={token}` opens `GUEST INTERVIEW ROOM` directly without employee login while completely hiding the internal Scorecard and Candidate Packet. Forged, expired, or replayed tokens fail closed with a dedicated error screen.

### Module G — Exclusive Single-Role Profile, Offer-Code Gate & Company Portfolio (`ProfileScreen`)
- **Onboarding Offer-Code Gate:** Newly selected candidates (`UNASSIGNED`) verify their single-use offer code (e.g. `NEXA2026` in debug seed) to unlock department access. Replay attempts are atomically rejected.
- **1-Active-Role-at-a-Time Invariant:** Single-choice radio cards ensure an employee belongs to at most one department at any instant. Saving records an immutable `RoleAuditLog` entry and immediately morphs bottom/drawer navigation tabs and `DashboardScreen`.
- **Internal Company Portfolio:** Employees add shipped AI models, papers, and projects with strict URL validation (`https://` allowed; `javascript:`/`file:` rejected).

### Module H — Projects Tracker & Direct Messaging (`ProjectsView` & `MessagesView`)
- **Projects Board:** Department-scoped project cards with stage filter chips (`Backlog -> In Progress -> Review -> Completed`), one-tap stage advancement with haptic feedback, and RBAC-checked project creation/deletion.
- **Direct Messaging & Channels:** Department-scoped channels (`#ai-research-lab`, `#hr-talent`, `#general-ops`), instant message composer, unread counters, and one-tap **Huddle** CTA into a WebRTC room.

---

## 4. Database Architecture (Dual-Tier: Room v2 + PostgreSQL 16+ RLS)

### 4.1 Android Local Offline-First Database (`NexaOpsDatabase`, Room v2)
File: `app/src/main/java/com/nexaops/saas/MainActivity.kt` (Section 6, lines 876–1119)
Database file: `nexaops_platform_v2.db`

| Room Entity Table | Primary Key | Key Columns | Reactive DAO |
| :--- | :--- | :--- | :--- |
| `users` | `id` | `fullName`, `email`, `passwordHash`, `systemRole`, `activeDepartment`, `authorizedDepartmentsCsv`, `positionTitle`, `onboardingVerified`, `portfolioJson` | `UserDao.observeAll(): Flow<List<UserEntity>>` |
| `projects` | `id` | `code`, `title`, `description`, `department`, `status`, `priority`, `progress`, `dueDate`, `ownerId`, `memberIdsCsv`, `isPublic` | `ProjectDao.observeAll(): Flow<List<ProjectEntity>>` |
| `candidates` | `id` | `positionId`, `name`, `email`, `role`, `department`, `stage`, `hrShortlisted`, `hrReviewNotes`, `resumeFileName`, `resumeLocalPath`, `interviewRoomId`, `interviewMagicLink`, `offerCodeHash` | `CandidateDao.observeAll(): Flow<List<CandidateEntity>>` |
| `notifications` | `id` | `title`, `message`, `scope`, `targetDept`, `targetProjectId`, `category`, `eventLabel`, `readByCsv`, `createdAtOrder` | `NotificationDao.observeAll(): Flow<List<NotificationEntity>>` |
| `conversations` | `id` | `name`, `type`, `department`, `unreadCount`, `messagesJson` | `ConversationDao.observeAll(): Flow<List<ConversationEntity>>` |
| `role_audit_logs` | `id` | `userId`, `userName`, `previousDepartment`, `newDepartment`, `reason`, `changedAt`, `createdAtOrder` | `RoleAuditLogDao.observeAll(): Flow<List<RoleAuditLogEntity>>` |

All Room mutations execute on a serialized single-lane dispatcher (`Dispatchers.IO.limitedParallelism(1)`) to eliminate out-of-order write-back races. Sensitive access tokens and remembered emails are NEVER stored in Room or plaintext preferences; they live exclusively in `SecureTokenStore` (`nexaops_keystore_vault`, AES-256-GCM with Android Keystore + AAD key binding).

### 4.2 Authoritative Backend Database (`backend/migrations/001_init.sql`, PostgreSQL 16+)
- **Core Tables (15 tables):** `admin_allowlist`, `departments`, `users` (with `CHECK (system_role IN ('ADMIN','EMPLOYEE'))` and single `active_department_id` FK), `otp_challenges`, `role_audit_logs`, `projects`, `project_members`, `job_positions`, `job_applications`, `interviews`, `announcements`, `announcement_reads`, `conversations`, `messages`, `subscription_orders` (with `CHECK (seat_quantity > 0)`), and `idempotency_keys`.
- **PostgreSQL Row-Level Security (RLS):** Enabled and `FORCE ROW LEVEL SECURITY` on `job_applications`, `interviews`, `announcements`, and `users`. Policies enforce `app.current_role = 'ADMIN' OR app.current_department = 'HUMAN_RESOURCES'` directly inside the database engine.
- **Security-Invoker Views:** `v_department_headcount`, `v_hr_shortlisted_applications`, and `v_public_project_showcase` are all declared `WITH (security_invoker = true)` (preventing Vector #12 RLS bypass via view owner privileges).
- **Unicode / ASCII Integrity:** Strict `CHECK (email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')` prevents Unicode case-folding spoofing and 52-char truncation collisions.

---

## 5. Security Architecture Summary
Full audit & remediation evidence is recorded in [`docs/SECURITY_AUDIT_REPORT.md`](SECURITY_AUDIT_REPORT.md). Every single one of the **14 mandatory security controls** and **20 advanced attack vectors** (HTTP/2 Rapid Reset, ReDoS, HTTP Request Smuggling, Cache Poisoning, `X-Forwarded-For` spoofing, Argon2id/truncation, OTP replay, JWT `alg: none` & RS256->HS256 confusion, CSPRNG tokens, constant-time comparisons, AES-256-GCM AEAD, Unicode NFKC+ASCII normalization, RLS `security_invoker` views, Prototype Pollution, SSTI, XXE, and CSWSH) is implemented and covered by automated tests.

---

## 6. Build & Deployment Quick Reference
1. **Configure API Endpoint (`local.properties`, gitignored):**
   ```properties
   sdk.dir=C\:\\Users\\user\\AppData\\Local\\Android\\Sdk
   API_BASE_URL=http://10.0.2.2:8080
   ```
   *(For a physical phone over USB, run `adb reverse tcp:8080 tcp:8080` and set `API_BASE_URL=http://127.0.0.1:8080`, or use your PC's LAN IP.)*
2. **Start Authoritative Backend:**
   ```powershell
   cd backend; npm.cmd ci; npm.cmd run build; node dist/server.js
   ```
   *(Or via Docker with PostgreSQL 16 + Redis 7: `docker compose up --build` inside `backend/`.)*
3. **Build, Test & Install Android APK:**
   ```powershell
   .\gradlew.bat clean assembleDebug testDebugUnitTest installDebug
   ```
4. **Verify Secret Hygiene:**
   ```powershell
   node scripts\secret-scan.mjs
   ```
