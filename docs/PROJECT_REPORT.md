# BRAC UNIVERSITY
## DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING

**Course:** CSE 489 — Mobile Application Development  
**Name:** Sayed Kafi  
**ID:** 23101135  
**Email:** syed.kafi@g.bracu.ac.bd  
**Date:** December 9, 2026  

---

## Project Title
**NexaOps AI — Full-Stack AI Startup SaaS Operations, Hiring & WebRTC Interview Management Platform**

---

## Project Features
By the end of this course, the following production-hardened features and modules have been designed, implemented, security-audited, and verified end-to-end across both the single-file Kotlin/Jetpack Compose Android client (`app/src/main/java/com/nexaops/saas/MainActivity.kt`) and the authoritative TypeScript/Express/PostgreSQL 16+ backend (`backend/`):

1. **Public Company Overview, AI Capability Sandbox & Gated Careers Portal (`CompanyOverviewScreen`)**
   - Unauthenticated root entry gate ensuring internal workspace tabs remain unreachable prior to login.
   - Interactive Series B hero metrics (`4 Models`, `118ms P99 TTFT`, `14 Papers`), filterable R&D Focus Pillars (*Foundation Models*, *Multimodal Inference*, *Enterprise Agents*), and expandable Public Project Showcase sheets.
   - Interactive AI Capability Sandbox featuring simulated/live streaming token output and deterministic prompt-injection isolation guardrails.
   - Dedicated Careers portal with department filters and a real Android `OpenDocument` PDF resume uploader enforcing `%PDF-` magic-byte inspection and a 10 MB size ceiling before isolated storage.

2. **Zero-Trust Dual-Tier Authentication & Role-Based Access Control (`AuthScreen` & `/api/auth`)**
   - Strict two-tier system role (`ADMIN` vs. `EMPLOYEE`) eliminating client-controlled role elevation (mass assignment stripped by strict Zod schemas).
   - Admin Console registration and sign-in strictly gated to allowlisted `@admin.nexaops.ai` addresses + cryptographically random 6-digit single-use OTPs (10-minute TTL, 5-attempt lockout, sliding-window `429` rate limiting).
   - Hardware-backed Android Keystore `AES-256-GCM` token storage (`SecureTokenStore`) paired with RS256 asymmetric JWTs and native Argon2id password hashing on the backend.

3. **Admin Executive Command & Department-Morphing Dashboard (`DashboardScreen`)**
   - Live employee headcount per department dynamically calculated from database records, accompanied by interactive Department Roster & Portfolio drill-down bottom sheets.
   - Interactive Material 3 **Vico** multi-series line and column telemetry charts.
   - Global **Command Omni-Search** (`TopBar`) searching across departments, projects, personnel, and announcements, plus instant Obsidian Dark (`#0B0F19`) / Light Mode switching.
   - Dynamic department-morphing employee dashboards (`AnimatedContent`) automatically tailored to `AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, or `HUMAN_RESOURCES`.

4. **Multi-Scope Targeted Notification & Broadcast Engine (`NotificationsDialog`)**
   - Three-tier announcement targeting: **Global (All Departments)**, **Specific Department**, and **Project Team** (Deadlines, Client Meetings, Milestones).
   - Live Audience Reach preview banner dynamically computing exact recipient headcount prior to broadcast, with per-user read receipts and scoped badge filtering.

5. **HR-Filtered Hiring Pipeline, Native `PdfRenderer` Viewer & Automated WebRTC Dispatch (`HiringScreen`)**
   - Strictly accessible only to `ADMIN` and `HUMAN_RESOURCES` personnel (enforced in Compose navigation, Repository guards, Express middleware, and PostgreSQL Row-Level Security).
   - Per-role applied/shortlisted counters, **"HR Shortlisted for Review"** executive filter, and zero-dependency native Android `PdfRenderer` resume previewer.
   - Automated tokenized WebRTC interview scheduling minting single-use, 2-hour TTL, 256-bit CSPRNG deep links (`nexaops://interview/room/{roomId}?token={hex64}`).

6. **Picture-in-Picture WebRTC Interview Room & Fail-Closed Guest Deep-Link Mode (`WebRtcScreen`)**
   - Lifecycle-bound CameraX `1.4.0` hardware preview with front/rear camera toggle, audio/video mute, screen-share toggle, live elapsed timer, and in-call chat.
   - Draggable floating Picture-in-Picture (PiP) overlay allowing interviewers to inspect the candidate's PDF resume while remaining on video.
   - Structured Live Rubric Scorecard (`Technical Depth`, `AI Fundamentals`, `Communication`) that automatically mints a single-use 8-character Onboarding Offer Code when submitting `Hire`/`Strong Hire`.
   - Fail-closed Guest Mode deep link (`nexaops://interview/room/...`) enabling external applicants to join directly without an employee account while keeping the Scorecard and Candidate Packet completely hidden; forged or expired links fail closed.

