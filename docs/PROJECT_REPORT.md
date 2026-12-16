# BRAC UNIVERSITY
## DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING

**Course:** CSE 489 — Mobile Application Development  
**Name:** Sayed Kafi  
**ID:** 23101135  
**Email:** syed.kafi@g.bracu.ac.bd  
**Date:** December 17, 2026  

---

## Project Title
**NexaOps AI — Full-Stack AI Startup SaaS Operations, Auto-Screening Hiring, Central Calendar & WebRTC Interview Management Platform**

---

## Project Features
By the end of this course, the following production-hardened features and modules have been designed, implemented, security-audited, and verified end-to-end across both the single-file Kotlin/Jetpack Compose Android client (`app/src/main/java/com/nexaops/saas/MainActivity.kt`, 10,585 lines) and the authoritative TypeScript/Express/PostgreSQL 16+ backend (`backend/`):

1. **Public Company Overview, AI Capability Sandbox & Gated Careers Portal (`CompanyOverviewScreen`)**
   - Unauthenticated root entry gate ensuring internal workspace tabs remain unreachable prior to login.
   - Interactive Series B hero metrics (`4 Models`, `118ms P99 TTFT`, `14 Papers`), filterable R&D Focus Pillars (*Foundation Models*, *Multimodal Inference*, *Enterprise Agents*), and expandable Public Project Showcase sheets.
   - Interactive AI Capability Sandbox with deterministic prompt-injection isolation guardrails.
   - Dedicated Careers portal showing structured **Basic Requirements chips** (`Min Experience`, `Degree`, `Must-Have Skills`) and a real Android `OpenDocument` PDF resume uploader enforcing `%PDF-` magic-byte inspection and a 10 MB size ceiling before isolated storage.

2. **Automated PDF Resume Parsing, Requirement Matching & HR Auto-Shortlisting (`resumeScreening.ts` + `ResumeParserEngine`)**
   - Authoritative backend PDF parsing via `pdf-parse` (`max: 15` pages) paired with an Android offline parser using `PDFBox-Android` + **Google ML Kit Text Recognition** OCR fallback for scanned image PDFs.
   - Deterministic weighted scoring rubric (`45% Must-Have Skills + 25% Years of Experience + 15% Preferred Skills + 15% Degree Alignment`) with alias normalization (`k8s -> Kubernetes`, `tf -> TensorFlow`, `postgres -> PostgreSQL`) and `<untrusted_resume_data>` prompt-injection isolation.
   - Automatic routing into `AUTO_SHORTLISTED` (`>= 75%` + all must-haves), `HR_REVIEW` (`50–74%`), or `BELOW_THRESHOLD` (`< 50%`, never auto-rejecting permanently), surfaced via Smart Filter Tabs, color-coded Match Score badges, green matched vs. red missing skill chips, and **Re-Scan Resume** / HR override controls in `HiringView`.

3. **Central Calendar, Deadline Tracker & Automated Advance Reminder System (`routes/calendar.ts`, `reminderWorker.ts`, `CalendarScreen`, `CalendarReminderWorker`)**
   - Unified `CalendarEvent` backbone (`PROJECT_DEADLINE`, `INTERVIEW`, `MEETING`) persisted in PostgreSQL (`003_central_calendar.sql` with `FORCE ROW LEVEL SECURITY`) and Room v3 (`CalendarEventEntity`).
   - Interactive **Month Grid** (`HorizontalCalendar`) and **Week Agenda** (`WeekCalendar`) powered by `com.kizitonwose.calendar:compose:2.9.0`, featuring color-coded dots, live countdown badges (`"Due in 2h 15m"`, `"OVERDUE"`), attendee overlap conflict detection (`409` unless forced), Dashboard **"Upcoming Schedule & Deadlines"** glance card, and one-tap **Join WebRTC**.
   - Cross-module auto-sync linking project deadlines and HR WebRTC interviews directly to Calendar events, backed by a 30-second backend reminder worker and Android **WorkManager** OS alerts (`nexaops_calendar_reminders` channel + Android 13+ `POST_NOTIFICATIONS`).

4. **Zero-Trust Dual-Tier Authentication & Role-Based Access Control (`AuthScreen` & `/api/auth`)**
   - Strict two-tier system role (`ADMIN` vs. `EMPLOYEE`) blocking client-supplied role mass assignment; Admin Console gated exclusively to allowlisted `@admin.nexaops.ai` addresses + cryptographically random 6-digit single-use OTPs (10-min TTL, 5-attempt lockout, `429` rate limiting).
   - Hardware-backed Android Keystore `AES-256-GCM` token encryption (`SecureTokenStore`) paired with RS256 asymmetric JWTs and native Argon2id password hashing.

