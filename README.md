# NexaOps AI — Full-Stack AI Startup SaaS Operations, Auto-Screening Hiring, Central Calendar & WebRTC Platform

> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Author:** Sayed Kafi (Student ID: `23101135` • `syed.kafi@g.bracu.ac.bd`)  
> **Repository:** `https://github.com/syedkafi-lab/CSE489_Project.git`

**NexaOps AI** is a production-hardened AI startup SaaS platform combining a **single-file Kotlin + Jetpack Compose Android client** (`MainActivity.kt`, 10,585 lines organized into 24 cleanly labeled sections) with an **authoritative TypeScript/Express/PostgreSQL 16+ RLS backend API**, automated PDF resume screening, central calendar & WorkManager/backend advance reminders, WebSocket WebRTC signaling, and NGINX HTTP/2 edge security.

---

## Core Capabilities

- **Public Company Overview, AI Sandbox & Careers Portal (`CompanyOverviewScreen`):** Unauthenticated root gate showcasing Series B AI metrics, filterable R&D Focus Pillars, Public Project Showcase sheets, an Interactive AI Capability Sandbox with deterministic prompt-injection guardrails, and an Open Positions Careers portal displaying structured **Basic Requirements chips** (`Min Experience`, `Degree`, `Must-Have Skills`) with Android `OpenDocument` PDF resume uploads (`%PDF-` magic-byte & 10 MB validated).
- **Automated PDF Resume Parsing, Requirement Matching & HR Auto-Shortlisting (`resumeScreening.ts` + `ResumeParserEngine`):**
  - Authoritative backend parsing via `pdf-parse` (`max: 15` pages) paired with an Android offline fallback using `pdfbox-android` + **Google ML Kit Text Recognition** OCR for scanned PDFs.
  - Deterministic weighted rubric (`45% Must-Have Skills + 25% Years of Experience + 15% Preferred Skills + 15% Degree Alignment`) with alias normalization (`k8s -> Kubernetes`, `tf -> TensorFlow`, `postgres -> PostgreSQL`), prompt-injection isolation (`<untrusted_resume_data>`), and auto-routing into `AUTO_SHORTLISTED` (`>= 75%` + all must-haves), `HR_REVIEW` (`50–74%`), or `BELOW_THRESHOLD` (`< 50%`, never auto-rejected).
- **Central Calendar, Deadline Tracker & Automated Advance Reminders (`routes/calendar.ts`, `reminderWorker.ts`, `CalendarScreen`, `CalendarReminderWorker`):**
  - Unified `CalendarEvent` backbone (`PROJECT_DEADLINE`, `INTERVIEW`, `MEETING`) backed by PostgreSQL RLS (`003_central_calendar.sql`) and Room v3 (`CalendarEventEntity`).
  - Interactive **Month Grid** (`HorizontalCalendar`) and **Week Agenda** (`WeekCalendar`) via `com.kizitonwose.calendar:compose:2.9.0`, attendee overlap conflict detection (`409` unless forced), live countdown badges (`"Due in 2h 15m"`, `"OVERDUE"`), automatic project-deadline & interview auto-sync, Dashboard **"Upcoming Schedule & Deadlines"** glance card, backend 30-second advance reminder worker, and Android **WorkManager** OS notifications (`nexaops_calendar_reminders`).
