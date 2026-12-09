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
│   CompanyOverview -> AuthScreen -> Dashboard / Projects / Hiring /   │
│   WebRtcScreen (CameraX + PiP) / Messages / ProfileScreen (1-Role)   │
│                                                                      │
│  Data & Security Layer (Sections 4-8):                               │
│   • NexaOpsRepository (Single source of truth, StateFlow<List<T>>)   │
│   • NexaOpsDatabase (Room v2 SQLite, 6 reactive Flow DAOs)           │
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
│  • Security: Zod Strict DTOs, Sliding-Window 429, HMAC Webhooks,     │
│              CSPRNG Tokens, XXE-proof Uploads, SSTI Escaping         │
│  • Realtime: WebSocket Signaling (/ws/signaling/:roomId)             │
│  • Primary DB: PostgreSQL 16+ with RLS & security_invoker Views      │
└──────────────────────────────────────────────────────────────────────┘
```

### Why is the Android app in ONE file (`MainActivity.kt`)?
All 23 Kotlin modules live cleanly in [`app/src/main/java/com/nexaops/saas/MainActivity.kt`](../app/src/main/java/com/nexaops/saas/MainActivity.kt) (**8,561 lines**), separated by numbered `// SECTION N:` headers. This makes the entire Android client trivial to read top-to-bottom, audit, explain during a viva, and compile with zero cross-package boilerplate while still preserving strict MVVM/Repository architectural separation.

---

## 2. Line-by-Line Map of `MainActivity.kt` (All 23 Sections)

