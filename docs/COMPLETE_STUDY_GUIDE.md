# NexaOps AI — Complete Codebase & Architecture Study Guide

> **Author:** Sayed Kafi (Student ID: `23101135`)  
> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Goal:** A crystal-clear, line-by-line walkthrough of the entire **NexaOps AI** full-stack platform so you can explain **what** every feature does, **how** it works under the hood, **where** it lives down to the exact line numbers, and **how to answer** technical presentation/viva questions.

---

## 1. Big-Picture System Architecture (30-Second Explanation)

```
┌──────────────────────────────────────────────────────────────────────┐
│            ANDROID CLIENT — Single-File MainActivity.kt              │
│  (Kotlin 2.2.10 + Jetpack Compose + Material 3 Adaptive + Vico M3)   │
│                                                                      │
│  UI Screens (Sections 12-22):                                        │
│   CompanyOverview -> AuthScreen -> Dashboard / Projects / Calendar / │
│   Hiring (Auto-Screen) / WebRtcScreen (PiP) / Messages / Profile     │
│                                                                      │
│  Data, Screening, Reminders & Security Layer (Sections 4-8):         │
│   • NexaOpsRepository (Single source of truth, 7 StateFlows)         │
│   • ResumeParserEngine (PDFBox + ML Kit OCR + 45/25/15/15 rubric)    │
│   • CalendarReminderWorker & ReminderScheduler (WorkManager OS)      │
│   • NexaOpsDatabase (Room v3 SQLite, 7 reactive Flow DAOs)           │
│   • SecureTokenStore (Android Keystore AES-256-GCM + AAD binding)    │
│   • NexaOpsApiClient (OkHttp client -> BuildConfig.API_BASE_URL)     │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │ HTTPS/REST + WSS (Origin + Room Token)
                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│           EDGE PROXY — NGINX (backend/edge/nginx.conf)               │
│  HTTP/2 Rapid Reset protection (CVE-2023-44487) + header stripping   │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │
                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│         AUTHORITATIVE BACKEND — TypeScript/Express (backend/)        │
│  • Auth: RS256 Asymmetric JWT + Argon2id + Admin Allowlist + OTP     │
│  • Resume Screener: pdf-parse (max 15p) + deterministic rubric       │
│  • Central Calendar: RBAC events, 409 conflicts, 30s reminder worker │
│  • Realtime: WebSocket Signaling (/ws/signaling/:roomId)             │
│  • Primary DB: PostgreSQL 16+ (Migrations 001–003, RLS & Views)      │
└──────────────────────────────────────────────────────────────────────┘
```

### Why is the Android app in ONE file (`MainActivity.kt`)?
All 24 Kotlin sections live cleanly in [`app/src/main/java/com/nexaops/saas/MainActivity.kt`](../app/src/main/java/com/nexaops/saas/MainActivity.kt) (**10,585 lines**), separated by numbered `// SECTION N:` headers. This keeps the entire Android client trivial to read top-to-bottom, audit, explain during a viva, and compile with zero cross-package boilerplate while preserving strict Repository/DAO/UI layering.

---

## 2. Line-by-Line Map of `MainActivity.kt` (All Sections `L1–L10585`)

