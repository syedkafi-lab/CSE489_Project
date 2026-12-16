# NexaOps AI v2.2 — Technical Architecture & Build Documentation

## 1. Tech Stack Summary

### Android Client (`app/` — Single-File `MainActivity.kt`, 10,585 lines)
- **Language & Build:** Kotlin `2.2.10` (JVM 17 target), Gradle `9.6.0`, AGP `9.5.3`, KSP `2.2.10-2.0.2`, `gradle/libs.versions.toml` (`compileSdk = 35`, `minSdk = 26`, `targetSdk = 35`)
- **UI & Adaptive Layouts:** Jetpack Compose BOM `2025.05.00`, Material 3, `material3-adaptive:1.1.0` (`NavigationSuiteScaffold` switching automatically across Compact `NavigationBar`, Medium `NavigationRail`, and Expanded `NavigationDrawer`)
- **Charts, Media & Calendar:** Vico Compose M3 `2.1.3` (`CartesianChartHost`), CameraX `1.4.0`, Native `android.graphics.pdf.PdfRenderer`, Coil 3 `3.1.0`, `com.kizitonwose.calendar:compose:2.9.0` (Month Grid + Week Agenda)
- **Offline Resume Parsing & Background Alerts:** `com.tom-roush:pdfbox-android:2.0.27.0` (digital PDF extraction capped at 15 pages), `com.google.mlkit:text-recognition:16.0.1` (OCR fallback for scanned PDFs), `androidx.work:work-runtime-ktx:2.10.0` (OS advance reminder notifications via `nexaops_calendar_reminders` channel + Android 13+ `POST_NOTIFICATIONS`)
- **Persistence & Security:** Room `2.7.1` (`NexaOpsDatabase` v3 with 7 reactive `Flow` DAOs and serialized IO writes), Android Keystore AES-256-GCM (`SecureTokenStore` with AAD key-binding), salted `PBKDF2WithHmacSHA256`, OkHttp `4.12.0` (`BuildConfig.API_BASE_URL`), `data_extraction_rules.xml`, debug-only cleartext loopback network security config
- **Testing:** JUnit `4.13.2` (`NexaOpsModelsTest` — 7/7 passing), Jetpack Compose Instrumented E2E (`NexaOpsDeployedE2ETest` — 8 workflows), Compact (`360x800dp`) & Expanded (`1280x800dp`) `@Preview` suite including `PreviewCalendarScreen`

### Authoritative Backend (`backend/`)
- **Runtime:** Node.js 24 LTS + TypeScript `5.8.2` + Express `4.21.2` + Helmet `8.0.0` + Multer `2.x` + Zod `3.24.2` + `ws` `8.23.1` + `pdf-parse` `1.1.1`
- **Database & Cache:** PostgreSQL 16+ (`migrations/001_init.sql`, `002_resume_parsing.sql`, `003_central_calendar.sql` with least-privilege `nexaops_app` role, `FORCE ROW LEVEL SECURITY`, and `WITH (security_invoker = true)` views) + Redis 7 (`ioredis` atomic sliding-window rate limiter with bounded in-memory fallback)
- **Auth & Crypto:** Native `crypto.argon2` (Argon2id) password KDF, **RS256 asymmetric JWTs** (explicit algorithm allowlist + `jti` logout revocation), AES-256-GCM AEAD, CSPRNG 6-digit Admin OTP & 8-char Onboarding Offer Codes, HMAC-SHA256 webhook verification with 5-minute replay tolerance, CSWSH-safe WebSocket signaling (`/ws/signaling/:roomId`)
- **Resume Screening & Calendar Workers:** `services/resumeScreening.ts` (45/25/15/15 deterministic rubric + prompt-injection isolation), `routes/calendar.ts` (RBAC calendar + `409` conflict detection + project/interview auto-sync), `workers/reminderWorker.ts` (30s atomic advance reminder dispatcher), `edge/nginx.conf` (HTTP/2 Rapid Reset `CVE-2023-44487`)
- **Testing:** Vitest `3.2.7` + Supertest `7.0.0` (**16/16 passing** across `security-and-integration.test.ts`, `advanced-vectors.test.ts`, and `resume-and-calendar.test.ts`) + `scripts/secret-scan.mjs`

---

## 2. Single-File Android Section Reference (`app/src/main/java/com/nexaops/saas/MainActivity.kt`)