| Section | Line Range | Core Responsibility | Key Symbols & Entry Points |
| :--- | :--- | :--- | :--- |
| **Imports & Package** | `L1–L263` | Package `com.nexaops.saas`, Compose, Room, CameraX (`Preview as CameraXPreviewUseCase`), Vico, OkHttp, Keystore imports | Prevents `Preview` collision between CameraX & Compose Tooling |
| **Section 1: Colors** | `L264–L300` | Obsidian dark (`#0B0F19`, `#131A2B`, `#1E293B`) + Light palette + Semantic accents (`ElectricCyan`, `NeuralIndigo`, `NexaEmerald`, `NexaAmber`, `NexaRose`) | `ObsidianBg`, `ElectricCyan`, `NeuralIndigo` |
| **Section 2: Typography** | `L301–L345` | Material 3 `NexaOpsTypography` + `TabularNumberStyle` (`fontFeatureSettings = "tnum"`) so KPI counters and WebRTC timers never jitter horizontally | `TabularNumberStyle` |
| **Section 3: Theme & Palette** | `L346–L439` | `NexaPalette`, `LocalNexaPalette` `CompositionLocal`, `NexaOpsTheme(darkTheme)` dynamic switching | `NexaOpsTheme` |
| **Section 4: Domain Models & Validators** | `L440–L762` | `SystemRole` (`ADMIN`/`EMPLOYEE`), `StartupDepartment` (5 values), `AnnouncementScope`, `AnnouncementCategory`, `ApplicationStatus`, `UserAccount`, `Project`, `Candidate`, `NotificationItem`, `Conversation`, `RoleAuditLog`, URL & email validators | `UserAccount.canViewHiring`, `isSafeHttpsUrl()`, `isAllowedAdminEmail()` |
| **Section 5: Keystore AES-256-GCM** | `L763–L875` | `SecureTokenStore` using Android Keystore (`AES/GCM/NoPadding`, 12-byte IV, 128-bit tag, `updateAAD(key)` to stop cross-key swaps, automatic alias recovery) | `putEncrypted()`, `getDecrypted()`, `clearAll()` |
| **Section 6: Room v2 Database & DAOs** | `L876–L1119` | 6 `@Entity` classes (`users`, `projects`, `candidates`, `notifications`, `conversations`, `role_audit_logs`), 6 reactive `Flow` DAOs, `NexaOpsDatabase` singleton (`nexaops_platform_v2.db`) | `UserDao`, `ProjectDao`, `CandidateDao`, `NexaOpsDatabase.getInstance()` |
| **Section 7: OkHttp Backend Client** | `L1120–L1213` | `NexaOpsApiClient` talking to `BuildConfig.API_BASE_URL` (read from gitignored `local.properties`), `/api/health`, `/api/public/ai-sandbox` | `queryAiSandbox()`, `pingHealth()` |
| **Section 8: Repository & Crypto Engine** | `L1214–L2737` | `PasswordHasher` (PBKDF2-HMAC-SHA256 31k iterations, 256-bit `SecureRandom` tokens, constant-time `MessageDigest.isEqual`) + `NexaOpsRepository` managing `StateFlow`s, OTP lockouts, single-use offer codes, Room single-lane IO sync, telemetry, and RBAC checks | `requestAdminOtp()`, `loginUser()`, `redeemOnboardingOfferCode()`, `switchActiveDepartment()`, `submitPublicApplication()`, `scheduleWebRtcInterview()`, `resolveGuestDeepLink()`, `submitInterviewScorecard()`, `evaluateAiSandbox()` |
| **Section 9: Vico M3 Telemetry Charts** | `L2738–L2930` | `VicoMultiSeriesLineCard` & `VicoColumnBarCard` built with Vico `2.1.3` Material 3 Cartesian charts | `VicoMultiSeriesLineCard`, `VicoColumnBarCard` |
| **Section 10: CameraX Preview** | `L2931–L3077` | `CameraXPreview(lensFacing)` lifecycle-bound `ProcessCameraProvider`, graceful fallback if emulator has no lens | `CameraXPreview` |
| **Section 11: Native PdfRenderer Viewer** | `L3078–L3354` | `copyAndValidatePdfResume()` (10 MB max, `%PDF-` magic-byte check, UUID filename inside `filesDir/resumes/`), `deletePrivateResumeIfContained()` (path traversal guard), `NativePdfResumePreview` rendering pages to `ImageBitmap` | `copyAndValidatePdfResume()`, `NativePdfResumePreview` |
| **Section 12: Global TopBar & Omni-Search** | `L3355–L3685` | `NexaOpsTopBar` (search trigger, overview icon, theme switch, badged notification bell, role pill) + `CommandOmniSearchDialog` searching departments, projects, personnel & announcements | `NexaOpsTopBar`, `CommandOmniSearchDialog` |
| **Section 13: Notifications & Project Dialogs** | `L3686–L4127` | `NotificationsDialog` (filterable feed + Admin-only 3-scope Broadcast Composer with Live Audience Reach preview) + `CreateProjectDialog` | `NotificationsDialog`, `CreateProjectDialog` |
| **Section 14: Public Company Overview** | `L4128–L4939` | `CompanyOverviewScreen` (unauthenticated root), animated Hero metrics, R&D Pillars, Public Project Showcase sheets, Interactive AI Capability Sandbox, Open Positions + `PublicPositionApplicationSheet` with `OpenDocument` PDF picker | `CompanyOverviewScreen`, `PublicPositionApplicationSheet` |
| **Section 15: Zero-Trust Auth Screen** | `L4940–L5372` | `AuthScreen`: Dual-tier switcher (`Employee Portal` vs `Admin Console`), `@admin.nexaops.ai` gate, 6-digit OTP request & verification, `BuildConfig.DEBUG`-gated Quick Demo Personas | `AuthScreen` |
| **Section 16: Department-Morphing Dashboard** | `L5373–L5945` | `DashboardView` using `AnimatedContent`: `AdminExecutiveDashboard` (live headcounts, Roster drill-down sheet, Vico charts, audit logs) vs `EmployeeDepartmentDashboard` (morphs across AI Research, MLOps, Product Eng, HR, Unassigned) | `DashboardView`, `AdminExecutiveDashboard`, `EmployeeDepartmentDashboard` |
| **Section 17: HR Hiring Pipeline** | `L5946–L6349` | `HiringView`: strictly gated to `ADMIN` / `HUMAN_RESOURCES`; per-role applicant counters, `"HR Shortlisted for Review"` chip, candidate inspection sheet with `NativePdfResumePreview`, shortlist toggle, and `"Send Invite"` WebRTC link generator | `HiringView` |
| **Section 18: PiP WebRTC Interview Room** | `L6350–L6958` | `WebRtcMeetingView`: `VideoStageSurface` + CameraX local tile, mic/video/flip/screen-share controls, elapsed timer, draggable floating PiP card over candidate's PDF resume, collapsible `Live Scorecard` & `In-Call Chat`, fail-closed `isGuestMode` | `WebRtcMeetingView`, `VideoStageSurface` |
| **Section 19: Project Tracker** | `L6959–L7170` | `ProjectsView`: department-scoped project cards, status & dept filter chips, linear progress bars, haptic `"Advance"` stage promotion, RBAC delete | `ProjectsView` |
| **Section 20: Direct Messaging** | `L7171–L7348` | `MessagesView`: department-scoped channels (`#ai-research-lab`, `#general-ops`), unread badges, instant composer, `"Huddle"` WebRTC launch | `MessagesView` |
| **Section 21: Single-Role Profile & Portfolio** | `L7349–L7851` | `ProfileScreen`: onboarding offer-code redemption card, exclusive single-active-department radio switcher (`Locked` badge for unauthorized depts), internal Company Portfolio (`https://` validated), role transition history, Sign Out | `ProfileScreen` |
| **Section 22: MainActivity & Adaptive Host** | `L7852–L8473` | `MainActivity` (`enableEdgeToEdge()`, `onNewIntent()` deep link handler) + `NexaOpsApp`: `NavigationSuiteScaffold` switching automatically between `BottomBar` / `NavigationRail` / `PermanentNavigationDrawer`, dynamic RBAC tab filtering, fail-closed Guest Deep-Link route | `MainActivity`, `NexaOpsApp`, `extractInterviewDeepLink()` |
| **Section 23: Multi-Device Compose Previews** | `L8474–L8561` | Portrait phone (`360×800dp`) and Tablet landscape (`1280×800dp`) `@Preview` annotations for Android Studio inspection | `NexaOpsPreviews` |

