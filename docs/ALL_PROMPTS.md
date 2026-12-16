# NexaOps AI — Consolidated Engineering & Design Prompts Log

> **Author:** Sayed Kafi (Student ID: `23101135`)  
> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Project:** NexaOps AI Startup SaaS Platform (Single-File Kotlin/Compose Android Client + Hardened TypeScript/PostgreSQL Backend)

This document preserves all primary architectural, frontend, backend, security, resume-screening, calendar, testing, wireframe, and documentation prompts used to specify and build the NexaOps AI platform, stored alongside the project source in `docs/` for full academic transparency.

---

## Prompt 1 — Initial SaaS Management Dashboard Specification
- **Goal:** Build a Kotlin + Jetpack Compose mobile SaaS Management Dashboard for Android Studio with role-based authentication, interactive dashboard, centralized notification system, WebRTC meeting room (CameraX + audio permissions), direct messaging, project tracking, department filtering/search, hiring application & interview queueing, adaptive layouts, single-file maintainability, and full deployment documentation.

---

## Prompt 2 — AI Startup SaaS Architecture & Full-Stack Specification
- **Dual-Tier RBAC + Single Active Department:** `ADMIN` vs. `EMPLOYEE`, server-enforced Admin email allowlist (`@admin.nexaops.ai`) + 6-digit single-use OTP, and strictly one active department per employee (`UNASSIGNED`, `AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `HUMAN_RESOURCES`).
- **Public Company Overview & Gated Careers Portal:** Unauthenticated root destination with mission, R&D pillars, public project showcase sheets, Interactive AI Capability Sandbox, and Open Positions with real PDF resume upload (`OpenDocument` + `%PDF-` magic-byte check).
- **Admin Executive Command, HR Pipeline & Exclusive Single-Role Profile:** Live department headcounts, Vico M3 telemetry charts, 3-scope Admin Broadcast Composer, HR/Admin-only hiring with native `PdfRenderer`, draggable PiP WebRTC room + fail-closed Guest Mode deep links, single-use onboarding offer codes, internal Company Portfolio, and PostgreSQL 16+ RLS + Room persistence.

---

## Prompt 3 — Master Frontend UI/UX Overhaul Specification
- Deep Obsidian dark palette (`#0B0F19`, `#131A2B`, `#1E293B`) + Electric Cyan (`#06B6D4`), Neural Indigo (`#6366F1`), Emerald (`#10B981`), Amber (`#F59E0B`), Rose (`#F43F5E`), Light Mode, `tnum` tabular numerals, Material 3 `NavigationSuiteScaffold`, Vico M3 charts, CameraX `1.4.0`, and Room + KSP.

---

## Prompt 4 — 14-Point + 20-Vector Security Hardening & Cloudflare Audit
- Implemented all 14 baseline security controls and remediated all 20 advanced exploit vectors (HTTP/2 Rapid Reset `CVE-2023-44487`, ReDoS, HTTP Request Smuggling, Cache Poisoning, `X-Forwarded-For` spoofing, Argon2id/truncation, OTP replay, JWT `alg: none` & RS256->HS256 confusion, CSPRNG tokens, constant-time comparisons, AES-256-GCM AEAD, Unicode NFKC+ASCII normalization, PostgreSQL `security_invoker` views, Prototype Pollution, SSTI, XXE, CSWSH). Installed Cloudflare `security-audit` skill under `.agents/skills/security-audit/` and documented remediation in `docs/SECURITY_AUDIT_REPORT.md`.

---

## Prompt 5 — Single-File Consolidation & Live Autonomous E2E Verification
- Consolidated the entire Android client into one single Kotlin source file (`app/src/main/java/com/nexaops/saas/MainActivity.kt`), verified live backend (`http://localhost:8080`), executed ADB walkthrough across all 4 demo accounts + tablet adaptive sweep (`2560x1600`) + fail-closed deep link, and ran the 8-workflow Jetpack Compose instrumented E2E suite (`connectedDebugAndroidTest`).

---

## Prompt 6 — Figma Wireframe, Study Guide, Testing Guide, Report & GitHub Delivery
- Generated Figma-based vector wireframe (`docs/figma_wireframe_diagram.svg`), complete system guide, testing guide, presentation walkthrough with line-by-line code explanations, line-by-line study guide, BRAC University CSE 489 project report (`docs/PROJECT_REPORT.md` & `docs/CSE489_23101135_SayedKafi_NexaOps.pdf`), and filled AI Usage Declaration (`docs/AI_Declaration.txt`).

---

## Prompt 7 — Automated PDF Resume Parsing, Requirement Matching & HR Auto-Shortlisting
- **Database Migrations:** `backend/migrations/002_resume_parsing.sql` & Room v3 `CandidateEntity` extending `job_positions` with structured requirements (`min_years_experience`, `required_degree`, `must_have_skills`, `preferred_skills`, `auto_shortlist_threshold`) and `job_applications`/`Candidate` with parsed intelligence (`parsed_summary`, `extracted_skills`, `extracted_years_exp`, `extracted_degree`, `match_score`, `matched_must_haves`, `missing_must_haves`, `screening_tier`, `prompt_injection_flagged`).
- **Backend & Offline Android Screener:** `pdf-parse` (`max: 15` pages) on backend (`backend/src/services/resumeScreening.ts`) + `pdfbox-android` & Google ML Kit Text Recognition OCR fallback on Android (`ResumeParserEngine`), deterministic `45/25/15/15` weighted rubric with alias normalization, `<untrusted_resume_data>` prompt-injection isolation, `POST /api/public/positions/:id/apply`, `POST /api/hr/applications/:id/reparse`, Smart Filter Tabs, Match Score badges, Matched vs. Missing skill chips, and **Re-Scan Resume** / HR override controls in `HiringView`.

---

## Prompt 8 — Central Calendar, Deadline Tracker & Automated Advance Reminder System
- **Database Migrations:** `backend/migrations/003_central_calendar.sql` (`calendar_events` + `event_reminders` + `FORCE ROW LEVEL SECURITY`) & Room v3 `CalendarEventEntity` + `CalendarDao`.
- **Backend Scheduling, Conflict Detection & Worker:** `backend/src/routes/calendar.ts` (`GET/POST/PATCH/DELETE /api/calendar/events`, `409 Conflict` detection unless `force=true`, live `OVERDUE` status), cross-module auto-sync hooks on project creation/updates (`PROJECT_DEADLINE`) and HR interview scheduling (`INTERVIEW` + WebRTC link), and 30-second atomic advance reminder worker (`backend/src/workers/reminderWorker.ts`).
- **Android Calendar UI & WorkManager Alerts:** `com.kizitonwose.calendar:compose:2.9.0` (`HorizontalCalendar` Month Grid + `WeekCalendar` Week Agenda), color-coded dots, live countdown badges, Schedule Event Modal, Dashboard **"Upcoming Schedule & Deadlines"** glance card, **Calendar** tab in `NavigationSuiteScaffold`, Android 13+ `POST_NOTIFICATIONS` permission, and `WorkManager` `CalendarReminderWorker` (`nexaops_calendar_reminders`).