| Section | Line Range | Responsibility |
| :--- | :--- | :--- |
| **Sections 1–3** | `L299–L474` | Deep Obsidian (`#0B0F19`/`#131A2B`/`#1E293B`) & Light themes, `TabularNumberStyle` (`tnum`) |
| **Section 4** | `L475–L891` | `SystemRole`, `StartupDepartment`, `ScreeningTier`, `CalendarEvent`, `JobPosition` (with requirements), `Candidate` (with parsed intelligence), `isSafeUrl()`, `normalizeStrictAsciiEmail()` |
| **Section 5** | `L892–L1004` | `SecureTokenStore` — Android Keystore AES-256-GCM with AAD key-binding & automatic recovery |
| **Section 6** | `L1005–L1295` | `NexaOpsDatabase` v3 with 7 Room entities (`users`, `projects`, `candidates`, `notifications`, `conversations`, `role_audit_logs`, `calendar_events`) and 7 reactive `Flow` DAOs |
| **Section 7** | `L1296–L1389` | `NexaOpsApiClient` — OkHttp client configured via gitignored `BuildConfig.API_BASE_URL` |
| **Section 8** | `L1390–L3729` | `PasswordHasher`, **`ResumeParserEngine`** (PDFBox + ML Kit OCR + weighted rubric), **`CalendarReminderWorker` & `ReminderScheduler`** (WorkManager + `NotificationChannel`), and `NexaOpsRepository` |
| **Sections 9–11** | `L3730–L4346` | Vico M3 telemetry charts, lifecycle-safe `CameraXPreview`, `copyAndValidatePdfResume()`, native `NativePdfResumePreview` |
| **Sections 12–13** | `L4347–L5119` | `NexaOpsTopBar`, `CommandOmniSearchDialog`, `NotificationsDialog` (3-scope Admin Broadcast Composer), `CreateProjectDialog` |
| **Section 14** | `L5120–L5972` | `CompanyOverviewScreen` — unauthenticated root, R&D pillars, AI Sandbox, Careers Open Positions with requirement chips & PDF uploader |
| **Section 15** | `L5973–L6405` | `AuthScreen` — dual-tier Employee/Admin portal, `@admin.nexaops.ai` + 6-digit OTP gate, debug-only demo personas |
| **Section 16** | `L6406–L7009` | `DashboardView` — Admin Executive Command, live headcount roster, Upcoming Schedule glance card, department-morphing Employee dashboards |
| **Section 17** | `L7010–L7602` | `HiringView` — HR/Admin-only pipeline, Smart Screening Filter Tabs, color-coded Match Score badges, Matched/Missing skill chips, native PDF preview, Re-Scan Resume, WebRTC invite dispatch |
| **Section 18** | `L7603–L8211` | `WebRtcMeetingView` — CameraX stage, draggable PiP over candidate PDF, Live Scorecard, fail-closed Guest Mode |
| **Sections 19–21** | `L8212–L9104` | `ProjectsView` (auto-syncs deadlines to Calendar), `MessagesView` (Huddle CTA), `ProfileScreen` (offer code + single active role + portfolio) |
| **Section 21B** | `L9105–L9807` | `UpcomingScheduleGlanceCard`, `CalendarScreen` (Kizitonwose Month Grid + Week Agenda, countdowns, WebRTC join, Schedule Event Modal with conflict override & reminders) |
| **Section 22** | `L9808–L10467` | `MainActivity`, `NexaOpsAppRoot`, `NavigationSuiteScaffold` (with Calendar tab), `POST_NOTIFICATIONS` request, fail-closed WebRTC deep links |
| **Section 23** | `L10468–L10585` | Compact (`360x800dp`) & Expanded (`1280x800dp`) multi-device `@Preview` suite (`Overview`, `Dashboard`, `Hiring`, `WebRTC`, `Profile`, `Calendar`) |

---

## 3. Full Documentation Suite
- [docs/COMPLETE_DOCUMENTATION_GUIDE.md](docs/COMPLETE_DOCUMENTATION_GUIDE.md) — Complete tech stack, features, and dual-database guide
- [docs/COMPLETE_STUDY_GUIDE.md](docs/COMPLETE_STUDY_GUIDE.md) — Line-by-line code walkthrough & viva Q&A
- [docs/PRESENTATION_WALKTHROUGH_GUIDE.md](docs/PRESENTATION_WALKTHROUGH_GUIDE.md) — Tap-by-tap live demo script + inline code trace
- [docs/TESTING_GUIDE.md](docs/TESTING_GUIDE.md) — Manual QA steps, automated commands & Pass/Fail matrix
- [docs/SECURITY_AUDIT_REPORT.md](docs/SECURITY_AUDIT_REPORT.md) — 14 mandatory security controls + 20 advanced exploit vectors remediation ledger
- [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md) & [docs/CSE489_23101135_SayedKafi_NexaOps.pdf](docs/CSE489_23101135_SayedKafi_NexaOps.pdf) — Formal BRAC University CSE 489 Project Report