---

## 3. How Every Major Feature Works Step-by-Step (Code Trace)

### 3.1 Dual-Tier Authentication & Admin OTP Flow
1. **UI Trigger:** User taps **Sign In** on `CompanyOverviewScreen` (`L4235`) -> `MainActivity` sets `showAuthScreen = true` (`L8000`) -> mounts `AuthScreen` (`L4940`).
2. **Admin Gate:** When `Admin Console` is chosen, `AuthScreen` displays the zero-trust domain notice and 6-digit OTP input (`L5148–L5205`).
3. **OTP Generation (`L1424`):** `repo.requestAdminOtp(email, purpose)` normalizes the email via NFKC + lowercase, verifies `isAllowedAdminEmail(email)` (`@admin.nexaops.ai`), generates a 6-digit CSPRNG code via `PasswordHasher.generateSixDigitOtp()`, stores its **SHA-256 hash** (never plaintext!) with a 10-minute expiry and 5-attempt counter in `otpChallenges`.
4. **Verification (`L1543`):** `repo.loginUser()` validates the salted PBKDF2-HMAC-SHA256 password hash using constant-time `MessageDigest.isEqual`, verifies & **atomically deletes** the OTP challenge (preventing replay), persists the remembered email in `SecureTokenStore` (AES-256-GCM), and sets `currentUser`.
5. **Backend Mirror (`backend/src/app.ts` + `backend/src/security/crypto.ts`):** Uses native Node 24 `crypto.argon2` (Argon2id), RS256 asymmetric JWTs (`algorithms: ['RS256']` hardcoded), and sliding-window Redis/in-memory rate limiting (`429 Too Many Requests`).

### 3.2 Public Careers Application & `%PDF-` Magic-Byte Pipeline
1. **Picker Launch (`L4785`):** `PublicPositionApplicationSheet` uses `ActivityResultContracts.OpenDocument()` filtered to `application/pdf`.
2. **Defense-in-Depth Validation (`L3091`):** `copyAndValidatePdfResume(context, uri)` streams the file into `context.filesDir/resumes/<UUID>.pdf` while simultaneously counting bytes (rejects > 10 MB) and checking the exact first 5 bytes (`0x25 0x50 0x44 0x46 0x2D` == `%PDF-`). If an attacker renames an `.exe` or `.sh` to `cv.pdf`, the file is immediately deleted and rejected!
3. **Submission (`L1839`):** `repo.submitPublicApplication()` validates email format, sanitizes portfolio URLs (`https://` only), creates a `Candidate` in `APPLIED` stage, and persists it to Room `candidates` table via `CandidateDao`.

