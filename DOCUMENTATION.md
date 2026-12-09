# NexaOps AI v2.0 — Technical Architecture & Build Documentation

## 1. Tech Stack Summary

### Android Client (`app/`)
- **Language & Build:** Kotlin `2.2.10` (JVM 17 target), Gradle `9.6.0`, AGP `9.5.3`, KSP `2.2.10-2.0.2`, `gradle/libs.versions.toml` (`compileSdk = 35`, `minSdk = 26`, `targetSdk = 35`)
- **UI & Adaptive Layouts:** Jetpack Compose BOM `2025.05.00`, Material 3, `material3-adaptive:1.1.0` (`NavigationSuiteScaffold` switching automatically across Compact `NavigationBar`, Medium `NavigationRail`, and Expanded `NavigationDrawer`)
- **Charts & Media:** Vico Compose M3 `2.1.3` (`CartesianChartHost`), CameraX `1.4.0`, Native `android.graphics.pdf.PdfRenderer`, Coil 3 `3.1.0`
- **Persistence & Security:** Room `2.7.1` (`NexaOpsDatabase` v2 with reactive `Flow` DAOs and serialized IO writes), Android Keystore AES-256-GCM (`SecureTokenStore` with AAD key-binding), salted `PBKDF2WithHmacSHA256`, OkHttp `4.12.0` (`BuildConfig.API_BASE_URL`), `data_extraction_rules.xml`, debug-only cleartext loopback network security config
- **Testing:** JUnit `4.13.2` (`NexaOpsModelsTest`), Compact (`360x800dp`) & Expanded (`1280x800dp`) `@Preview` suite (`NexaOpsPreviews.kt`)

### Authoritative Backend (`backend/`)
- **Runtime:** Node.js + TypeScript `5.8.2` + Express `4.21.2` + Helmet `8.0.0` + Multer `2.x` + Zod `3.24.2`
- **Database & Cache:** PostgreSQL 16 (`migrations/001_init.sql` with least-privilege `nexaops_app` role and native Row-Level Security) + Redis 7 (`ioredis` atomic Lua sliding-window rate limiter with bounded in-memory fallback)
- **Auth & Crypto:** Async `crypto.scrypt` password KDF, `jsonwebtoken` HS256 with `jti` logout revocation, CSPRNG 6-digit Admin OTP & 8-char Onboarding Offer Codes, HMAC-SHA256 webhook verification with 5-minute replay tolerance
- **Testing:** Vitest `3.2.7` + Supertest `7.0.0` (`tests/security-and-integration.test.ts`) + `scripts/secret-scan.mjs`

---

## 2. Android Module Reference

| File | Responsibility |
| :--- | :--- |
| `MainActivity.kt` | Edge-to-edge host, `NavigationSuiteScaffold`, strict fail-closed WebRTC deep-link parser (`nexaops://interview/room/{id}` & `https://nexaops.ai/interview/room/{id}`), reactive Room cold-start session restore, RBAC/onboarding tab gating, logout state reset |
| `model/NexaOpsModels.kt` | `SystemRole`, `StartupDepartment`, `AnnouncementScope`, `AnnouncementCategory`, `ApplicationStatus`, `UserAccount`, `PortfolioArtifact`, `Project` (`isPublic`), `Candidate`, `NotificationItem`, `ChatMessage` (`senderId`), strict `isSafeUrl()` (`https://` only) |
| `data/local/NexaOpsDatabase.kt` | Room v2 `@Database` with 6 entities (`users`, `projects`, `candidates`, `notifications`, `conversations`, `role_audit_logs`) and targeted `updateReadReceipts()` preserving feed order |
| `data/security/SecureTokenStore.kt` | Synchronized Android Keystore AES-256-GCM encryption with AAD key-binding and automatic alias recovery |
| `data/remote/NexaOpsApiClient.kt` | OkHttp API client reading `BuildConfig.API_BASE_URL` with zero embedded secrets |
| `data/NexaOpsRepository.kt` | Offline-first repository, PBKDF2 password verification, Admin allowlist + OTP 5-attempt lockout, email-bound single-use offer-code redemption, Admin-authorized single-role department switching, fail-closed guest link resolution, prompt-injection-isolated AI Sandbox |
| `ui/theme/{Color,Type,Theme}.kt` | Deep Obsidian dark palette (`#0B0F19`/`#131A2B`/`#1E293B`) + Daylight counterpart, `TabularNumberStyle` (`tnum`) |
| `ui/components/AnalyticsCharts.kt` | Vico M3 interactive multi-series line & column telemetry cards |
| `ui/components/CameraXPreview.kt` | Lifecycle-safe CameraX preview using `DisposableEffect` to unbind hardware camera on mute/dispose |
| `ui/components/PdfResumeViewer.kt` | Async IO `PdfRenderer` clamped to `1200x1800` px with canonical `filesDir/resumes/` containment and `%PDF-` magic-byte check |
| `ui/components/TopBar.kt` | Global Command Bar + `CommandOmniSearchDialog` scoped by onboarding and department |
| `ui/screens/CompanyOverviewScreen.kt` | Public root screen, R&D pillars, AI Sandbox, public showcase sheets, and Careers PDF Application sheet |
| `ui/screens/AuthScreen.kt` | Dual-tier Employee Portal / Admin Console auth, domain + OTP gate, debug-only demo persona bar |
| `ui/screens/DashboardScreen.kt` | Admin Executive Command (live headcount roster & drill-down) and department-morphing Employee dashboards |
| `ui/screens/HiringScreen.kt` | HR/Admin-only pipeline, native PDF preview, HR shortlist toggle, and automated WebRTC invite dispatch |
| `ui/screens/WebRtcScreen.kt` | Hardware WebRTC stage, draggable PiP over candidate PDF (gated to HR/Admin), Live Scorecard, Guest Mode |
| `ui/screens/ProfileScreen.kt` | Onboarding offer-code redemption, single-active-role switcher, audit trail, and internal Company Portfolio |
| `ui/screens/ProjectsScreen.kt` | Department-scoped Kanban project board with haptic stage progression |
| `ui/screens/MessagesScreen.kt` | Scoped channels/DMs using `senderId` ownership alignment and WebRTC Huddle launch |
| `ui/dialogs/WorkspaceDialogs.kt` | Scoped Notification Center, Admin Multi-Scope Broadcast Composer with live reach preview, and `CreateProjectDialog` |

---

## 3. Security & Verification Documentation
See [docs/SECURITY_AUDIT_REPORT.md](docs/SECURITY_AUDIT_REPORT.md) for the complete 14-point security control matrix and the independent Cloudflare `security-audit` remediation ledger (`[B-01]`–`[B-12]` and `[A-01]`–`[A-08]`).
