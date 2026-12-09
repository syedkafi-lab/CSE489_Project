# NexaOps AI — Consolidated Engineering & Design Prompts Log

> **Author:** Sayed Kafi (Student ID: `23101135`)  
> **Course:** CSE 489 — Mobile Application Development (BRAC University)  
> **Project:** NexaOps AI Startup SaaS Platform (Single-File Kotlin/Compose Android Client + Hardened TypeScript/PostgreSQL Backend)

This document preserves all primary architectural, frontend, backend, security, testing, wireframe, and documentation prompts used to specify and build the NexaOps AI platform, stored alongside the project source in `docs/` for full academic transparency.

---

## Prompt 1 — Initial SaaS Management Dashboard Specification
- **Goal:** Build a Kotlin + Jetpack Compose mobile SaaS Management Dashboard for Android Studio with:
  1. Role-based authentication
  2. Interactive dashboard
  3. Centralized notification system
  4. WebRTC-based meeting room (with CameraX video & audio hardware permissions)
  5. Direct messaging & team channels
  6. Project tracking
  7. Department-wise filtering and search
  8. Form-based application and interview hiring process
  9. Interview queueing & live scorecard
  10. Adaptive portrait/landscape/tablet support, single-file maintainability, and full deployment documentation.

---

## Prompt 2 — AI Startup SaaS Architecture & Full-Stack Specification
- **Core Architectural Directives:**
  - **Dual-Tier RBAC + Single Active Department:** Two system roles (`ADMIN`, `EMPLOYEE`) with server-enforced Admin email allowlist (`@admin.nexaops.ai`) + 6-digit single-use OTP verification, plus strictly one active department per employee (`UNASSIGNED`, `AI_RESEARCH`, `MLOPS_INFRA`, `PRODUCT_ENG`, `HUMAN_RESOURCES`).
  - **Public Company Overview & Gated Careers Portal (`CompanyOverviewScreen`):** Root unauthenticated destination with AI Startup mission, filterable R&D pillars, public project showcase sheets, Interactive AI Capability Sandbox (with prompt-injection guardrail), and Open Positions with real PDF resume upload (`ActivityResultContracts.OpenDocument` + `%PDF-` magic-byte validation).
  - **Admin Executive Command & Multi-Scope Notifications:** Live dynamically calculated employee headcount per department, Department Roster drill-down bottom sheets, Vico Material 3 telemetry charts, Global Omni-Search, and Admin Broadcast Composer (`GLOBAL`, `DEPARTMENT`, `PROJECT_TEAM`) with live audience reach preview.
  - **HR-Filtered Pipeline & Automated WebRTC Dispatch:** Only `ADMIN` and `HUMAN_RESOURCES` employees access `HiringScreen`; includes native Android `PdfRenderer` resume preview, HR shortlist toggle for Admin review, automated tokenized WebRTC deep-link dispatch (`nexaops://interview/room/{roomId}?token={256bit}`), draggable floating PiP WebRTC interview room, live scorecard, and fail-closed Guest Mode.
  - **Exclusive Single-Role Profile & Portfolio:** Offer-code redemption (`NEXA2026` in debug seed, CSPRNG 8-char codes in production), single-active-department radio switcher that atomically morphs navigation tabs and dashboard widgets, internal company portfolio with URL scheme sanitization (`https://` only), and immutable `role_audit_logs`.
  - **Database Architecture:** PostgreSQL 16+ with Row-Level Security (RLS) and `WITH (security_invoker = true)` views on the backend, paired with Android Room v2 (`NexaOpsDatabase`) + reactive `Flow<T>` DAOs and Android Keystore AES-256-GCM `SecureTokenStore` on mobile.

---

## Prompt 3 — Master Frontend UI/UX Overhaul Specification
- **Design System:** Deep Obsidian/Slate dark mode (`#0B0F19` background, `#131A2B` elevated cards, `#1E293B` 1dp hairline borders) paired with Electric Cyan (`#06B6D4`), Neural Indigo (`#6366F1`), Emerald (`#10B981`), Amber (`#F59E0B`), and Rose (`#F43F5E`), plus high-contrast Light Mode and `tnum` tabular numerals.
- **Libraries & Adaptive UI:** Material 3 `NavigationSuiteScaffold` (`Compact` BottomBar, `Medium` NavigationRail, `Expanded` PermanentNavigationDrawer), `ModalBottomSheet`, `FilterChip`, Vico M3 `compose-m3` charts, CameraX `1.4.0`, Android `PdfRenderer`, Room `2.7.1` + KSP, and OkHttp `4.12.0`.