### 3.3 HR Shortlist, Native `PdfRenderer` & Tokenized WebRTC Deep Link
1. **RBAC Enforcement (`L8100`):** `MainActivity` only includes the `"hiring"` navigation tab when `currentUser.canViewHiring` (`isAdmin || activeDepartment == HUMAN_RESOURCES`).
2. **Native PDF Preview (`L3165`):** Opening a candidate calls `NativePdfResumePreview`, which opens a `ParcelFileDescriptor`, constructs Android's `PdfRenderer`, renders Page 1 onto a white `Bitmap`, converts it to Compose `ImageBitmap`, and closes descriptors cleanly inside `DisposableEffect`.
3. **WebRTC Invite Generation (`L1926`):** `repo.scheduleWebRtcInterview()` checks `actor.canViewHiring`, mints a 256-bit CSPRNG token (`PasswordHasher.generateGuestToken()`), stores ONLY its SHA-256 hash in `sharedGuestMagicTokens[roomId]` with a 2-hour expiry, and constructs `nexaops://interview/room/{roomId}?token={rawToken}`.
4. **Fail-Closed Guest Mode (`L1971`, `L7875`):** When `MainActivity` receives an `ACTION_VIEW` intent (`nexaops://interview/room/...`), `extractInterviewDeepLink()` parses `roomId` and `token`, calls `repo.resolveGuestDeepLink()`, verifies hash match via `constantTimeEquals` + TTL + single-use `consumed = true`.
   - **Valid token:** Mounts `WebRtcMeetingView(isGuestMode = true, allowCandidateReview = false)` — Candidate joins the call directly, while **Live Scorecard** and **PiP Candidate Packet** are completely absent from the composition tree!
   - **Invalid/expired/replayed token:** Renders `"Invalid or Expired Interview Link"` lock screen (never falls back to internal candidate records).

### 3.4 Exclusive Single-Role Profile & Dynamic Dashboard Morphing
1. **Offer Code Redemption (`L1602`):** Newly selected candidate (`priya.nair@example.dev`) enters `NEXA2026`. `repo.redeemOnboardingOfferCode()` verifies the hash against the candidate's `offerCodeHash`, marks `offerCodeRedeemed = true` (atomic single-use — second attempt fails!), sets `onboardingVerified = true`, authorizes the offered department, and switches `activeDepartment` to `AI_RESEARCH`.
2. **Atomic Single-Role Switch (`L1684`):** `repo.switchActiveDepartment()` verifies authorization, updates the single `activeDepartment` field on `UserAccount` (database schema enforces 1 active department column — impossible to hold 2 active roles simultaneously), appends an immutable `RoleAuditLog`, and updates `_users` `StateFlow`.
3. **Live UI Morphing (`L5380`, `L8100`):** Because `MainActivity` observes `usersFlow` via `collectAsStateWithLifecycle()`, the bottom navigation tabs AND `DashboardView`'s `AnimatedContent` immediately morph to the newly active department with zero restart required!

---

## 4. Backend File-by-File Quick Reference (`backend/`)

| File | Lines | What It Does |
| :--- | :---: | :--- |
| [`backend/src/app.ts`](../backend/src/app.ts) | 1,851 | All REST endpoints (`/api/public/*`, `/api/auth/*`, `/api/employee/*`, `/api/hr/*`, `/api/admin/*`, `/api/billing/*`, `/api/webhooks/*`), security headers, CSP, cache control, prototype-pollution guard |
| [`backend/src/security/crypto.ts`](../backend/src/security/crypto.ts) | 284 | Argon2id password hashing, RS256 keypair & JWT sign/verify (explicit `algorithms: ['RS256']`), AES-256-GCM AEAD encrypt/decrypt, HMAC-SHA256 webhook verification with `timingSafeEqual` |
| [`backend/src/security/validators.ts`](../backend/src/security/validators.ts) | 492 | Strict Zod schemas stripping unknown keys, NFKC + ASCII email validator, ReDoS length bounds, SSTI template sanitizer, `%PDF-`/DOCX magic-byte & XXE `<!DOCTYPE>`/`<!ENTITY>` inspector |
| [`backend/src/security/rateLimiter.ts`](../backend/src/security/rateLimiter.ts) | 128 | Sliding-window rate limiter keyed by `(socket IP, identity)` returning `429 Too Many Requests` |
| [`backend/src/middleware/auth.ts`](../backend/src/middleware/auth.ts) | 95 | `requireAuth`, `requireAdmin`, `requireHrOrAdmin` middleware enforcing `401`/`403` |
| [`backend/src/realtime/signalingServer.ts`](../backend/src/realtime/signalingServer.ts) | 215 | WebSocket server at `/ws/signaling/:roomId` enforcing CSWSH `Origin` allowlist + per-room token validation + SDP/ICE relay |
| [`backend/src/store/dataStore.ts`](../backend/src/store/dataStore.ts) | 465 | Transactional in-memory/Postgres-ready store with idempotency keys, atomic offer-code redemption, and server-side billing calculator |
| [`backend/migrations/001_init.sql`](../backend/migrations/001_init.sql) | 424 | PostgreSQL 16+ schema, `CHECK` constraints, Row-Level Security (RLS) policies, and `WITH (security_invoker = true)` views |
| [`backend/edge/nginx.conf`](../backend/edge/nginx.conf) | 113 | Production NGINX edge config mitigating HTTP/2 Rapid Reset (`CVE-2023-44487`), HTTP Request Smuggling, and Web Cache Poisoning |