| Section | Line Range | Core Responsibility | Key Symbols & Entry Points |
| :--- | :--- | :--- | :--- |
| **Imports & Package** | `L1–L298` | Package `com.nexaops.saas`, Compose, Room, CameraX (`Preview as CameraXPreviewUseCase`), PDFBox, ML Kit OCR, Kizitonwose Calendar (`TextStyle as JavaTextStyle`), WorkManager, Vico, OkHttp, Keystore | Prevents `Preview` and `TextStyle` import collisions |
| **Section 1: Colors** | `L299–L335` | Obsidian dark (`#0B0F19`, `#131A2B`, `#1E293B`) + Light palette + Semantic accents (`ElectricCyan`, `NeuralIndigo`, `NexaEmerald`, `NexaAmber`, `NexaRose`) | `ObsidianBg`, `ElectricCyan`, `NeuralIndigo` |
| **Section 2: Typography** | `L336–L380` | Material 3 `NexaOpsTypography` + `TabularNumberStyle` (`fontFeatureSettings = "tnum"`) so KPI counters, countdowns, and timers never jitter | `TabularNumberStyle` |
| **Section 3: Theme & Palette** | `L381–L474` | `NexaPalette`, `LocalNexaPalette` `CompositionLocal`, `NexaOpsTheme(darkTheme)` dynamic switching | `NexaOpsTheme` |
| **Section 4: Domain Models & Validators** | `L475–L891` | `SystemRole`, `StartupDepartment`, `ScreeningTier`, `CalendarEventType`, `CalendarScope`, `CalendarEventStatus`, `ReminderOffset`, `CalendarEvent`, `JobPosition` (requirements), `Candidate` (parsed intelligence), `UserAccount`, `Project`, `NotificationItem`, `Conversation`, `RoleAuditLog`, URL & email validators | `UserAccount.canViewHiring`, `CalendarEvent.effectiveStatus()`, `isSafeUrl()`, `normalizeStrictAsciiEmail()` |
| **Section 5: Keystore AES-256-GCM** | `L892–L1004` | `SecureTokenStore` using Android Keystore (`AES/GCM/NoPadding`, 12-byte IV, 128-bit tag, `updateAAD(key)`, automatic alias recovery) | `putEncrypted()`, `getDecrypted()`, `clearAll()` |
| **Section 6: Room v3 Database & DAOs** | `L1005–L1295` | 7 `@Entity` tables (`users`, `projects`, `candidates`, `notifications`, `conversations`, `role_audit_logs`, `calendar_events`), 7 reactive `Flow` DAOs, `NexaOpsDatabase` v3 (`nexaops_platform_v2.db`) | `CandidateDao`, `CalendarDao`, `ConversationDao` (`ORDER BY id ASC`), `NexaOpsDatabase.getInstance()` |
| **Section 7: OkHttp Backend Client** | `L1296–L1389` | `NexaOpsApiClient` talking to `BuildConfig.API_BASE_URL` (from gitignored `local.properties`), `/api/public/ai-sandbox`, `/api/auth/admin/otp/request` | `queryAiSandbox()`, `requestAdminOtpRemote()` |
| **Section 8: Repository, Crypto, Resume Parser & Reminders** | `L1390–L3729` | `PasswordHasher` (PBKDF2 31k, CSPRNG), **`ResumeParserEngine`** (`L1482`, PDFBox + ML Kit OCR + 45/25/15/15 scoring), **`CalendarReminderWorker`** (`L1784`) & **`ReminderScheduler`** (`L1842`, WorkManager + `NotificationChannel`), and `NexaOpsRepository` managing 7 `StateFlow`s, OTP, offer codes, Room sync, resume screening, and Calendar conflict/auto-sync | `ResumeParserEngine.evaluateTextAgainstPosition()`, `ReminderScheduler.scheduleEventReminders()`, `submitPublicApplication()`, `reparseCandidateResume()`, `createCalendarEvent()`, `syncProjectDeadlineToCalendar()` |
| **Section 9: Vico M3 Telemetry Charts** | `L3730–L3922` | `VicoMultiSeriesLineCard` & `VicoColumnTelemetryCard` built with Vico `2.1.3` | `VicoMultiSeriesLineCard`, `VicoColumnTelemetryCard` |
| **Section 10: CameraX Preview** | `L3923–L4069` | `CameraXPreview(lensFacing)` lifecycle-bound `ProcessCameraProvider` | `CameraXPreview` |
| **Section 11: Native PdfRenderer Viewer** | `L4070–L4346` | `copyAndValidatePdfResume()` (10 MB max, `%PDF-` magic bytes, UUID filename), `deletePrivateResumeIfContained()`, `NativePdfResumePreview` | `copyAndValidatePdfResume()`, `NativePdfResumePreview` |
| **Section 12: Global TopBar & Omni-Search** | `L4347–L4677` | `NexaOpsTopBar` + `CommandOmniSearchDialog` searching departments, projects, personnel & announcements | `NexaOpsTopBar`, `CommandOmniSearchDialog` |
| **Section 13: Notifications & Project Dialogs** | `L4678–L5119` | `NotificationsDialog` (3-scope Admin Broadcast Composer + Live Audience Reach preview) + `CreateProjectDialog` | `NotificationsDialog`, `CreateProjectDialog` |
| **Section 14: Public Company Overview** | `L5120–L5972` | `CompanyOverviewScreen` (`L5129`), Hero metrics, R&D Pillars, Public Project Showcase sheets, AI Capability Sandbox, Open Positions with Basic Requirements chips + `PublicPositionApplicationSheet` | `CompanyOverviewScreen`, `PublicPositionApplicationSheet` |
| **Section 15: Zero-Trust Auth Screen** | `L5973–L6405` | `AuthScreen` (`L5981`): Dual-tier switcher (`Employee Portal` vs `Admin Console`), `@admin.nexaops.ai` gate, 6-digit OTP, `BuildConfig.DEBUG`-gated Quick Demo Personas | `AuthScreen` |
| **Section 16: Department-Morphing Dashboard** | `L6406–L7009` | `DashboardView` (`L6416`): `AdminExecutiveDashboard` + `EmployeeDepartmentDashboard`, live headcounts, Roster drill-down, Vico charts, and **`UpcomingScheduleGlanceCard`** | `DashboardView`, `AdminExecutiveDashboard`, `EmployeeDepartmentDashboard` |
| **Section 17: HR Auto-Screening Pipeline** | `L7010–L7602` | `HiringView` (`L7020`): strictly gated to `ADMIN` / `HUMAN_RESOURCES`; Smart Filter Tabs (`Auto-Shortlisted`, `Needs HR Review`, `Below Threshold`, `HR Shortlisted`, `All`), color-coded Match Score badges, Matched vs. Missing skill chips, native `PdfRenderer`, **Re-Scan Resume**, and WebRTC invite dispatch | `HiringView` |
| **Section 18: PiP WebRTC Interview Room** | `L7603–L8211` | `WebRtcMeetingView` (`L7613`): CameraX local tile, mic/cam/flip/screen-share controls, elapsed timer, draggable floating PiP over candidate PDF, `Live Scorecard`, `In-Call Chat`, fail-closed `isGuestMode` | `WebRtcMeetingView`, `VideoStageSurface` |
| **Section 19: Project Tracker** | `L8212–L8423` | `ProjectsView` (`L8220`): department-scoped delivery board, stage filters, haptic `"Advance"` (auto-syncs Calendar deadlines), RBAC delete | `ProjectsView` |
| **Section 20: Direct Messaging** | `L8424–L8601` | `MessagesView` (`L8428`): department-scoped channels, unread clearing, instant composer, `"Huddle"` WebRTC launch | `MessagesView` |
| **Section 21: Single-Role Profile & Portfolio** | `L8602–L9104` | `ProfileScreen` (`L8611`): single-use offer-code gate, 1-at-a-time department radio switcher (`Locked` badges), `https://`-validated Company Portfolio, role audit logs, Sign Out | `ProfileScreen`, `AddPortfolioArtifactDialog` |
| **Section 21B: Central Calendar & Deadlines** | `L9105–L9807` | `UpcomingScheduleGlanceCard` (`L9132`), `CalendarScreen` (`L9215`, Kizitonwose `HorizontalCalendar` Month Grid + `WeekCalendar` Agenda, color-coded dots, live countdowns, WebRTC join), `ScheduleCalendarEventSheet` (conflict override & `15m`/`1h`/`24h` reminders) | `CalendarScreen`, `UpcomingScheduleGlanceCard`, `formatEventCountdown()` |
| **Section 22: MainActivity & Adaptive Host** | `L9808–L10467` | `MainActivity` (`L9824`, `enableEdgeToEdge`, `ReminderScheduler.ensureNotificationChannel`, `onNewIntent` deep links) + `NexaOpsAppRoot` (`L9892`, `NavigationSuiteScaffold` with Calendar tab, `POST_NOTIFICATIONS` request, fail-closed Guest Mode) | `MainActivity`, `NexaOpsAppRoot`, `parseWebRtcDeepLink()` |
| **Section 23: Multi-Device Previews** | `L10468–L10585` | Portrait (`360×800dp`) and Tablet (`1280×800dp`) `@Preview` annotations including `PreviewCalendarScreen` (`L10571`) | `PreviewCompanyOverview` .. `PreviewCalendarScreen` |

