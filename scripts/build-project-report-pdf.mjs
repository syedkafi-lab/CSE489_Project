#!/usr/bin/env node
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

const root = "d:\\489_project";
const docsDir = path.join(root, "docs");
const edgeExe = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const outPdf = path.join(docsDir, "CSE489_23101135_SayedKafi_NexaOps.pdf");
const tmpHtml = path.join(docsDir, "_report_render.html");

function toDataUri(relPath, mime = "image/png") {
  const full = path.join(docsDir, relPath);
  if (!fs.existsSync(full)) return "";
  return `data:${mime};base64,${fs.readFileSync(full).toString("base64")}`;
}

const logoUri = toDataUri("bracu_logo.png", "image/png");
const shotOverview = toDataUri("screenshots/01_company_overview_portrait.png");
const shotAdmin = toDataUri("screenshots/03_admin_executive_dashboard.png");
const shotTablet = toDataUri("screenshots/05_admin_tablet_expanded.png");
const shotHiring = toDataUri("screenshots/06_hr_hiring_pipeline.png");
const shotProfile = toDataUri("screenshots/08_priya_onboarding_profile.png");
const shotDeepLink = toDataUri("screenshots/09_deeplink_fail_closed.png");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>CSE 489 Project Report — Sayed Kafi (23101135)</title>
<style>
  @page { size: A4; margin: 18mm 18mm 20mm 18mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", Calibri, Arial, sans-serif;
    color: #0f172a;
    font-size: 10.5pt;
    line-height: 1.5;
    margin: 0;
  }
  .header {
    text-align: center;
    border-bottom: 2.5px solid #1e3a8a;
    padding-bottom: 14px;
    margin-bottom: 18px;
  }
  .header img { height: 74px; margin-bottom: 6px; }
  .dept {
    font-size: 13pt;
    font-weight: 800;
    letter-spacing: 0.4px;
    color: #1e3a8a;
    text-transform: uppercase;
  }
  .uni {
    font-size: 10pt;
    color: #475569;
    font-weight: 600;
    margin-top: 2px;
  }
  .meta-table {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0 18px 0;
    background: #f8fafc;
    border: 1px solid #cbd5e1;
  }
  .meta-table td {
    padding: 7px 12px;
    border: 1px solid #cbd5e1;
    font-size: 10pt;
  }
  .meta-table td.label {
    width: 24%;
    font-weight: 700;
    color: #1e3a8a;
    background: #eff6ff;
  }
  h2 {
    font-size: 12.5pt;
    color: #1e3a8a;
    border-left: 4px solid #06b6d4;
    padding-left: 10px;
    margin: 18px 0 8px 0;
    page-break-after: avoid;
  }
  h3 {
    font-size: 10.5pt;
    color: #0f172a;
    margin: 10px 0 4px 0;
    page-break-after: avoid;
  }
  p { margin: 5px 0 8px 0; text-align: justify; }
  ul, ol { margin: 4px 0 10px 0; padding-left: 20px; }
  li { margin-bottom: 4px; }
  .title-box {
    background: linear-gradient(135deg, #0b0f19, #1e293b);
    color: #f8fafc;
    padding: 14px 16px;
    border-radius: 8px;
    border-left: 5px solid #06b6d4;
    margin-bottom: 14px;
  }
  .title-box .t { font-size: 13pt; font-weight: 800; color: #38bdf8; }
  .title-box .s { font-size: 9.5pt; color: #cbd5e1; margin-top: 4px; }
  table.data {
    width: 100%;
    border-collapse: collapse;
    margin: 8px 0 12px 0;
    font-size: 9pt;
  }
  table.data th {
    background: #1e3a8a;
    color: #ffffff;
    text-align: left;
    padding: 6px 8px;
    border: 1px solid #1e3a8a;
  }
  table.data td {
    padding: 5px 8px;
    border: 1px solid #cbd5e1;
    vertical-align: top;
  }
  table.data tr:nth-child(even) td { background: #f8fafc; }
  .shots-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin: 10px 0 14px 0;
    page-break-inside: avoid;
  }
  .shot-card {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 6px;
    background: #f8fafc;
    text-align: center;
  }
  .shot-card img {
    max-width: 100%;
    max-height: 220px;
    border-radius: 5px;
    border: 1px solid #94a3b8;
  }
  .shot-cap {
    font-size: 8pt;
    color: #334155;
    font-weight: 600;
    margin-top: 4px;
  }
  .tablet-box {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 8px;
    background: #f8fafc;
    text-align: center;
    margin: 8px 0 12px 0;
    page-break-inside: avoid;
  }
  .tablet-box img {
    width: 92%;
    border-radius: 5px;
    border: 1px solid #94a3b8;
  }
  .badge {
    display: inline-block;
    background: #dcfce7;
    color: #166534;
    font-weight: 700;
    font-size: 8.5pt;
    padding: 1px 6px;
    border-radius: 4px;
  }
  .page-break { page-break-before: always; }
  code {
    font-family: Consolas, "Courier New", monospace;
    font-size: 8.8pt;
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 3px;
  }
  .footer-note {
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid #cbd5e1;
    font-size: 8.5pt;
    color: #64748b;
    text-align: center;
  }
</style>
</head>
<body>

  <div class="header">
    ${logoUri ? `<img src="${logoUri}" alt="BRAC University Logo" />` : ""}
    <div class="dept">Department of Computer Science and Engineering</div>
    <div class="uni">BRAC University — Project Report Submission</div>
  </div>

  <table class="meta-table">
    <tr><td class="label">Course</td><td><strong>CSE 489</strong> — Mobile Application Development</td></tr>
    <tr><td class="label">Name</td><td>Sayed Kafi</td></tr>
    <tr><td class="label">ID</td><td>23101135</td></tr>
    <tr><td class="label">Email</td><td>syed.kafi@g.bracu.ac.bd</td></tr>
    <tr><td class="label">GitHub Repository</td><td>https://github.com/syedkafi-lab/CSE489_Project</td></tr>
    <tr><td class="label">Submission Date</td><td>December 17, 2026</td></tr>
  </table>

  <h2>Project Title</h2>
  <div class="title-box">
    <div class="t">NexaOps AI — AI Startup SaaS Operations, Auto-Screening Hiring, Central Calendar &amp; WebRTC Platform</div>
    <div class="s">Single-File Kotlin &amp; Jetpack Compose Android Client (Room v3 + Keystore AES-256-GCM + PDFBox/ML Kit OCR + Kizitonwose Calendar + WorkManager + CameraX + Vico M3) paired with an Authoritative TypeScript/Express/PostgreSQL 16+ RLS Backend</div>
  </div>

  <h2>Project Features</h2>
  <p>By the end of this course, all core mobile, backend, real-time media, and zero-trust security modules have been implemented and verified live across both the backend API and an Android emulator:</p>
  <ol>
    <li><strong>Public Company Overview, AI Capability Sandbox &amp; Gated Careers Portal (<code>CompanyOverviewScreen</code>):</strong> Unauthenticated root entry gate featuring animated Series B AI metrics, filterable R&amp;D Focus Pillars (<em>Foundation Models</em>, <em>Multimodal Inference</em>, <em>Enterprise Agents</em>), expandable Public Project Showcase sheets, an Interactive AI Capability Sandbox with deterministic prompt-injection guardrails, and an Open Positions Careers portal with real Android <code>OpenDocument</code> PDF resume uploads validated for <code>%PDF-</code> magic bytes and a 10 MB size ceiling.</li>
    <li><strong>Zero-Trust Dual-Tier Authentication &amp; RBAC (<code>AuthScreen</code> &amp; <code>/api/auth</code>):</strong> Strict two-tier system role (<code>ADMIN</code> vs. <code>EMPLOYEE</code>) blocking client-supplied role mass assignment; Admin access gated exclusively to allowlisted <code>@admin.nexaops.ai</code> addresses plus cryptographically random 6-digit single-use OTPs (10-minute TTL, 5-attempt lockout, <code>429</code> rate limiting), backed by Android Keystore <code>AES-256-GCM</code> token encryption, RS256 asymmetric JWTs, and Argon2id password hashing.</li>
    <li><strong>Admin Executive Command &amp; Department-Morphing Dashboard (<code>DashboardScreen</code>):</strong> Live dynamically computed employee headcount per department, Department Roster &amp; Portfolio drill-down bottom sheets, scrubbable <strong>Vico Material 3</strong> multi-series telemetry charts, Global <strong>Command Omni-Search</strong>, Obsidian Dark / High-Contrast Light theme toggle, and dynamic employee dashboards morphing automatically across <code>AI_RESEARCH</code>, <code>MLOPS_INFRA</code>, <code>PRODUCT_ENG</code>, and <code>HUMAN_RESOURCES</code>.</li>
    <li><strong>Multi-Scope Targeted Notification &amp; Broadcast Engine (<code>NotificationsDialog</code>):</strong> Admin Broadcast Composer supporting <strong>Global (All Departments)</strong>, <strong>Specific Department</strong>, and <strong>Project Team</strong> (Deadlines, Client Meetings, Milestones) scopes with a live recipient audience reach preview and per-user scoped visibility filtering.</li>
    <li><strong>HR-Filtered Hiring Pipeline, Native <code>PdfRenderer</code> &amp; WebRTC Dispatch (<code>HiringScreen</code>):</strong> Strictly accessible only to <code>ADMIN</code> and <code>HUMAN_RESOURCES</code> users (enforced across Compose UI, Repository, Express middleware, and PostgreSQL RLS); features per-role applicant counters, an <em>HR Shortlisted for Review</em> toggle, native in-app Android <code>PdfRenderer</code> resume inspection, and automated tokenized WebRTC deep-link generation (<code>nexaops://interview/room/{roomId}?token={256bit}</code>).</li>
    <li><strong>Picture-in-Picture WebRTC Interview Room &amp; Fail-Closed Guest Mode (<code>WebRtcScreen</code>):</strong> Lifecycle-safe <strong>CameraX 1.4.0</strong> live preview, front/rear camera switch, mic/video/screen-share toggles, elapsed timer, draggable floating PiP card over the candidate's PDF resume, Live Rubric Scorecard (auto-minting an 8-char single-use onboarding offer code on <em>Hire</em>), and fail-closed Guest Mode deep links that hide internal review panels and reject forged/expired tokens.</li>
    <li><strong>Exclusive Single-Role Profile &amp; Company Portfolio (<code>ProfileScreen</code>):</strong> Single-use onboarding offer-code redemption (<code>NEXA2026</code> in debug seed, atomic replay rejection), strictly one active department role at a time (immediately morphing navigation tabs and dashboard telemetry upon save + logging immutable <code>role_audit_logs</code>), and an internal Company Portfolio with strict <code>https://</code> URL validation.</li>
    <li><strong>Automated PDF Resume Parsing, Requirement Matching &amp; HR Auto-Shortlisting (<code>resumeScreening.ts</code> &amp; <code>ResumeParserEngine</code>):</strong> Authoritative backend parsing via <code>pdf-parse</code> (15-page cap) paired with Android offline <code>PDFBox-Android</code> + <strong>ML Kit Text Recognition</strong> OCR fallback for scanned resumes; deterministic <code>45% Must-Have + 25% Experience + 15% Preferred + 15% Degree</code> rubric with alias normalization, <code>&lt;untrusted_resume_data&gt;</code> prompt-injection isolation, Smart Filter Tabs, color-coded Match Score badges, green matched vs. red missing skill chips, and <strong>Re-Scan Resume</strong> / HR override controls.</li>
    <li><strong>Central Calendar, Deadline Tracker &amp; Automated Advance Reminders (<code>routes/calendar.ts</code>, <code>reminderWorker.ts</code>, <code>CalendarScreen</code>, <code>CalendarReminderWorker</code>):</strong> Unified <code>CalendarEvent</code> backbone (<code>PROJECT_DEADLINE</code>, <code>INTERVIEW</code>, <code>MEETING</code>) backed by PostgreSQL RLS (<code>003_central_calendar.sql</code>) and Room v3; interactive <strong>Kizitonwose Month Grid &amp; Week Agenda</strong> views, live countdown/overdue badges, attendee overlap conflict detection (<code>409</code> unless forced), automatic project-deadline &amp; HR interview auto-sync, Dashboard <em>Upcoming Schedule &amp; Deadlines</em> glance card, 30s backend reminder worker, and Android <strong>WorkManager</strong> OS alerts.</li>
    <li><strong>Department-Scoped Project Tracker, Direct Messaging &amp; Adaptive Multi-Device UI:</strong> Kanban stage progression, RBAC project creation/deletion, department-scoped messaging channels with one-tap WebRTC <strong>Huddle</strong> launch, and Material 3 <code>NavigationSuiteScaffold</code> seamlessly adapting across phones, foldables, and tablets (<code>2560×1600</code> permanent drawer), persisted locally in <strong>Room v3</strong> (7 reactive <code>Flow</code> DAOs).</li>
  </ol>

  <div class="page-break"></div>

  <h2>System Architecture, Database &amp; Security Verification Summary</h2>
  <table class="data">
    <thead>
      <tr><th>Verification Suite</th><th>Scope &amp; Target</th><th>Result</th></tr>
    </thead>
    <tbody>
      <tr><td><strong>Backend Security, Resume &amp; Calendar Tests</strong> (<code>npm.cmd test</code>)</td><td>14 security controls + 20 advanced attack vectors + automated PDF resume screening + Central Calendar RBAC, conflict detection, auto-sync &amp; reminder worker</td><td><span class="badge">16 / 16 PASSED</span></td></tr>
      <tr><td><strong>Android JVM Unit Tests</strong> (<code>testDebugUnitTest</code>)</td><td>Domain models, RBAC capabilities, PBKDF2/CSPRNG crypto, offline <code>ResumeParserEngine</code>, Central Calendar RBAC/conflicts/auto-sync</td><td><span class="badge">7 / 7 PASSED</span></td></tr>
      <tr><td><strong>Android Deployed Compose E2E Suite</strong> (<code>connectedDebugAndroidTest</code>)</td><td>All 8 live UI workflows on <code>Medium_Phone_API_37.0</code> (Overview, Admin OTP, Executive Roster, Multi-Scope Broadcast, HR PDF + Dispatch, WebRTC PiP + Guest Deep Link, Single-Role Offer Code, Projects + DM)</td><td><span class="badge">8 / 8 PASSED</span></td></tr>
      <tr><td><strong>Live ADB Walkthrough &amp; Adaptive Sweep</strong></td><td>All 4 demo personas, portrait (<code>1080×2400</code>) &amp; tablet expanded (<code>2560×1600</code>), fail-closed deep-link screen</td><td><span class="badge">9 / 9 VERIFIED</span></td></tr>
      <tr><td><strong>Secret &amp; APK Hygiene Scan</strong> (<code>node scripts/secret-scan.mjs</code>)</td><td>Full repository source + built debug APK dex/resources scanned for leaked credentials</td><td><span class="badge">0 LEAKS</span></td></tr>
    </tbody>
  </table>

  <h2>Live Deployed Emulator Screenshots</h2>
  <div class="shots-grid">
    <div class="shot-card">${shotOverview ? `<img src="${shotOverview}" />` : ""}<div class="shot-cap">1. Public Overview &amp; AI Sandbox</div></div>
    <div class="shot-card">${shotAdmin ? `<img src="${shotAdmin}" />` : ""}<div class="shot-cap">2. Admin Executive Command</div></div>
    <div class="shot-card">${shotHiring ? `<img src="${shotHiring}" />` : ""}<div class="shot-cap">3. HR Recruitment Pipeline</div></div>
    <div class="shot-card">${shotProfile ? `<img src="${shotProfile}" />` : ""}<div class="shot-cap">4. Single-Role Onboarding Profile</div></div>
    <div class="shot-card">${shotDeepLink ? `<img src="${shotDeepLink}" />` : ""}<div class="shot-cap">5. Fail-Closed Guest Deep Link</div></div>
  </div>
  ${shotTablet ? `<div class="tablet-box"><img src="${shotTablet}" /><div class="shot-cap">6. Adaptive Tablet Expanded Mode (2560×1600) — Automatic Material 3 Permanent NavigationDrawer</div></div>` : ""}

  <h2>Online Resources Used</h2>
  <h3>a) Official Technical References</h3>
  <ul>
    <li>Android Developers — Jetpack Compose &amp; Material 3 Adaptive Layouts: https://developer.android.com/develop/ui/compose/layouts/adaptive</li>
    <li>Android Developers — Room Persistence Library (Flow DAOs &amp; KSP): https://developer.android.com/training/data-storage/room</li>
    <li>Android Developers — CameraX Architecture &amp; Lifecycle Preview: https://developer.android.com/media/camera/camerax</li>
    <li>Android Developers — Android Keystore System (AES-256-GCM AEAD): https://developer.android.com/privacy-and-security/keystore</li>
    <li>Android Developers — Native <code>PdfRenderer</code> API: https://developer.android.com/reference/android/graphics/pdf/PdfRenderer</li>
    <li>PostgreSQL 16 Documentation — Row-Level Security &amp; <code>security_invoker</code> Views: https://www.postgresql.org/docs/16/ddl-rowsecurity.html</li>
    <li>OWASP API Security Top 10 &amp; WebSocket Security Cheat Sheet: https://owasp.org/API-Security/</li>
    <li>Node.js 24 LTS Documentation — Native <code>crypto.argon2</code> &amp; <code>timingSafeEqual</code>: https://nodejs.org/api/crypto.html</li>
  </ul>
  <h3>b) GitHub Repositories &amp; Open-Source Libraries</h3>
  <ul>
    <li>Vico Compose Material 3 Charts: https://github.com/patrykandpatrick/vico</li>
    <li>Coil 3 Image Loading for Jetpack Compose: https://github.com/coil-kt/coil</li>
    <li>Square OkHttp Client: https://github.com/square/okhttp</li>
    <li>Cloudflare Security Audit Skill Reference: https://github.com/cloudflare/security-audit-skill</li>
    <li>Zod Schema Validation: https://github.com/colinhacks/zod</li>
    <li>Project Source Repository: https://github.com/syedkafi-lab/CSE489_Project</li>
  </ul>

  <h2>Future Enhancements</h2>
  <p>The following enhancements can be added to the current system to further expand enterprise production scale:</p>
  <ol>
    <li><strong>LiveKit SFU Production Media Cluster:</strong> Connect <code>WebRtcScreen</code> to a multi-region LiveKit/Mediasoup SFU for multi-panelist 1080p interviews and encrypted session recordings.</li>
    <li><strong>Firebase Cloud Messaging (FCM) Push Alerts:</strong> Deliver real-time background push notifications for urgent project deadlines, client meetings, and live interview queue updates.</li>
    <li><strong>Managed Cloud Object Storage (Cloudflare R2 / AWS S3) with Antivirus Scanning:</strong> Stream verified PDF resumes via short-lived pre-signed URLs with asynchronous ClamAV scanning and vector search indexing.</li>
    <li><strong>FIDO2 Hardware Passkeys &amp; Enterprise OIDC SSO:</strong> Upgrade Admin 6-digit OTP verification to biometric Credential Manager Passkeys and verified OIDC identity providers.</li>
    <li><strong>Zero-Privilege AI Resume Summarization:</strong> Run isolated server-side LLM summarization of verified applicant resumes inside a strict sandbox without exposing internal tools or prompts.</li>
  </ol>

  <div class="footer-note">
    BRAC University • Department of Computer Science and Engineering • CSE 489 Project Report • Sayed Kafi (ID: 23101135)
  </div>
</body>
</html>`;

fs.writeFileSync(tmpHtml, html, "utf8");
execFileSync(
  edgeExe,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-pdf-header-footer",
    `--print-to-pdf=${outPdf}`,
    `file:///${tmpHtml.replace(/\\/g, "/")}`,
  ],
  { stdio: "inherit" }
);
fs.unlinkSync(tmpHtml);
console.log("Generated PDF:", outPdf, fs.statSync(outPdf).size, "bytes");