- **Zero-Trust Dual-Tier RBAC & Admin OTP (`AuthScreen` + `/api/auth`):** Strict `ADMIN` vs. `EMPLOYEE` tiers, allowlisted `@admin.nexaops.ai` + single-use 6-digit OTP gate, Argon2id/PBKDF2 password hashing, RS256 asymmetric JWTs, and hardware-backed Android Keystore `AES-256-GCM` session storage.
- **Admin Executive Command & Department-Morphing Dashboard (`DashboardScreen`):** Live DB-computed headcounts per department, Roster & Portfolio drill-down sheets, **Vico Material 3** multi-series telemetry charts, Global **Command Omni-Search**, Dark Obsidian / Light Mode toggle, and department-morphing employee dashboards (`AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `HUMAN_RESOURCES`).
- **Multi-Scope Targeted Notifications (`NotificationsDialog`):** Admin Broadcast Composer targeting **All Departments (Global)**, **Specific Department**, or **Project Team** (Deadlines, Client Meetings, Milestones) with live audience reach preview.
- **HR-Filtered Hiring Pipeline & Native `PdfRenderer` (`HiringScreen`):** Strictly gated to `ADMIN` and `HUMAN_RESOURCES`; features **Smart Screening Filter Tabs** (`Auto-Shortlisted`, `Needs HR Review`, `Below Threshold`, `HR Shortlisted for Review`, `All`), color-coded match score badges, green matched vs. red missing skill chips, native Android `PdfRenderer` resume preview, **Re-Scan Resume**, HR override, and tokenized WebRTC invite dispatch.
- **Picture-in-Picture WebRTC Room & Fail-Closed Guest Deep Links (`WebRtcScreen`):** Lifecycle-safe **CameraX 1.4.0** preview, mic/cam/flip/screen-share controls, draggable floating PiP card over the candidate's PDF packet, Live Rubric Scorecard (auto-minting 8-char single-use onboarding offer codes), and fail-closed `nexaops://interview/room/{roomId}?token={256bit}` Guest Mode.
- **Exclusive Single-Role Profile & Portfolio (`ProfileScreen`):** Single-use offer-code redemption (`NEXA2026` in debug seed, atomic replay rejection), strictly one active department at a time (immediately morphing navigation tabs & dashboard), immutable `role_audit_logs`, and `https://`-validated internal Company Portfolio.
- **Adaptive Multi-Device UI & Offline-First Room v3 (`MainActivity.kt`):** Material 3 `NavigationSuiteScaffold` switching automatically between Bottom `NavigationBar` (phones), `NavigationRail` (foldables), and Permanent `NavigationDrawer` (tablets), backed by 7 reactive Room v3 `Flow` DAOs.

---

## Project Structure

```text
489_project/
├── app/
│   ├── src/main/java/com/nexaops/saas/MainActivity.kt               # Single-file Android app (24 sections, 10,585 lines)
│   ├── src/test/java/com/nexaops/saas/NexaOpsModelsTest.kt          # JVM unit tests (7/7 passing)
│   └── src/androidTest/java/com/nexaops/saas/NexaOpsDeployedE2ETest.kt # 8-workflow Compose E2E suite
├── backend/
│   ├── src/
│   │   ├── app.ts, config.ts, server.ts, types.ts                   # Express API, RS256/Argon2id/AES-GCM
│   │   ├── routes/calendar.ts                                       # Central Calendar API & cross-module auto-sync
│   │   ├── services/resumeScreening.ts                              # Automated PDF resume parser & weighted rubric
│   │   ├── workers/reminderWorker.ts                                # 30s advance reminder dispatcher
│   │   ├── realtime/signalingServer.ts                              # CSWSH-hardened WebSocket signaling
│   │   └── security/, services/, store/, middleware/
│   ├── migrations/
│   │   ├── 001_init.sql                                             # Core PostgreSQL 16+ schema, RLS & views
│   │   ├── 002_resume_parsing.sql                                   # Structured job requirements & parsed screening cols
│   │   └── 003_central_calendar.sql                                 # Calendar events, reminders & RLS policies
│   ├── edge/nginx.conf                                              # HTTP/2 Rapid Reset (CVE-2023-44487) proxy config
│   ├── tests/                                                       # Security, 20-vector, resume & calendar tests (16/16)
│   └── docker-compose.yml & Dockerfile & .env.example
├── scripts/
│   ├── adb-e2e-walkthrough.mjs                                      # Live ADB multi-persona & tablet screenshot runner
│   ├── build-project-report-pdf.mjs                                 # Formal BRAC University CSE 489 PDF generator
│   └── secret-scan.mjs                                              # Source & built APK zero-secret hygiene scanner
└── docs/
    ├── CSE489_23101135_SayedKafi_NexaOps.pdf                        # Formal BRAC University CSE 489 Project Report (PDF)
    ├── PROJECT_REPORT.md                                            # Formal Project Report (Markdown source)
    ├── COMPLETE_DOCUMENTATION_GUIDE.md                              # Full tech stack, features & dual-DB guide
    ├── PRESENTATION_WALKTHROUGH_GUIDE.md                            # Live 7-minute demo script + line-by-line code trace
    ├── TESTING_GUIDE.md                                             # Step-by-step manual & automated testing guide
    ├── COMPLETE_STUDY_GUIDE.md                                      # Line-by-line code walkthrough & viva Q&A
    ├── SECURITY_AUDIT_REPORT.md                                     # 14-control + 20-vector Cloudflare security audit
    ├── AI_Declaration.txt                                           # Filled AI Usage Declaration (Sayed Kafi, 23101135)
    ├── ALL_PROMPTS.md                                               # Complete consolidated prompt log
    ├── figma_wireframe_diagram.svg                                  # Figma-style multi-artboard mobile & tablet wireframe
    ├── erd_schema.png, nexaops_wireframe.jpg, mobile_wireframe.svg
    └── screenshots/                                                 # 9 live Android emulator E2E screenshots
```

---

## Quick Start

### 1. Run the Authoritative Backend (`http://localhost:8080`)
```powershell
cd backend
npm.cmd ci
npm.cmd run build
npm.cmd test        # 16/16 security, resume screening & calendar tests
node dist/server.js
```
*(Or start PostgreSQL 16 + Redis 7 + API together with `docker compose up --build` inside `backend/`.)*

### 2. Configure `local.properties` (Gitignored)
```properties
sdk.dir=C\:\\Users\\user\\AppData\\Local\\Android\\Sdk
API_BASE_URL=http://10.0.2.2:8080
```

### 3. Build, Test & Run Android App
```powershell
.\gradlew.bat clean assembleDebug testDebugUnitTest installDebug
.\gradlew.bat connectedDebugAndroidTest
node scripts\secret-scan.mjs
```

---

## Documentation Index

- **[Formal CSE 489 Project Report (PDF)](docs/CSE489_23101135_SayedKafi_NexaOps.pdf)** • [Markdown](docs/PROJECT_REPORT.md)
- **[Complete Documentation Guide](docs/COMPLETE_DOCUMENTATION_GUIDE.md)** • [Architecture Reference](DOCUMENTATION.md)
- **[Live Presentation Walkthrough & Line-by-Line Code Trace](docs/PRESENTATION_WALKTHROUGH_GUIDE.md)**
- **[Step-by-Step Testing Guide & Pass/Fail Matrix](docs/TESTING_GUIDE.md)**
- **[Complete Line-by-Line Study Guide & Viva Q&A](docs/COMPLETE_STUDY_GUIDE.md)**
- **[Security Audit Report (14 Controls + 20 Vectors)](docs/SECURITY_AUDIT_REPORT.md)**
- **[Figma-Based Wireframe Blueprint (SVG)](docs/figma_wireframe_diagram.svg)** • [Mobile Wireframe (SVG)](docs/mobile_wireframe.svg)
- **[AI Usage Declaration](docs/AI_Declaration.txt)** • [Consolidated Prompts Log](docs/ALL_PROMPTS.md)