---

## 3. How Every New Feature Works Step-by-Step (Code Trace)

### 3.1 Automated PDF Resume Parsing & HR Auto-Shortlisting
1. **Requirements Display (`L5650+`):** Each `JobPosition` carries `minYearsExperience`, `requiredDegree`, `mustHaveSkills`, `preferredSkills`, and `autoShortlistThreshold` (default `75`), rendered as chips on `CompanyOverviewScreen`.
2. **Text Extraction (`L1482+` / `backend/src/services/resumeScreening.ts`):**
   - **Backend:** Validates `%PDF-` magic bytes, 10 MB cap, runs `pdf-parse` (`max: 15` pages), normalizes NFKC, and strips control characters.
   - **Android Offline:** Runs `PDDocument.load(file)` + `PDFTextStripper` (max 15 pages); if extracted text `< 100` chars (scanned image PDF), automatically renders pages via `PdfRenderer` into **Google ML Kit Text Recognition**.
3. **Deterministic Weighted Scoring (`45% + 25% + 15% + 15%`):**
   - Wraps text inside `<untrusted_resume_data>` with zero tool privileges; flags prompt-injection phrases (`promptInjectionFlagged = true`) without letting hostile text alter scores.
   - Normalizes skill aliases (`k8s -> Kubernetes`, `tf -> TensorFlow`, `postgres -> PostgreSQL`), extracts highest degree (`Ph.D.` > `M.Sc.` > `B.Sc.`), and extracts experience years (`"8+ years"` or `"2019 - Present"`).
   - Routes `>= 75%` with zero missing must-haves to `AUTO_SHORTLISTED` (`hrShortlisted = true`), `50–74%` to `HR_REVIEW`, and `< 50%` to `BELOW_THRESHOLD` (never auto-rejecting permanently).
