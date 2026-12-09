# NexaOps AI — Full-Stack AI Startup SaaS Operations & WebRTC Hiring Platform

> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Author:** Sayed Kafi (Student ID: `23101135` • `syed.kafi@g.bracu.ac.bd`)  
> **Repository:** `https://github.com/syedkafi-lab/CSE489_Project.git`

**NexaOps AI** is a production-hardened AI startup SaaS platform combining a **single-file Kotlin + Jetpack Compose Android client** (`MainActivity.kt`) with an **authoritative TypeScript/Express/PostgreSQL 16+ RLS backend API**, WebSocket WebRTC signaling, and NGINX HTTP/2 edge security.

---

## Core Capabilities

- **Public Company Overview, AI Sandbox & Careers Portal (`CompanyOverviewScreen`):** Unauthenticated root gate showcasing Series B AI metrics, filterable R&D Focus Pillars, Public Project Showcase sheets, an Interactive AI Capability Sandbox with deterministic prompt-injection guardrails, and a dedicated Open Positions Careers portal with Android `OpenDocument` PDF resume uploads (`%PDF-` magic-byte & 10 MB validated).
- **Zero-Trust Dual-Tier RBAC & Admin OTP (`AuthScreen` + `/api/auth`):** Strict `ADMIN` vs. `EMPLOYEE` tiers, allowlisted `@admin.nexaops.ai` + single-use 6-digit OTP gate, Argon2id/PBKDF2 password hashing, RS256 asymmetric JWTs, and hardware-backed Android Keystore `AES-256-GCM` session storage.
- **Admin Executive Command & Department-Morphing Dashboard (`DashboardScreen`):** Live DB-computed headcounts per department, Roster & Portfolio drill-down sheets, **Vico Material 3** multi-series telemetry charts, Global **Command Omni-Search**, Dark Obsidian / Light Mode toggle, and department-morphing employee dashboards (`AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `HUMAN_RESOURCES`).
- **Multi-Scope Targeted Notifications (`NotificationsDialog`):** Admin Broadcast Composer targeting **All Departments (Global)**, **Specific Department**, or **Project Team** (Deadlines, Client Meetings, Milestones) with live audience reach preview.
- **HR-Filtered Hiring Pipeline & Native `PdfRenderer` (`HiringScreen`):** Strictly gated to `ADMIN` and `HUMAN_RESOURCES` (enforced across Compose, Repository, Express middleware, and PostgreSQL RLS); includes per-role counters, HR Shortlist toggle, native in-app Android `PdfRenderer` resume preview, and tokenized WebRTC invite dispatch.
- **Picture-in-Picture WebRTC Room & Fail-Closed Guest Deep Links (`WebRtcScreen`):** Lifecycle-safe **CameraX 1.4.0** preview, mic/cam/flip/screen-share controls, draggable floating PiP card over the candidate's PDF packet, Live Rubric Scorecard (auto-minting 8-char single-use onboarding offer codes), and fail-closed `nexaops://interview/room/{roomId}?token={256bit}` Guest Mode.
- **Exclusive Single-Role Profile & Portfolio (`ProfileScreen`):** Single-use offer-code redemption (`NEXA2026` in debug seed, atomic replay rejection), strictly one active department at a time (immediately morphing navigation tabs & dashboard), immutable `role_audit_logs`, and `https://`-validated internal Company Portfolio.
- **Adaptive Multi-Device UI & Offline-First Room v2 (`MainActivity.kt`):** Material 3 `NavigationSuiteScaffold` switching automatically between Bottom `NavigationBar` (phones), `NavigationRail` (foldables), and Permanent `NavigationDrawer` (tablets), backed by 6 reactive Room v2 `Flow` DAOs.

---

## Project Structure

```text
489_project/
├── app/
│   ├── src/main/java/com/nexaops/saas/MainActivity.kt          # Complete single-file Android app (23 sections)
│   ├── src/test/java/com/nexaops/saas/NexaOpsModelsTest.kt     # JVM unit tests (5/5 passing)
│   └── src/androidTest/java/com/nexaops/saas/NexaOpsDeployedE2ETest.kt # 8-workflow Compose E2E suite (8/8 passing)
├── backend/
│   ├── src/                                                    # Express API, RS256/Argon2id/AES-GCM, WS Signaling
│   ├── migrations/001_init.sql                                 # PostgreSQL 16+ schema, RLS & security_invoker views
│   ├── edge/nginx.conf                                         # HTTP/2 Rapid Reset (CVE-2023-44487) proxy config
│   ├── tests/                                                  # Security & 20-vector exploit tests (11/11 passing)
│   ├── docker-compose.yml & Dockerfile & .env.example          # One-command Postgres + Redis + API deployment
├── scripts/
│   ├── adb-e2e-walkthrough.mjs                                 # Live ADB multi-persona & tablet screenshot runner
│   ├── build-project-report-pdf.mjs                            # Formal BRAC University CSE 489 PDF generator
│   └── secret-scan.mjs                                         # Source & built APK zero-secret hygiene scanner
└── docs/
    ├── CSE489_23101135_SayedKafi_NexaOps.pdf                   # Formal BRAC University CSE 489 Project Report (PDF)
    ├── PROJECT_REPORT.md                                       # Formal Project Report (Markdown source)
    ├── COMPLETE_DOCUMENTATION_GUIDE.md                         # Full tech stack, features & dual-DB guide
    ├── TESTING_GUIDE.md                                        # Step-by-step manual & automated testing guide
    ├── COMPLETE_STUDY_GUIDE.md                                 # Line-by-line code walkthrough & viva Q&A
    ├── SECURITY_AUDIT_REPORT.md                                # 14-control + 20-vector Cloudflare security audit
    ├── AI_Declaration.txt                                      # Filled AI Usage Declaration (Sayed Kafi, 23101135)
    ├── ALL_PROMPTS.md & figma_prompt.md                        # Complete prompt log & Figma specification prompt
    ├── figma_wireframe_diagram.svg                             # Figma-style multi-artboard mobile & tablet wireframe
    ├── erd_schema.png, nexaops_wireframe.jpg, mobile_wireframe.svg
    └── screenshots/                                            # 9 live Android emulator E2E screenshots
```

---

## Quick Start

### 1. Run the Authoritative Backend (`http://localhost:8080`)
```powershell
cd backend
npm.cmd ci
npm.cmd run build
npm.cmd test        # 11/11 security & integration tests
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
- **[Complete Documentation Guide](docs/COMPLETE_DOCUMENTATION_GUIDE.md)**
- **[Step-by-Step Testing Guide & Pass/Fail Matrix](docs/TESTING_GUIDE.md)**
- **[Complete Line-by-Line Study Guide & Viva Q&A](docs/COMPLETE_STUDY_GUIDE.md)**
- **[Security Audit Report (14 Controls + 20 Vectors)](docs/SECURITY_AUDIT_REPORT.md)**
- **[Figma-Based Wireframe Blueprint (SVG)](docs/figma_wireframe_diagram.svg)** • [Figma Prompt](docs/figma_prompt.md)
- **[AI Usage Declaration](docs/AI_Declaration.txt)** • [Consolidated Prompts Log](docs/ALL_PROMPTS.md)