5. **Admin Executive Command, Department-Morphing Dashboard & Multi-Scope Notifications (`DashboardScreen`, `NotificationsDialog`)**
   - Live DB-computed employee headcount per department, Department Roster & Portfolio drill-down sheets, interactive **Vico Material 3** telemetry charts, Global **Command Omni-Search**, Obsidian Dark / Light Mode toggle, and dynamic employee dashboards morphing across `AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, and `HUMAN_RESOURCES`.
   - Admin 3-scope Broadcast Composer (`GLOBAL`, `DEPARTMENT`, `PROJECT_TEAM`) with Live Audience Reach preview.

6. **HR Pipeline, Native `PdfRenderer`, Picture-in-Picture WebRTC Room & Fail-Closed Guest Mode (`HiringScreen`, `WebRtcScreen`)**
   - Strictly accessible only to `ADMIN` and `HUMAN_RESOURCES`; includes zero-dependency native Android `PdfRenderer` resume preview and tokenized WebRTC deep-link dispatch (`nexaops://interview/room/{roomId}?token={256bit}`).
   - Lifecycle-safe **CameraX 1.4.0** preview, mic/cam/flip/screen-share toggles, draggable floating PiP card over the candidate's PDF resume, Live Rubric Scorecard (auto-minting 8-char single-use onboarding offer codes), and fail-closed Guest Mode deep links hiding internal panels.

7. **Exclusive Single-Role Profile, Portfolio, Projects Tracker, Direct Messaging & Adaptive UI (`ProfileScreen`, `ProjectsView`, `MessagesView`, `MainActivity`)**
   - Single-use onboarding offer-code redemption (`NEXA2026` in debug seed, atomic replay rejection), strictly 1 active department role at a time (immediately morphing navigation tabs & dashboard + recording immutable `role_audit_logs`), and `https://`-validated Company Portfolio.
   - Department-scoped Kanban project tracker (auto-syncing deadlines to Calendar), team messaging channels with WebRTC **Huddle** launch, and Material 3 `NavigationSuiteScaffold` seamlessly adapting across phones, foldables, and tablets (`2560×1600` permanent drawer), persisted locally in **Room v3** (7 reactive `Flow` DAOs).

---

## Online Resources Used

### a) Official Documentation & Technical References
1. **Android Developers — Jetpack Compose & Material 3 Adaptive:** https://developer.android.com/develop/ui/compose/layouts/adaptive
2. **Android Developers — Room Persistence Library (Flow DAOs & KSP):** https://developer.android.com/training/data-storage/room
3. **Android Developers — WorkManager & Notification Channels:** https://developer.android.com/topic/libraries/architecture/workmanager
4. **Android Developers — CameraX, Keystore AES-GCM & Native `PdfRenderer`:** https://developer.android.com/media/camera/camerax
5. **Google ML Kit — On-Device Text Recognition v2:** https://developers.google.com/ml-kit/vision/text-recognition/v2/android
6. **PostgreSQL 16 Official Documentation — Row-Level Security & `security_invoker` Views:** https://www.postgresql.org/docs/16/ddl-rowsecurity.html
7. **OWASP API Security Top 10 (2023) & WebSocket Security Cheat Sheet:** https://owasp.org/API-Security/
8. **Node.js 24 LTS Documentation — Native `crypto.argon2`, `timingSafeEqual` & AES-256-GCM:** https://nodejs.org/api/crypto.html

### b) GitHub Repositories, Libraries & Tooling
1. **Kizitonwose Calendar for Jetpack Compose (`2.9.0`):** https://github.com/kizitonwose/Calendar
2. **TomRoush PDFBox-Android:** https://github.com/TomRoush/PdfBox-Android
3. **Patryk & Patrick — Vico Compose Material 3 Charts:** https://github.com/patrykandpatrick/vico
4. **Coil 3 & Square OkHttp:** https://github.com/coil-kt/coil • https://github.com/square/okhttp
5. **Cloudflare Security Audit Skill Reference:** https://github.com/cloudflare/security-audit-skill
6. **Zod Schema Validation & `pdf-parse`:** https://github.com/colinhacks/zod
7. **Project Repository (CSE 489 Submission):** https://github.com/syedkafi-lab/CSE489_Project

---

## Future Enhancements
1. **LiveKit SFU Production Media Cluster:** Connect `WebRtcScreen` directly to a multi-region LiveKit/Mediasoup Selective Forwarding Unit (SFU) for multi-panelist 1080p interviews and encrypted cloud recordings.
2. **Firebase Cloud Messaging (FCM) Push Notifications:** Complement WorkManager and in-app WebSocket/Room scoped announcements with cloud push delivery across devices.
3. **Managed Cloud Object Storage (Cloudflare R2 / AWS S3) with Antivirus Scanning:** Stream applicant PDF resumes via short-lived pre-signed PUT URLs with asynchronous ClamAV scanning.
4. **Hardware Passkeys (FIDO2 / Credential Manager API) & Enterprise OIDC SSO:** Upgrade Admin 6-digit OTP verification to biometric Passkeys alongside verified OIDC providers.
5. **Calendar Bi-Directional Sync (Google Calendar / Outlook CalDAV):** Sync NexaOps interview loops and project milestones bi-directionally with external corporate calendars.