4. **HR Controls (`L7020+`):** `HiringView` sorts by `matchScore DESC`, surfaces Smart Filter Tabs, displays green matched vs. red missing chips, and lets HR click **Re-Scan Resume** (`POST /api/hr/applications/:id/reparse`) or manually promote any candidate.

### 3.2 Central Calendar, Cross-Module Auto-Sync & Advance Reminders
1. **Unified Event Model (`CalendarEvent` & `003_central_calendar.sql`):** Stores `PROJECT_DEADLINE`, `INTERVIEW`, and `MEETING` with RBAC `scope` (`GLOBAL`, `DEPARTMENT`, `PROJECT_TEAM`, `DIRECT`) and `FORCE ROW LEVEL SECURITY` on PostgreSQL + `CalendarDao` on Room v3.
2. **Cross-Module Automatic Sync:**
   - Creating or advancing a project calls `syncProjectDeadlineToCalendar()` (Android) / `syncProjectDeadlineEvent()` (backend) to upsert its linked `PROJECT_DEADLINE` event automatically.
   - Scheduling an HR interview calls `syncInterviewCalendarEvent()` to create a linked `INTERVIEW` event embedding the tokenized WebRTC deep link (`nexaops://interview/room/{roomId}?token=...`).
3. **Conflict Detection & Overdue Computation:** Overlapping non-deadline meetings for any shared attendee return `409 SCHEDULE_CONFLICT` unless `force = true`. Any `SCHEDULED` event with `endAt < now` dynamically computes `OVERDUE`.
4. **Dual Automated Reminder Pipeline:**
   - **Backend (`backend/src/workers/reminderWorker.ts`):** Runs every 30s, atomically locks & marks `sentAt` for due reminders (`triggerAt <= now`), creates scoped in-app announcements, and dispatches advance reminder emails to external interview candidates.
   - **Android (`CalendarReminderWorker` & `ReminderScheduler`, `L1784–L1920`):** Enqueues unique `WorkManager` requests (`cal_{eventId}_{offsetMin}`, `ExistingWorkPolicy.REPLACE`) delivering high-importance notifications on `nexaops_calendar_reminders` that deep-link straight into the app or WebRTC room.

---

## 4. Backend File-by-File Quick Reference (`backend/`)