---

## Prompt 4 — 14-Point + 20-Vector Security Hardening & Cloudflare Audit
- **14 Baseline Controls:** Server-enforced RBAC/RLS, IDOR/BOLA scoping, strict Zod mass-assignment stripping, CSPRNG OTP/offer codes with sliding-window `429` rate limits, authoritative server-side SaaS compute tier billing, positive integer quantity bounds, HMAC-SHA256 webhook verification with replay window, atomic idempotent offer-code redemption, client/server secret separation, `.gitignore` + automated `scripts/secret-scan.mjs`, parameterized queries, prompt-injection isolation, CSP/output sanitization + Keystore AES-256-GCM, and 10 MB magic-byte upload validation (`%PDF-` / `PK`).
- **20 Advanced Attack Vectors Remediated:** HTTP/2 Rapid Reset (`CVE-2023-44487` via `backend/edge/nginx.conf`), ReDoS bounded validation, HTTP Request Smuggling rejection, Web Cache Poisoning (`Cache-Control: no-store` + header stripping), Spoofed `X-Forwarded-For` (`trust proxy = 1`), 52-char truncation / Argon2id password hashing, SAML/OIDC isolation, unverified OAuth prevention, OTP replay atomic consumption, JWT `alg: none` & RS256->HS256 confusion defense, `SecureRandom` / `crypto.randomBytes(32)`, constant-time `timingSafeEqual` / `MessageDigest.isEqual`, AES-256-GCM AEAD (replacing CBC), Unicode NFKC + strict ASCII email normalization, REST-only auth (no GraphQL alias batching), PostgreSQL `WITH (security_invoker = true)` views, Prototype Pollution blocking (`__proto__`/`constructor`/`prototype`), SSTI template escaping, XXE `<!DOCTYPE>`/`<!ENTITY>` rejection in DOCX inspection, and CSWSH WebSocket `Origin` + per-room token verification.
- **Skill Applied:** Cloudflare `security-audit` skill installed under `.agents/skills/security-audit/` and full remediation documented in `docs/SECURITY_AUDIT_REPORT.md`.

---

## Prompt 5 — Single-File Consolidation & Live Autonomous E2E Verification
- Consolidate all 23 Android modules cleanly into **1 single Kotlin source file** (`app/src/main/java/com/nexaops/saas/MainActivity.kt`) with zero compilation errors or warnings.
- Run live backend on `http://localhost:8080`, connect Android emulator (`emulator-5554`), verify `API_BASE_URL=http://10.0.2.2:8080` in `local.properties`, run backend security test suite (`npm.cmd test`), execute live ADB walkthrough across all 4 demo accounts (`alex@admin.nexaops.ai`, `marcus@nexaops.ai`, `elena@nexaops.ai`, `priya.nair@example.dev`) + tablet adaptive sweep + fail-closed deep link, and run the 8-workflow Jetpack Compose instrumented E2E suite (`connectedDebugAndroidTest`).

---

## Prompt 6 — Figma Wireframe, Study Guide, Testing Guide, Report & GitHub Delivery
- See companion Figma design prompt in [`docs/figma_prompt.md`](figma_prompt.md) and Figma-based vector wireframe in [`docs/figma_wireframe_diagram.svg`](figma_wireframe_diagram.svg).
- Generate complete system documentation (`docs/COMPLETE_DOCUMENTATION_GUIDE.md`), step-by-step testing guide (`docs/TESTING_GUIDE.md`), line-by-line code study guide (`docs/COMPLETE_STUDY_GUIDE.md`), BRAC University CSE 489 project report (`docs/PROJECT_REPORT.md` & `docs/CSE489_23101135_SayedKafi_NexaOps.pdf`), AI Usage Declaration (`docs/AI_Declaration.txt`), and push clean repository to `https://github.com/syedkafi-lab/CSE489_Project.git`.