7. **Exclusive Single-Role Profile, Offer-Code Gate & Internal Company Portfolio (`ProfileScreen`)**
   - Newly selected candidates (`UNASSIGNED`) redeem a single-use onboarding offer code (`NEXA2026` in debug seed) with atomic replay rejection.
   - Enforces strictly **one active department role at a time** via single-choice radio cards, recording every transition in immutable `role_audit_logs` and dynamically morphing navigation tabs and dashboard telemetry.
   - Internal Company Portfolio for shipped AI models, papers, and projects with strict `https://` URL scheme validation (blocking `javascript:` and `file:` URIs).

8. **Department-Scoped Project Tracker, Direct Messaging & Universal Adaptive UI (`ProjectsView`, `MessagesView`, `MainActivity`)**
   - Kanban-style stage filtering (`Backlog`, `In Progress`, `Review`, `Completed`), haptic stage advancement, and RBAC project creation/deletion.
   - Department-scoped team channels and direct messaging with one-tap **Huddle** WebRTC launch.
   - Material 3 `NavigationSuiteScaffold` (`currentWindowAdaptiveInfo()`) seamlessly adapting between Bottom `NavigationBar` (phones), `NavigationRail` (foldables), and Permanent `NavigationDrawer` (tablets, verified live at `2560×1600`).
   - Offline-first Room v2 persistence (`NexaOpsDatabase`, 6 reactive Flow DAOs) paired with PostgreSQL 16+ RLS, `WITH (security_invoker = true)` views, CSWSH-hardened WebSocket signaling, and NGINX HTTP/2 Rapid Reset edge configuration.

---

## Online Resources Used

### a) Official Documentation & Technical References
1. **Android Developers — Jetpack Compose & Material 3 Adaptive:** https://developer.android.com/develop/ui/compose/layouts/adaptive
2. **Android Developers — Room Persistence Library (Flow DAOs & KSP):** https://developer.android.com/training/data-storage/room
3. **Android Developers — CameraX Lifecycle & Preview Architecture:** https://developer.android.com/media/camera/camerax
4. **Android Developers — Android Keystore System & AES-GCM:** https://developer.android.com/privacy-and-security/keystore
5. **Android Developers — Native `PdfRenderer` API Reference:** https://developer.android.com/reference/android/graphics/pdf/PdfRenderer
6. **PostgreSQL 16 Official Documentation — Row-Level Security & `security_invoker` Views:** https://www.postgresql.org/docs/16/ddl-rowsecurity.html
7. **OWASP API Security Top 10 (2023) & WebSocket Security Cheat Sheet:** https://owasp.org/API-Security/
8. **Node.js 24 LTS Documentation — Native `crypto.argon2`, `timingSafeEqual` & AES-256-GCM:** https://nodejs.org/api/crypto.html

### b) GitHub Repositories, Libraries & Tooling
1. **Patryk & Patrick — Vico Compose Material 3 Charts:** https://github.com/patrykandpatrick/vico
2. **Coil 3 — Kotlin Multiplatform Image Loading for Compose:** https://github.com/coil-kt/coil
3. **Square — OkHttp HTTP Client for Android:** https://github.com/square/okhttp
4. **Cloudflare Security Audit Skill Guidelines:** https://github.com/cloudflare/security-audit-skill
5. **Zod — TypeScript Schema Validation:** https://github.com/colinhacks/zod
6. **Project Repository (CSE 489 Submission):** https://github.com/syedkafi-lab/CSE489_Project

---

## Future Enhancements
Following enhancements can be added to the current system to further elevate scalability and enterprise readiness:
1. **LiveKit SFU Production Media Cluster:** Connect `WebRtcScreen` directly to a multi-region LiveKit/Mediasoup Selective Forwarding Unit (SFU) for multi-panelist 1080p interviews and encrypted cloud recordings.
2. **Firebase Cloud Messaging (FCM) Push Notifications:** Complement in-app WebSocket/Room scoped announcements with background push delivery for urgent client meeting reminders and interview queue alerts.
3. **Managed Cloud Object Storage (Cloudflare R2 / AWS S3) with Antivirus Scanning:** Stream applicant PDF resumes directly via short-lived pre-signed PUT URLs with asynchronous ClamAV malware scanning and vector search indexing.
4. **Hardware Passkeys (WebAuthn / Credential Manager API) & Enterprise OIDC SSO:** Upgrade Admin 6-digit OTP verification to biometric FIDO2 Passkeys alongside Okta/Google Workspace OIDC (`email_verified == true`).
5. **AI-Assisted Structured Resume Summarization:** Run isolated server-side LLM summarization of verified PDF text inside a zero-privilege sandbox to populate HR screening highlights while strictly preventing prompt injection.