| File | Lines | What It Does |
| :--- | :---: | :--- |
| [`backend/src/app.ts`](../backend/src/app.ts) | 1,983 | All REST endpoints (`/api/public/*`, `/api/auth/*`, `/api/employee/*`, `/api/hr/*`, `/api/admin/*`, `/api/projects/*`, `/api/billing/*`, `/api/webhooks/*`), auto-screening hooks, security headers, CSP |
| [`backend/src/routes/calendar.ts`](../backend/src/routes/calendar.ts) | 438 | RBAC-scoped `GET/POST/PATCH/DELETE /api/calendar/events`, `409` conflict checks, live overdue status, `syncProjectDeadlineEvent()`, `syncInterviewCalendarEvent()` |
| [`backend/src/services/resumeScreening.ts`](../backend/src/services/resumeScreening.ts) | 389 | `pdf-parse` 15-page extractor, skill alias dictionary, degree/years extractors, prompt-injection isolator, 45/25/15/15 weighted rubric & tier router |
| [`backend/src/workers/reminderWorker.ts`](../backend/src/workers/reminderWorker.ts) | 115 | 30-second interval worker atomically dispatching due advance reminders to in-app announcements & guest emails |
| [`backend/src/security/crypto.ts`](../backend/src/security/crypto.ts) | 284 | Argon2id password hashing, RS256 keypair & JWT sign/verify, AES-256-GCM AEAD, HMAC-SHA256 webhook verification with `timingSafeEqual` |
| [`backend/src/security/validators.ts`](../backend/src/security/validators.ts) | 492 | Strict Zod schemas, NFKC + ASCII email validator, ReDoS bounds, SSTI sanitizer, `%PDF-`/DOCX magic-byte & XXE inspector |
| [`backend/src/security/rateLimiter.ts`](../backend/src/security/rateLimiter.ts) | 128 | Sliding-window rate limiter keyed by `(socket IP, identity)` returning `429` |
| [`backend/src/middleware/auth.ts`](../backend/src/middleware/auth.ts) | 95 | `requireAuth`, `requireAdmin`, `requireHrOrAdmin`, `requireOnboarded` middleware |
| [`backend/src/realtime/signalingServer.ts`](../backend/src/realtime/signalingServer.ts) | 215 | WebSocket server at `/ws/signaling/:roomId` enforcing CSWSH `Origin` allowlist + per-room token validation |
| [`backend/src/store/dataStore.ts`](../backend/src/store/dataStore.ts) | 566 | Transactional store with per-key async locks, idempotency keys, server-side billing, seed positions/apps/calendar |
| [`backend/migrations/001–003.sql`](../backend/migrations/001_init.sql) | 563 | PostgreSQL 16+ core schema (`001`), resume screening (`002`), central calendar & reminders (`003`), `FORCE RLS`, `security_invoker` views |
| [`backend/edge/nginx.conf`](../backend/edge/nginx.conf) | 113 | NGINX edge config mitigating HTTP/2 Rapid Reset (`CVE-2023-44487`), Request Smuggling & Cache Poisoning |

---

## 5. Presentation & Viva Q&A Prep

1. **Q: How do you prevent a malicious PDF resume from tricking the auto-shortlister with prompt injection?**
   - **A:** We never execute LLM tool calls on resume text and never let raw text override scores. Both `resumeScreening.ts` and `ResumeParserEngine` cap file size (10 MB) and pages (15), isolate extracted text inside `<untrusted_resume_data>`, run deterministic weighted math (`45%` must-have skills + `25%` experience + `15%` preferred + `15%` degree), and explicitly flag `promptInjectionFlagged = true` for HR visibility.
2. **Q: What happens if a candidate uploads a scanned image-only PDF resume on Android?**
   - **A:** `ResumeParserEngine` first extracts digital text with `PDFBox-Android`. If extracted text is `< 100` characters, it automatically falls back to rendering pages via native `PdfRenderer` into **Google ML Kit Text Recognition** (OCR) so scanned resumes are still parsed and scored offline.
3. **Q: How does the Central Calendar stay in sync with Projects and HR Interviews without duplicate data entry?**
   - **A:** Creating/updating a project automatically triggers `syncProjectDeadlineToCalendar()` / `syncProjectDeadlineEvent()`, and scheduling an HR interview automatically triggers `syncInterviewCalendarEvent()` embedding the WebRTC room deep link. Every event schedules unique WorkManager OS alerts (`15m`, `1h`, `24h` before) plus backend 30-second reminders with atomic locks so notifications never double-fire.
4. **Q: How do you enforce RBAC across both Hiring and Calendar?**
   - **A:** Four layers of defense: (1) Compose `NavigationSuiteScaffold` hides unauthorized tabs (`Hiring` for non-HR, `Calendar`/`Projects` for unverified `UNASSIGNED` users); (2) Repository guards throw `SecurityException`; (3) Express middleware returns `403`; and (4) PostgreSQL `FORCE ROW LEVEL SECURITY` restricts rows inside the database engine itself.