---

## 5. Presentation & Viva Q&A Prep (Likely Instructor Questions)

1. **Q: How do you prevent a regular Employee from becoming an Admin or viewing HR resumes?**
   - **A:** Defense-in-depth at 4 layers: (1) Public registration strips/rejects `system_role` (strict Zod schema + `registerEmployee` hardcodes `EMPLOYEE`); (2) Admin login/registration requires an allowlisted `@admin.nexaops.ai` email + single-use 6-digit OTP; (3) Backend middleware (`requireAdmin`, `requireHrOrAdmin`) returns `403` and PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) enforces `app.current_role = 'ADMIN' OR app.current_department = 'HUMAN_RESOURCES'` in the database engine itself; (4) On Android, `MainActivity` dynamically omits the `Hiring` tab and `NexaOpsRepository` throws `SecurityException` if `actor.canViewHiring` is false.
2. **Q: Why did you replace `SharedPreferences` JSON with Room + Android Keystore?**
   - **A:** Serializing whole lists to `SharedPreferences` causes main-thread I/O jank, write-back races, and plaintext token exposure. Room v2 (`NexaOpsDatabase`) gives us typed relational tables, reactive `Flow<List<T>>` updates, and serialized single-lane IO writes, while `SecureTokenStore` encrypts session tokens with hardware-backed Android Keystore AES-256-GCM + AAD binding.
3. **Q: How does the app adapt across phones, foldables, and tablets without rewriting screens?**
   - **A:** Section 22 uses Material 3's `NavigationSuiteScaffold` driven by `currentWindowAdaptiveInfo()`. On compact phones (`< 600dp`), it renders a bottom `NavigationBar`; on medium foldables (`600–839dp`), a `NavigationRail`; and on expanded tablets (`>= 840dp`, verified live at `2560×1600`), a permanent left `NavigationDrawer`.
4. **Q: How do external candidates join a WebRTC interview without an employee account?**
   - **A:** When HR schedules an interview, the system generates a single-use, 2-hour TTL, 256-bit CSPRNG token and embeds it in a deep link (`nexaops://interview/room/{roomId}?token={token}`). Opening that link triggers `MainActivity`'s `<intent-filter>`, verifies the SHA-256 hash in constant time, and mounts `WebRtcMeetingView` in fail-closed **Guest Mode** with the internal Scorecard and Candidate Packet hidden.
5. **Q: How do you enforce "one active department role at a time"?**
   - **A:** Both the Room `UserEntity` and PostgreSQL `users` table store a single scalar `activeDepartment` / `active_department_id` column (not a many-to-many join table for active roles). Switching departments in `ProfileScreen` atomically replaces that column, writes an immutable `role_audit_logs` record, and triggers Compose recomposition to swap tabs and dashboard telemetry instantaneously.
6. **Q: What happens if someone uploads a disguised `.exe` renamed to `resume.pdf` or sends a prompt injection in the AI Sandbox?**
   - **A:** `copyAndValidatePdfResume()` reads the first 5 raw bytes and rejects anything without `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`) or exceeding 10 MB; on the backend, DOCX uploads are also scanned to reject `<!DOCTYPE>`/`<!ENTITY>` (XXE). In the AI Sandbox, `evaluateAiSandbox()` caps input length (ReDoS protection) and deterministically blocks prompt-injection phrases inside an isolated untrusted envelope.
