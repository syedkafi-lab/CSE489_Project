import crypto from "crypto";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import multer from "multer";
import { AppConfig, loadConfig } from "./config";
import { AuthenticatedRequest, createAuthMiddleware } from "./middleware/auth";
import {
  generateOfferCode,
  generateOtpCode,
  hashPassword,
  sha256,
  signAccessToken,
  signWebRtcMagicToken,
  verifyPassword,
  verifyWebRtcMagicToken,
  verifyWebhookSignature,
} from "./security/crypto";
import { SlidingWindowRateLimiter } from "./security/rateLimiter";
import {
  addPortfolioSchema,
  adminAuthorizeDepartmentsSchema,
  adminOtpRequestSchema,
  adminRegisterSchema,
  aiSandboxSchema,
  containsPrototypePollutionKeys,
  createAnnouncementSchema,
  createBillingOrderSchema,
  createMessageSchema,
  createProjectSchema,
  employeeRegisterSchema,
  evaluateUntrustedPrompt,
  hrShortlistSchema,
  loginSchema,
  MAX_RESUME_BYTES,
  providerWebhookSchema,
  publicApplicationSchema,
  redeemOfferCodeSchema,
  sanitizeTemplateField,
  scheduleInterviewSchema,
  submitScorecardSchema,
  switchDepartmentSchema,
  updateProjectStageSchema,
  validateResumeBuffer,
} from "./security/validators";
import { EmailService } from "./services/emailService";
import { screenResumeBufferForPosition } from "./services/resumeScreening";
import { IsolatedResumeStorage } from "./services/storageService";
import {
  registerCalendarRoutes,
  syncInterviewCalendarEvent,
  syncProjectDeadlineEvent,
} from "./routes/calendar";
import { CONVERSATION_DEPARTMENT_ACL, NexaOpsStore } from "./store/dataStore";
import { PostgresRlsClient } from "./store/postgresClient";
import {
  AnnouncementRecord,
  BillingOrder,
  InterviewRecord,
  JobApplication,
  ProjectRecord,
  StartupDepartment,
  UserRecord,
} from "./types";

export interface NexaOpsAppContext {
  app: express.Express;
  config: AppConfig;
  store: NexaOpsStore;
  rateLimiter: SlidingWindowRateLimiter;
  emailService: EmailService;
  resumeStorage: IsolatedResumeStorage;
  pgClient: PostgresRlsClient;
  setOnRoomRevoked: (cb: (roomId: string) => void) => void;
}

const ALLOWED_ORDER_TRANSITIONS: Record<BillingOrder["status"], BillingOrder["status"][]> = {
  PENDING: ["PAID", "FAILED"],
  PAID: ["REFUNDED"],
  FAILED: [],
  REFUNDED: [],
};

export function createNexaOpsApp(overrides: Partial<AppConfig> = {}): NexaOpsAppContext {
  const config = loadConfig(overrides);
  const store = new NexaOpsStore(config);
  const rateLimiter = new SlidingWindowRateLimiter(config.redisUrl);
  const emailService = new EmailService(config);
  const resumeStorage = new IsolatedResumeStorage(config.resumeStorageDir);
  const pgClient = new PostgresRlsClient(config.databaseUrl);
  let onRoomRevoked: ((roomId: string) => void) | null = null;
  const { requireAuth, requireOnboarded, requireAdmin, requireHrOrAdmin } = createAuthMiddleware(
    config,
    store
  );

  const app = express();
  app.disable("x-powered-by");
  // Vector #11: Trust strictly configured immediate proxy hop count (never `true`)
  app.set("trust proxy", config.trustProxyHops);

  // Vectors #9 (HTTP Request Smuggling) & #10 (Web Cache Poisoning) Defense Middleware
  app.use((req, res, next) => {
    const hasCl = req.headers["content-length"] !== undefined;
    const hasTe = req.headers["transfer-encoding"] !== undefined;
    if (
      (hasCl && hasTe) ||
      Array.isArray(req.headers["content-length"]) ||
      (hasTe && String(req.headers["transfer-encoding"]).toLowerCase().trim() !== "chunked")
    ) {
      res.status(400).json({
        error: "AMBIGUOUS_FRAMING",
        message: "Ambiguous Content-Length / Transfer-Encoding headers rejected.",
      });
      return;
    }

    // Strip unkeyed forwarding headers before any route executes (Vector #10)
    delete req.headers["x-forwarded-host"];
    delete req.headers["x-original-url"];
    delete req.headers["x-rewrite-url"];
    delete req.headers["x-host"];

    // Disable caching on all API responses
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Vary", "Origin, Authorization");
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
        },
      },
      referrerPolicy: { policy: "no-referrer" },
      crossOriginResourcePolicy: { policy: "same-site" },
    })
  );

  app.use(
    cors({
      origin: config.nodeEnv === "production" ? config.allowedOrigins : true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Idempotency-Key",
        "X-NexaOps-Signature",
        "X-NexaOps-Timestamp",
        "X-WebRTC-Token",
      ],
    })
  );

  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf.toString("utf8");
      },
    })
  );

  // Vector #16: Block Prototype Pollution (__proto__, constructor, prototype) in raw JSON & parsed objects
  app.use((req: AuthenticatedRequest, res, next) => {
    const raw = req.rawBody;
    if (
      (typeof raw === "string" && /"(?:__proto__|constructor|prototype)"\s*:/.test(raw)) ||
      containsPrototypePollutionKeys(req.body)
    ) {
      res.status(400).json({
        error: "PROTOTYPE_POLLUTION_BLOCKED",
        message: "Forbidden object prototype keys detected in request payload.",
      });
      return;
    }
    next();
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_RESUME_BYTES, files: 1, fields: 10 },
  });

  function clientIp(req: Request): string {
    return req.ip || req.socket.remoteAddress || "unknown";
  }

  function isAnnouncementVisibleToUser(
    ann: AnnouncementRecord,
    user: { sub: string; systemRole: string; activeDepartment: StartupDepartment; isOnboarded: boolean }
  ): boolean {
    if (user.systemRole === "ADMIN") return true;
    if (!user.isOnboarded || user.activeDepartment === "UNASSIGNED") return false;
    if (ann.scope === "GLOBAL") return true;
    if (ann.scope === "DEPARTMENT") return ann.targetDepartment === user.activeDepartment;
    if (ann.scope === "PROJECT_TEAM" && ann.targetProjectId) {
      const proj = store.projects.get(ann.targetProjectId);
      if (!proj) return false;
      return proj.ownerId === user.sub || proj.memberIds.includes(user.sub);
    }
    return false;
  }

  function canAccessProject(
    proj: ProjectRecord,
    principal: { sub: string; systemRole: string; activeDepartment: StartupDepartment; isOnboarded: boolean }
  ): boolean {
    if (principal.systemRole === "ADMIN") return true;
    if (!principal.isOnboarded || principal.activeDepartment === "UNASSIGNED") return false;
    return (
      proj.department === principal.activeDepartment ||
      proj.ownerId === principal.sub ||
      proj.memberIds.includes(principal.sub)
    );
  }

  // --------------------------------------------------------------------------
  // Health Check ([B-06]: honest runtime storage mode reporting)
  // --------------------------------------------------------------------------
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "nexaops-api",
      storageMode: "in-memory-transactional",
      postgresDsnConfigured: pgClient.isConfigured,
      timestamp: new Date().toISOString(),
    });
  });

  // --------------------------------------------------------------------------
  // PUBLIC ROUTES — Company Overview, Curated Showcase, Careers Portal, AI Sandbox
  // --------------------------------------------------------------------------
  app.get("/api/public/overview", (_req, res) => {
    // [B-03]: Strictly expose ONLY explicitly public showcase projects (never internal department projects)
    const publicProjects = [...store.projects.values()]
      .filter((p) => p.isPublic)
      .map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        description: p.description,
        department: p.department,
        status: p.status,
        progress: p.progress,
        tags: p.tags,
      }));
    const openPositions = [...store.positions.values()].filter((pos) => pos.isOpen);
    res.json({
      company: {
        name: "NexaOps AI",
        tagline: "Autonomous Reasoning Models & Enterprise AI Operations",
        mission:
          "Building verifiable, low-latency foundation models and deterministic agent infrastructure for safety-critical enterprises.",
        metrics: {
          activeModelsShipped: 4,
          p99InferenceLatencyMs: 118,
          openPositionsCount: openPositions.length,
          researchPapersPublished: 14,
        },
      },
      publicProjects,
      openPositions,
    });
  });

  app.post("/api/ai/sandbox", async (req, res) => {
    const rl = await rateLimiter.consume(`sandbox:${clientIp(req)}`, 20, 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many sandbox requests." });
      return;
    }
    const parsed = aiSandboxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    const check = evaluateUntrustedPrompt(parsed.data.prompt);
    if (check.injectionDetected) {
      res.status(200).json({
        pillar: parsed.data.pillar,
        injectionBlocked: true,
        response:
          "Security Guardrail Active: Input was isolated as untrusted data. Instruction overrides, prompt disclosure, and privilege actions are deterministically blocked.",
        tokensGenerated: 24,
        latencyMs: 38,
      });
      return;
    }
    const pillarResponses: Record<string, string> = {
      FOUNDATION_MODELS:
        "Nexa-3 Sparse MoE (70B active 14B) routes technical queries across 8 expert heads with deterministic citation verification.",
      MULTIMODAL_INFERENCE:
        "Speculative draft verification achieves 3.9x token throughput at 118ms P99 TTFT on multi-region H100 inference pods.",
      ENTERPRISE_AGENTS:
        "NexaOps Agent SDK isolates untrusted text from tool invocations and enforces server-side RBAC + PostgreSQL RLS before every state change.",
    };
    res.status(200).json({
      pillar: parsed.data.pillar,
      injectionBlocked: false,
      isolatedInputPreview: check.sanitized.slice(0, 120),
      response: pillarResponses[parsed.data.pillar],
      tokensGenerated: 42,
      latencyMs: 84,
    });
  });

  const handlePublicApplicationUpload = async (req: Request, res: Response, forcedPositionId?: string) => {
    const bodyWithPos = forcedPositionId ? { ...req.body, positionId: forcedPositionId } : req.body;
    const parsed = publicApplicationSchema.safeParse(bodyWithPos);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    const position = store.positions.get(parsed.data.positionId);
    if (!position || !position.isOpen) {
      res.status(404).json({ error: "POSITION_NOT_FOUND", message: "Open position not found." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "RESUME_REQUIRED", message: "A PDF or DOCX resume file is required." });
      return;
    }
    const fileCheck = validateResumeBuffer(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype
    );
    if (!fileCheck.ok) {
      res.status(fileCheck.status).json({ error: "INVALID_RESUME_FILE", message: fileCheck.error });
      return;
    }

    const storageKey = resumeStorage.save(req.file.buffer, fileCheck.meta.extension);
    const screening = await screenResumeBufferForPosition(req.file.buffer, parsed.data.coverNote, position);
    const derivedStatus = screening.autoShortlisted
      ? "SHORTLISTED"
      : screening.screeningTier === "HR_REVIEW"
      ? "HR_SCREENING"
      : "APPLIED";

    const application: JobApplication = {
      id: `app-${crypto.randomUUID().slice(0, 8)}`,
      positionId: position.id,
      positionTitle: position.title,
      department: position.department,
      applicantName: sanitizeTemplateField(parsed.data.applicantName),
      applicantEmail: parsed.data.applicantEmail.toLowerCase(),
      portfolioUrl: parsed.data.portfolioUrl,
      coverNote: sanitizeTemplateField(parsed.data.coverNote),
      resumeStorageKey: storageKey,
      resumeOriginalName: fileCheck.meta.safeOriginalName,
      resumeMimeType: fileCheck.meta.mimeType,
      resumeSizeBytes: req.file.buffer.length,
      status: derivedStatus,
      hrShortlisted: screening.autoShortlisted,
      hrNotes: screening.autoShortlisted
        ? `Auto-shortlisted by deterministic resume screener (${screening.matchScore}%).`
        : screening.missingMustHaves.length > 0
        ? `Missing must-have skills: ${screening.missingMustHaves.join(", ")}`
        : "",
      parsedSummary: screening.parsedSummary,
      extractedSkills: screening.extractedSkills,
      extractedYearsExp: screening.extractedYearsExp,
      extractedDegree: screening.extractedDegree,
      matchScore: screening.matchScore,
      matchedMustHaves: screening.matchedMustHaves,
      missingMustHaves: screening.missingMustHaves,
      screeningTier: screening.screeningTier,
      promptInjectionFlagged: screening.promptInjectionFlagged,
      offerCodeHash: null,
      offerCodeExpiresAt: null,
      offerCodeAttempts: 0,
      offerCodeUsedAt: null,
      offerCodeTargetDepartment: null,
      createdAt: new Date().toISOString(),
    };

    store.applications.set(application.id, application);
    res.status(201).json({
      applicationId: application.id,
      positionTitle: application.positionTitle,
      department: application.department,
      status: application.status,
      screeningTier: application.screeningTier,
      matchScore: application.matchScore,
      hrShortlisted: application.hrShortlisted,
      extractedSkills: application.extractedSkills,
      extractedYearsExp: application.extractedYearsExp,
      extractedDegree: application.extractedDegree,
      matchedMustHaves: application.matchedMustHaves,
      missingMustHaves: application.missingMustHaves,
      promptInjectionFlagged: application.promptInjectionFlagged,
      resumeFileName: application.resumeOriginalName,
      submittedAt: application.createdAt,
    });
  };

  const rateLimitedUploadMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    const rl = await rateLimiter.consume(`apply:${clientIp(req)}`, 10, 15 * 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many application submissions." });
      return;
    }
    upload.single("resume")(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({ error: "FILE_TOO_LARGE", message: "Resume exceeds 10 MB limit." });
          return;
        }
        res.status(400).json({ error: "UPLOAD_ERROR", message: "Invalid multipart file upload." });
        return;
      }
      next();
    });
  };

  /**
   * [B-07]: Rate-limit BEFORE Multer memory buffering so rate-limited clients cannot allocate 10 MB RAM.
   */
  app.post("/api/public/applications", rateLimitedUploadMiddleware, async (req, res) => {
    await handlePublicApplicationUpload(req, res);
  });

  app.post("/api/public/positions/:positionId/apply", rateLimitedUploadMiddleware, async (req, res) => {
    await handlePublicApplicationUpload(req, res, String(req.params.positionId));
  });

  // --------------------------------------------------------------------------
  // AUTHENTICATION — Dual-Tier RBAC, Zero-Trust Admin OTP, Logout Revocation
  // --------------------------------------------------------------------------
  app.post("/api/auth/register", async (req, res) => {
    const rl = await rateLimiter.consume(`reg-ip:${clientIp(req)}`, 10, 10 * 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many registration attempts." });
      return;
    }

    const parsed = employeeRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "INVALID_PAYLOAD",
        message: "Only fullName, email, and password are accepted.",
        details: parsed.error.flatten(),
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    if (email.endsWith(config.adminEmailDomain)) {
      res.status(403).json({
        error: "ADMIN_DOMAIN_RESTRICTED",
        message: "Admin-domain emails must register via the verified Admin OTP portal.",
      });
      return;
    }
    if (store.findUserByEmail(email)) {
      res.status(409).json({ error: "EMAIL_EXISTS", message: "An account with this email already exists." });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const user: UserRecord = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      fullName: parsed.data.fullName,
      email,
      passwordHash,
      systemRole: "EMPLOYEE",
      activeDepartment: "UNASSIGNED",
      authorizedDepartments: [],
      positionTitle: "Onboarding Candidate",
      portfolio: [],
      isOnboarded: false,
      status: "ACTIVE",
      createdAt: new Date().toISOString(),
    };
    store.users.set(user.id, user);

    const token = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        systemRole: user.systemRole,
        activeDepartment: user.activeDepartment,
        isOnboarded: user.isOnboarded,
      },
      config.jwtPrivateKeyPem
    );
    res.status(201).json({ accessToken: token, user: store.toPublicUser(user) });
  });

  /**
   * [B-07] & [B-09]: Dual per-IP + per-email rate limiting, 60s resend cooldown protecting
   * active OTPs from DoS overwrite, and uniform response preventing allowlist enumeration.
   */
  app.post("/api/auth/admin/request-otp", async (req, res) => {
    const parsed = adminOtpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const ipRl = await rateLimiter.consume(`otp-ip:${clientIp(req)}`, 10, 10 * 60_000);
    const emailRl = await rateLimiter.consume(`otp-email:${sha256(email)}`, 5, 10 * 60_000);
    if (!ipRl.allowed || !emailRl.allowed) {
      res.setHeader("Retry-After", String(Math.max(ipRl.retryAfterSeconds, emailRl.retryAfterSeconds)));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many OTP requests. Retry later." });
      return;
    }

    // Uniform 200 response for non-allowlisted emails (no oracle & no email dispatched!)
    if (!store.isAllowlistedAdminEmail(email)) {
      res.status(200).json({
        challengeSent: true,
        expiresInSeconds: 600,
        maxAttempts: 5,
      });
      return;
    }

    const emailHash = sha256(email);
    const key = `${emailHash}:${parsed.data.purpose}`;
    const existing = store.otpChallenges.get(key);
    const now = Date.now();
    // 60-second cooldown prevents unauthenticated actors from overwriting an active admin login OTP
    if (
      existing &&
      existing.consumedAt === null &&
      now < existing.expiresAt &&
      now - existing.createdAtMs < 60_000
    ) {
      res.status(200).json({
        challengeSent: true,
        expiresInSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
        maxAttempts: 5,
      });
      return;
    }

    const otpCode = generateOtpCode();
    store.otpChallenges.set(key, {
      id: crypto.randomUUID(),
      emailHash,
      purpose: parsed.data.purpose,
      codeHash: sha256(otpCode),
      createdAtMs: now,
      expiresAt: now + 10 * 60_000,
      attempts: 0,
      consumedAt: null,
    });

    await emailService.sendAdminOtp(email, otpCode, parsed.data.purpose);
    res.status(200).json({
      challengeSent: true,
      expiresInSeconds: 600,
      maxAttempts: 5,
    });
  });

  async function verifyAdminOtpAtomic(
    email: string,
    purpose: "ADMIN_LOGIN" | "ADMIN_REGISTER",
    otpCode: string
  ): Promise<{ ok: true } | { ok: false; status: number; error: string; message: string }> {
    const emailHash = sha256(email.toLowerCase());
    const key = `${emailHash}:${purpose}`;
    return store.withLock(`otp:${key}`, () => {
      const challenge = store.otpChallenges.get(key);
      if (!challenge || challenge.consumedAt !== null) {
        return {
          ok: false,
          status: 401,
          error: "OTP_INVALID",
          message: "No active OTP challenge found. Request a new code.",
        };
      }
      if (Date.now() > challenge.expiresAt) {
        store.otpChallenges.delete(key);
        return { ok: false, status: 401, error: "OTP_EXPIRED", message: "OTP challenge expired." };
      }
      if (challenge.attempts >= 5) {
        store.otpChallenges.delete(key);
        return {
          ok: false,
          status: 429,
          error: "OTP_LOCKED",
          message: "OTP invalidated after maximum failed attempts.",
        };
      }

      const providedBuf = Buffer.from(sha256(otpCode), "hex");
      const expectedBuf = Buffer.from(challenge.codeHash, "hex");
      if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        challenge.attempts += 1;
        if (challenge.attempts >= 5) {
          store.otpChallenges.delete(key);
          return {
            ok: false,
            status: 429,
            error: "OTP_LOCKED",
            message: "OTP invalidated after 5 failed attempts.",
          };
        }
        return {
          ok: false,
          status: 401,
          error: "OTP_MISMATCH",
          message: `Invalid OTP code (${5 - challenge.attempts} attempts remaining).`,
        };
      }

      challenge.consumedAt = Date.now();
      return { ok: true };
    });
  }

  app.post("/api/auth/admin/register", async (req, res) => {
    const parsed = adminRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const ipRl = await rateLimiter.consume(`admreg-ip:${clientIp(req)}`, 10, 10 * 60_000);
    const emailRl = await rateLimiter.consume(`admreg-em:${sha256(email)}`, 5, 10 * 60_000);
    if (!ipRl.allowed || !emailRl.allowed) {
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many admin registration attempts." });
      return;
    }

    if (!store.isAllowlistedAdminEmail(email)) {
      res.status(403).json({
        error: "ADMIN_ALLOWLIST_REQUIRED",
        message: "Only allowlisted company admin emails can register as Admin.",
      });
      return;
    }
    if (store.findUserByEmail(email)) {
      res.status(409).json({ error: "EMAIL_EXISTS", message: "Admin account already exists." });
      return;
    }

    const otpResult = await verifyAdminOtpAtomic(email, "ADMIN_REGISTER", parsed.data.otpCode);
    if (!otpResult.ok) {
      res.status(otpResult.status).json({ error: otpResult.error, message: otpResult.message });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const user: UserRecord = {
      id: `usr-adm-${crypto.randomUUID().slice(0, 6)}`,
      fullName: parsed.data.fullName,
      email,
      passwordHash,
      systemRole: "ADMIN",
      activeDepartment: "AI_RESEARCH",
      authorizedDepartments: ["AI_RESEARCH", "MLOPS_INFRA", "PRODUCT_ENG", "HUMAN_RESOURCES"],
      positionTitle: "Executive Administrator",
      portfolio: [],
      isOnboarded: true,
      status: "ACTIVE",
      createdAt: new Date().toISOString(),
    };
    store.users.set(user.id, user);

    const token = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        systemRole: user.systemRole,
        activeDepartment: user.activeDepartment,
        isOnboarded: user.isOnboarded,
      },
      config.jwtPrivateKeyPem
    );
    res.status(201).json({ accessToken: token, user: store.toPublicUser(user) });
  });

  app.post("/api/auth/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const ipRl = await rateLimiter.consume(`login-ip:${clientIp(req)}`, 30, 10 * 60_000);
    const emailRl = await rateLimiter.consume(`login-em:${sha256(email)}`, 15, 10 * 60_000);
    if (!ipRl.allowed || !emailRl.allowed) {
      res.setHeader("Retry-After", String(Math.max(ipRl.retryAfterSeconds, emailRl.retryAfterSeconds)));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many login attempts." });
      return;
    }

    const user = store.findUserByEmail(email);
    if (!user || user.status !== "ACTIVE" || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      res.status(401).json({ error: "INVALID_CREDENTIALS", message: "Invalid email or password." });
      return;
    }

    if (user.systemRole === "ADMIN") {
      if (!store.isAllowlistedAdminEmail(user.email)) {
        res.status(403).json({ error: "ADMIN_ALLOWLIST_REQUIRED", message: "Admin account not allowlisted." });
        return;
      }
      if (!parsed.data.otpCode) {
        res.status(401).json({
          error: "MFA_OTP_REQUIRED",
          message: "Admin login requires a verified 6-digit OTP code.",
        });
        return;
      }
      const otpResult = await verifyAdminOtpAtomic(user.email, "ADMIN_LOGIN", parsed.data.otpCode);
      if (!otpResult.ok) {
        res.status(otpResult.status).json({ error: otpResult.error, message: otpResult.message });
        return;
      }
    }

    const token = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        systemRole: user.systemRole,
        activeDepartment: user.activeDepartment,
        isOnboarded: user.isOnboarded,
      },
      config.jwtPrivateKeyPem
    );
    res.status(200).json({ accessToken: token, user: store.toPublicUser(user) });
  });

  /** [B-11]: Revokes the active JWT jti immediately on sign-out. */
  app.post("/api/auth/logout", requireAuth, (req: AuthenticatedRequest, res) => {
    store.revokedJtis.add(req.principal!.jti);
    res.status(200).json({ loggedOut: true });
  });

  // --------------------------------------------------------------------------
  // PROFILE & EXCLUSIVE SINGLE-ROLE SWITCHER ([B-02], [B-05], [B-10])
  // --------------------------------------------------------------------------
  app.get("/api/profile/me", requireAuth, (req: AuthenticatedRequest, res) => {
    const user = store.users.get(req.principal!.sub)!;
    const myAuditLogs = store.roleAuditLogs.filter((l) => l.userId === user.id);
    res.json({ user: store.toPublicUser(user), roleAuditLogs: myAuditLogs });
  });

  app.post("/api/profile/portfolio", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const parsed = addPortfolioSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    const user = store.users.get(req.principal!.sub)!;
    const artifact = {
      id: `art-${crypto.randomUUID().slice(0, 8)}`,
      ...parsed.data,
    };
    user.portfolio.unshift(artifact);
    res.status(201).json({ artifact, portfolio: user.portfolio });
  });

  /** [B-05] & [B-10]: Strict OFFERED-status offer redemption, multi-offer safe, body-hashed idempotency, fresh JWT. */
  app.post("/api/profile/redeem-offer", requireAuth, async (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const rl = await rateLimiter.consume(`offer:${principal.sub}`, 5, 10 * 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many offer-code attempts." });
      return;
    }

    const parsed = redeemOfferCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const idemHeader = req.header("Idempotency-Key")?.trim();
    const requestHash = sha256(JSON.stringify(parsed.data));

    const outcome = await store.withLock(`redeem-offer:${principal.email}`, () => {
      if (idemHeader) {
        const cached = store.idempotencyKeys.get(`redeem:${principal.sub}:${idemHeader}`);
        if (cached) {
          if (cached.requestHash !== requestHash) {
            return {
              status: 409,
              body: { error: "IDEMPOTENCY_KEY_CONFLICT", message: "Idempotency-Key reused with different payload." },
            };
          }
          const user = store.users.get(principal.sub)!;
          const freshToken = signAccessToken(
            {
              sub: user.id,
              email: user.email,
              systemRole: user.systemRole,
              activeDepartment: user.activeDepartment,
              isOnboarded: user.isOnboarded,
            },
            config.jwtPrivateKeyPem
          );
          return { status: cached.statusCode, body: { ...(cached.body as object), accessToken: freshToken } };
        }
      }

      const user = store.users.get(principal.sub)!;
      const now = Date.now();
      const myOffers = [...store.applications.values()].filter(
        (a) => a.applicantEmail.toLowerCase() === user.email.toLowerCase() && a.offerCodeHash !== null
      );
      if (myOffers.length === 0) {
        return {
          status: 404,
          body: { error: "NO_OFFER_FOUND", message: "No active onboarding offer code exists for your email." },
        };
      }

      // [B-05]: Only applications actively in OFFERED state, unused, unexpired, and unlocked are redeemable
      const eligible = myOffers.filter(
        (a) =>
          a.status === "OFFERED" &&
          a.offerCodeUsedAt === null &&
          (!a.offerCodeExpiresAt || now <= a.offerCodeExpiresAt) &&
          a.offerCodeAttempts < 5
      );
      if (eligible.length === 0) {
        const alreadyUsed = myOffers.some((a) => a.offerCodeUsedAt !== null);
        return {
          status: alreadyUsed ? 409 : 410,
          body: {
            error: alreadyUsed ? "OFFER_ALREADY_REDEEMED" : "OFFER_UNAVAILABLE",
            message: alreadyUsed
              ? "Onboarding offer code was already redeemed."
              : "No active, valid OFFERED onboarding code is available.",
          },
        };
      }

      const normalizedCode = parsed.data.offerCode.trim().toUpperCase();
      const providedHashBuf = Buffer.from(sha256(normalizedCode), "hex");

      const matched = eligible.find((a) => {
        const expectedBuf = Buffer.from(a.offerCodeHash!, "hex");
        return expectedBuf.length === providedHashBuf.length && crypto.timingSafeEqual(providedHashBuf, expectedBuf);
      });

      if (!matched) {
        for (const appOffer of eligible) {
          appOffer.offerCodeAttempts += 1;
        }
        const minLeft = Math.min(...eligible.map((a) => Math.max(0, 5 - a.offerCodeAttempts)));
        return {
          status: minLeft === 0 ? 429 : 401,
          body: {
            error: minLeft === 0 ? "OFFER_LOCKED" : "INVALID_OFFER_CODE",
            message: `Invalid offer code (${minLeft} attempts left).`,
          },
        };
      }

      const previousDept = user.activeDepartment;
      const assignedDept = matched.offerCodeTargetDepartment ?? matched.department;
      matched.offerCodeUsedAt = now;
      matched.status = "HIRED";
      user.isOnboarded = true;
      user.activeDepartment = assignedDept;
      if (!user.authorizedDepartments.includes(assignedDept)) {
        user.authorizedDepartments.push(assignedDept);
      }
      user.positionTitle = parsed.data.positionTitle ?? matched.positionTitle;

      store.roleAuditLogs.unshift({
        id: crypto.randomUUID(),
        userId: user.id,
        userName: user.fullName,
        previousDepartment: previousDept,
        newDepartment: assignedDept,
        reason: "onboarding_offer_redeemed",
        changedAt: new Date().toISOString(),
      });

      const refreshedToken = signAccessToken(
        {
          sub: user.id,
          email: user.email,
          systemRole: user.systemRole,
          activeDepartment: user.activeDepartment,
          isOnboarded: user.isOnboarded,
        },
        config.jwtPrivateKeyPem
      );

      const cacheableBody = {
        onboarded: true,
        user: store.toPublicUser(user),
      };

      if (idemHeader) {
        store.idempotencyKeys.set(`redeem:${principal.sub}:${idemHeader}`, {
          key: idemHeader,
          userId: principal.sub,
          endpoint: "/api/profile/redeem-offer",
          requestHash,
          statusCode: 200,
          body: cacheableBody,
        });
      }
      return { status: 200, body: { ...cacheableBody, accessToken: refreshedToken } };
    });

    res.status(outcome.status).json(outcome.body);
  });

  /**
   * [B-02]: Enforces single-active-department switching strictly within Admin-authorized departments,
   * preventing employees from self-escalating into HUMAN_RESOURCES or unauthorized teams.
   */
  app.put("/api/profile/department", requireAuth, async (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const parsed = switchDepartmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const idemHeader = req.header("Idempotency-Key")?.trim();
    const requestHash = sha256(JSON.stringify(parsed.data));

    const outcome = await store.withLock(`dept-switch:${principal.sub}`, () => {
      if (idemHeader) {
        const cached = store.idempotencyKeys.get(`dept:${principal.sub}:${idemHeader}`);
        if (cached) {
          if (cached.requestHash !== requestHash) {
            return {
              status: 409,
              body: { error: "IDEMPOTENCY_KEY_CONFLICT", message: "Idempotency-Key reused with different payload." },
            };
          }
          const user = store.users.get(principal.sub)!;
          const freshToken = signAccessToken(
            {
              sub: user.id,
              email: user.email,
              systemRole: user.systemRole,
              activeDepartment: user.activeDepartment,
              isOnboarded: user.isOnboarded,
            },
            config.jwtPrivateKeyPem
          );
          return { status: cached.statusCode, body: { ...(cached.body as object), accessToken: freshToken } };
        }
      }

      const user = store.users.get(principal.sub)!;
      if (user.systemRole !== "ADMIN" && !user.isOnboarded) {
        return {
          status: 403,
          body: {
            error: "ONBOARDING_REQUIRED",
            message: "Verify your onboarding offer code before assigning an active department role.",
          },
        };
      }
      if (
        user.systemRole !== "ADMIN" &&
        !user.authorizedDepartments.includes(parsed.data.activeDepartment)
      ) {
        return {
          status: 403,
          body: {
            error: "DEPARTMENT_NOT_AUTHORIZED",
            message: "Switching into this department requires Admin authorization.",
          },
        };
      }

      const previousDept = user.activeDepartment;
      user.activeDepartment = parsed.data.activeDepartment;
      if (parsed.data.positionTitle) {
        user.positionTitle = parsed.data.positionTitle;
      }

      if (previousDept !== user.activeDepartment) {
        store.roleAuditLogs.unshift({
          id: crypto.randomUUID(),
          userId: user.id,
          userName: user.fullName,
          previousDepartment: previousDept,
          newDepartment: user.activeDepartment,
          reason: "profile_single_role_switch",
          changedAt: new Date().toISOString(),
        });
      }

      const refreshedToken = signAccessToken(
        {
          sub: user.id,
          email: user.email,
          systemRole: user.systemRole,
          activeDepartment: user.activeDepartment,
          isOnboarded: user.isOnboarded,
        },
        config.jwtPrivateKeyPem
      );

      const cacheableBody = { user: store.toPublicUser(user) };
      if (idemHeader) {
        store.idempotencyKeys.set(`dept:${principal.sub}:${idemHeader}`, {
          key: idemHeader,
          userId: principal.sub,
          endpoint: "/api/profile/department",
          requestHash,
          statusCode: 200,
          body: cacheableBody,
        });
      }
      return { status: 200, body: { ...cacheableBody, accessToken: refreshedToken } };
    });

    res.status(outcome.status).json(outcome.body);
  });

  // --------------------------------------------------------------------------
  // ADMIN EXECUTIVE TELEMETRY & DEPARTMENT AUTHORIZATION
  // --------------------------------------------------------------------------
  app.get("/api/admin/telemetry", requireAuth, requireAdmin, (_req, res) => {
    const departments = store.getDepartmentTelemetry();
    const totalEmployees = [...store.users.values()].filter((u) => u.status === "ACTIVE").length;
    const totalApplications = store.applications.size;
    const hrShortlistedCount = [...store.applications.values()].filter((a) => a.hrShortlisted).length;
    res.json({
      totalActiveHeadcount: totalEmployees,
      totalApplications,
      hrShortlistedCount,
      departments,
      roleAuditLogs: store.roleAuditLogs.slice(0, 50),
    });
  });

  app.get("/api/admin/users/:userId", requireAuth, requireAdmin, (req, res) => {
    const user = store.users.get(String(req.params.userId));
    if (!user) {
      res.status(404).json({ error: "USER_NOT_FOUND", message: "Employee not found." });
      return;
    }
    const assignedProjects = [...store.projects.values()].filter(
      (p) => p.ownerId === user.id || p.memberIds.includes(user.id)
    );
    res.json({ user: store.toPublicUser(user), assignedProjects });
  });

  /** [B-02]: Admin explicitly authorizes which departments an employee may switch between. */
  app.put("/api/admin/users/:userId/authorized-departments", requireAuth, requireAdmin, (req, res) => {
    const user = store.users.get(String(req.params.userId));
    if (!user) {
      res.status(404).json({ error: "USER_NOT_FOUND", message: "Employee not found." });
      return;
    }
    const parsed = adminAuthorizeDepartmentsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    user.authorizedDepartments = [...new Set(parsed.data.authorizedDepartments)];
    res.json({ user: store.toPublicUser(user) });
  });

  // --------------------------------------------------------------------------
  // HR & ADMIN HIRING PIPELINE, RESUME SERVING & WEBRTC DISPATCH
  // --------------------------------------------------------------------------
  app.get("/api/hr/applications", requireAuth, requireHrOrAdmin, (req, res) => {
    const shortlistedOnly = req.query.shortlistedOnly === "true";
    const deptFilter = typeof req.query.department === "string" ? req.query.department : undefined;
    const tierFilter = typeof req.query.tier === "string" ? req.query.tier : undefined;
    const minScore = typeof req.query.minScore === "string" ? Number(req.query.minScore) : NaN;
    const allApps = [...store.applications.values()];

    const countsByPosition: Record<string, { total: number; shortlisted: number }> = {};
    for (const pos of store.positions.values()) {
      countsByPosition[pos.id] = { total: 0, shortlisted: 0 };
    }
    for (const appItem of allApps) {
      const bucket = countsByPosition[appItem.positionId] ?? { total: 0, shortlisted: 0 };
      bucket.total += 1;
      if (appItem.hrShortlisted) bucket.shortlisted += 1;
      countsByPosition[appItem.positionId] = bucket;
    }

    const filtered = allApps
      .filter((a) => !shortlistedOnly || a.hrShortlisted)
      .filter((a) => !deptFilter || deptFilter === "ALL" || a.department === deptFilter)
      .filter((a) => !tierFilter || tierFilter === "ALL" || a.screeningTier === tierFilter)
      .filter((a) => Number.isNaN(minScore) || a.matchScore >= minScore)
      .sort((a, b) => b.matchScore - a.matchScore)
      .map((a) => ({
        id: a.id,
        positionId: a.positionId,
        positionTitle: a.positionTitle,
        department: a.department,
        applicantName: a.applicantName,
        applicantEmail: a.applicantEmail,
        portfolioUrl: a.portfolioUrl,
        coverNote: a.coverNote,
        resumeOriginalName: a.resumeOriginalName,
        resumeMimeType: a.resumeMimeType,
        resumeSizeBytes: a.resumeSizeBytes,
        status: a.status,
        hrShortlisted: a.hrShortlisted,
        hrNotes: a.hrNotes,
        parsedSummary: a.parsedSummary,
        extractedSkills: a.extractedSkills,
        extractedYearsExp: a.extractedYearsExp,
        extractedDegree: a.extractedDegree,
        matchScore: a.matchScore,
        matchedMustHaves: a.matchedMustHaves,
        missingMustHaves: a.missingMustHaves,
        screeningTier: a.screeningTier,
        promptInjectionFlagged: a.promptInjectionFlagged,
        offerIssued: a.offerCodeHash !== null,
        createdAt: a.createdAt,
      }));

    res.json({
      totalApplications: allApps.length,
      shortlistedCount: allApps.filter((a) => a.hrShortlisted).length,
      autoShortlistedCount: allApps.filter((a) => a.screeningTier === "AUTO_SHORTLISTED").length,
      countsByPosition,
      applications: filtered,
    });
  });

  app.post("/api/hr/applications/:applicationId/reparse", requireAuth, requireHrOrAdmin, async (req, res) => {
    const appItem = store.applications.get(String(req.params.applicationId));
    if (!appItem) {
      res.status(404).json({ error: "APPLICATION_NOT_FOUND", message: "Application not found." });
      return;
    }
    const position = store.positions.get(appItem.positionId);
    if (!position) {
      res.status(404).json({ error: "POSITION_NOT_FOUND", message: "Linked position not found." });
      return;
    }
    let bytes: Buffer = Buffer.alloc(0);
    try {
      bytes = resumeStorage.read(appItem.resumeStorageKey) ?? Buffer.alloc(0);
    } catch {
      bytes = Buffer.alloc(0);
    }
    const screening = await screenResumeBufferForPosition(bytes, appItem.coverNote, position);
    appItem.parsedSummary = screening.parsedSummary;
    appItem.extractedSkills = screening.extractedSkills;
    appItem.extractedYearsExp = screening.extractedYearsExp;
    appItem.extractedDegree = screening.extractedDegree;
    appItem.matchScore = screening.matchScore;
    appItem.matchedMustHaves = screening.matchedMustHaves;
    appItem.missingMustHaves = screening.missingMustHaves;
    appItem.screeningTier = screening.screeningTier;
    appItem.promptInjectionFlagged = screening.promptInjectionFlagged;
    if (screening.autoShortlisted && appItem.status !== "HIRED" && appItem.status !== "REJECTED") {
      appItem.hrShortlisted = true;
      if (appItem.status === "APPLIED" || appItem.status === "HR_SCREENING") {
        appItem.status = "SHORTLISTED";
      }
    }
    res.json({
      id: appItem.id,
      matchScore: appItem.matchScore,
      screeningTier: appItem.screeningTier,
      hrShortlisted: appItem.hrShortlisted,
      extractedSkills: appItem.extractedSkills,
      extractedYearsExp: appItem.extractedYearsExp,
      extractedDegree: appItem.extractedDegree,
      matchedMustHaves: appItem.matchedMustHaves,
      missingMustHaves: appItem.missingMustHaves,
      parsedSummary: appItem.parsedSummary,
      promptInjectionFlagged: appItem.promptInjectionFlagged,
    });
  });

  /** [B-05]: State-machine guarded shortlist endpoint preserving existing hrNotes when omitted. */
  app.patch("/api/hr/applications/:applicationId/shortlist", requireAuth, requireHrOrAdmin, (req, res) => {
    const appItem = store.applications.get(String(req.params.applicationId));
    if (!appItem) {
      res.status(404).json({ error: "APPLICATION_NOT_FOUND", message: "Application not found." });
      return;
    }
    if (appItem.status === "HIRED") {
      res.status(409).json({ error: "TERMINAL_STATE", message: "Cannot modify a HIRED application." });
      return;
    }
    const parsed = hrShortlistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    appItem.hrShortlisted = parsed.data.hrShortlisted;
    if (parsed.data.hrNotes !== undefined) {
      appItem.hrNotes = parsed.data.hrNotes;
    }
    if (parsed.data.status) {
      appItem.status = parsed.data.status;
      if (parsed.data.status === "REJECTED") {
        appItem.offerCodeHash = null;
        appItem.offerCodeExpiresAt = null;
      }
    } else if (parsed.data.hrShortlisted && (appItem.status === "APPLIED" || appItem.status === "HR_SCREENING")) {
      appItem.status = "SHORTLISTED";
    }

    res.json({
      id: appItem.id,
      status: appItem.status,
      hrShortlisted: appItem.hrShortlisted,
      hrNotes: appItem.hrNotes,
    });
  });

  app.get("/api/hr/applications/:applicationId/resume", requireAuth, requireHrOrAdmin, (req, res) => {
    const appItem = store.applications.get(String(req.params.applicationId));
    if (!appItem) {
      res.status(404).json({ error: "APPLICATION_NOT_FOUND", message: "Application not found." });
      return;
    }
    let bytes: Buffer | null = null;
    try {
      bytes = resumeStorage.read(appItem.resumeStorageKey);
    } catch {
      res.status(404).json({ error: "RESUME_NOT_FOUND", message: "Stored resume artifact unavailable." });
      return;
    }
    if (!bytes) {
      res.status(404).json({ error: "RESUME_NOT_FOUND", message: "Stored resume artifact unavailable." });
      return;
    }

    const safeFileName = appItem.resumeOriginalName.replace(/["\\\r\n]/g, "_");
    res.setHeader("Content-Type", appItem.resumeMimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(bytes);
  });

  app.post("/api/hr/applications/:applicationId/ai-summary", requireAuth, requireHrOrAdmin, (req, res) => {
    const appItem = store.applications.get(String(req.params.applicationId));
    if (!appItem) {
      res.status(404).json({ error: "APPLICATION_NOT_FOUND", message: "Application not found." });
      return;
    }
    const analysis = evaluateUntrustedPrompt(`${appItem.applicantName} | ${appItem.coverNote}`);
    res.json({
      applicationId: appItem.id,
      untrustedDataIsolated: true,
      injectionAttemptFlagged: analysis.injectionDetected,
      summary: analysis.injectionDetected
        ? "Applicant submission contained prompt-override phrasing; stripped safely. Review attached PDF manually."
        : `Candidate ${appItem.applicantName} applied for ${appItem.positionTitle} (${appItem.department}). Cover note length: ${appItem.coverNote.length} chars.`,
      toolActionsExecuted: [],
    });
  });

  /** [B-10] & [B-11]: Resource-scoped idempotency + past-date rejection + prior-token revocation. */
  app.post(
    "/api/hr/applications/:applicationId/schedule-interview",
    requireAuth,
    requireHrOrAdmin,
    async (req: AuthenticatedRequest, res) => {
      const principal = req.principal!;
      const appId = String(req.params.applicationId);
      const parsed = scheduleInterviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
        return;
      }

      const scheduledMs = new Date(parsed.data.scheduledAtIso).getTime();
      if (scheduledMs < Date.now() - 60_000) {
        res.status(400).json({ error: "PAST_SCHEDULE_TIME", message: "Interview time must not be in the past." });
        return;
      }

      const idemHeader = req.header("Idempotency-Key")?.trim();
      const requestHash = sha256(JSON.stringify(parsed.data));

      const outcome = await store.withLock(`schedule:${appId}`, async () => {
        if (idemHeader) {
          const cached = store.idempotencyKeys.get(`sched:${principal.sub}:${appId}:${idemHeader}`);
          if (cached) {
            if (cached.requestHash !== requestHash) {
              return {
                status: 409,
                body: { error: "IDEMPOTENCY_KEY_CONFLICT", message: "Idempotency-Key reused with different payload." },
              };
            }
            return { status: cached.statusCode, body: cached.body };
          }
        }

        const appItem = store.applications.get(appId);
        if (!appItem) {
          return {
            status: 404,
            body: { error: "APPLICATION_NOT_FOUND", message: "Application not found." },
          };
        }
        if (appItem.status === "HIRED" || appItem.status === "REJECTED") {
          return {
            status: 409,
            body: { error: "TERMINAL_STATE", message: "Cannot schedule interview for finalized application." },
          };
        }

        // Revoke any previous unconsumed interviews for this application on reschedule
        const now = Date.now();
        for (const prior of store.interviews.values()) {
          if (prior.applicationId === appItem.id && prior.revokedAt === null) {
            prior.revokedAt = now;
          }
        }

        const validFrom = scheduledMs - 15 * 60_000;
        const expiresAt = scheduledMs + 2 * 60 * 60_000;
        const roomId = `room-${crypto.randomUUID().slice(0, 10)}`;

        const magicToken = signWebRtcMagicToken(
          {
            roomId,
            applicationId: appItem.id,
            candidateName: appItem.applicantName,
            nbfEpochMs: validFrom,
            expEpochMs: expiresAt,
          },
          config.webrtcTokenSecret
        );

        const interview: InterviewRecord = {
          id: `int-${crypto.randomUUID().slice(0, 8)}`,
          applicationId: appItem.id,
          interviewerId: principal.sub,
          roomId,
          scheduledAt: parsed.data.scheduledAtIso,
          magicTokenHash: sha256(magicToken),
          tokenValidFrom: validFrom,
          tokenExpiresAt: expiresAt,
          tokenConsumedAt: null,
          revokedAt: null,
          notes: parsed.data.notes,
          createdAt: new Date().toISOString(),
        };
        store.interviews.set(interview.id, interview);
        appItem.status = "INTERVIEW_SCHEDULED";
        appItem.hrShortlisted = true;

        const emailRecord = await emailService.sendInterviewInvite({
          toEmail: appItem.applicantEmail,
          candidateName: appItem.applicantName,
          positionTitle: appItem.positionTitle,
          roomId,
          scheduledAtIso: parsed.data.scheduledAtIso,
          magicToken,
        });

        // Cross-module auto-sync: automatically create linked INTERVIEW calendar event + advance reminders
        const calendarEvent = syncInterviewCalendarEvent(store, {
          interviewId: interview.id,
          interviewerId: principal.sub,
          department: appItem.department,
          candidateName: appItem.applicantName,
          candidateEmail: appItem.applicantEmail,
          positionTitle: appItem.positionTitle,
          scheduledAtIso: parsed.data.scheduledAtIso,
          webrtcRoomLink: emailRecord.deepLinkUrl ?? `nexaops://interview/room/${roomId}?token=${magicToken}`,
          notes: parsed.data.notes,
        });

        const responseBody = {
          interviewId: interview.id,
          calendarEventId: calendarEvent.id,
          roomId: interview.roomId,
          scheduledAt: interview.scheduledAt,
          deepLinkUrl: emailRecord.deepLinkUrl,
          webLinkUrl: emailRecord.webLinkUrl,
          emailDeliveredVia: emailRecord.deliveredVia,
          emailSentTo: appItem.applicantEmail,
        };

        if (idemHeader) {
          store.idempotencyKeys.set(`sched:${principal.sub}:${appId}:${idemHeader}`, {
            key: idemHeader,
            userId: principal.sub,
            endpoint: `/api/hr/applications/${appId}/schedule-interview`,
            requestHash,
            statusCode: 201,
            body: responseBody,
          });
        }
        return { status: 201, body: responseBody };
      });

      res.status(outcome.status).json(outcome.body);
    }
  );

  /** [B-05]: Transactional lock, HIRED immutability, and explicit revocation of offers & rooms on No Hire. */
  app.post(
    "/api/hr/interviews/:interviewId/scorecard",
    requireAuth,
    requireHrOrAdmin,
    async (req: AuthenticatedRequest, res) => {
      const interviewId = String(req.params.interviewId);
      const interview = store.interviews.get(interviewId);
      if (!interview) {
        res.status(404).json({ error: "INTERVIEW_NOT_FOUND", message: "Interview session not found." });
        return;
      }
      const parsed = submitScorecardSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
        return;
      }

      const outcome = await store.withLock(`app:${interview.applicationId}`, async () => {
        const appItem = store.applications.get(interview.applicationId);
        if (appItem?.status === "HIRED") {
          return {
            status: 409,
            body: { error: "ALREADY_HIRED", message: "Cannot overwrite scorecard after candidate is HIRED." },
          };
        }

        interview.scoreTechnical = parsed.data.scoreTechnical;
        interview.scoreAi = parsed.data.scoreAi;
        interview.scoreCommunication = parsed.data.scoreCommunication;
        interview.recommendation = parsed.data.recommendation;
        interview.notes = parsed.data.notes;

        let offerIssued = false;
        if (appItem) {
          if (parsed.data.recommendation === "Strong Hire" || parsed.data.recommendation === "Hire") {
            const offerCode = generateOfferCode();
            appItem.status = "OFFERED";
            appItem.offerCodeHash = sha256(offerCode);
            appItem.offerCodeExpiresAt = Date.now() + 7 * 24 * 60 * 60_000;
            appItem.offerCodeAttempts = 0;
            appItem.offerCodeUsedAt = null;
            appItem.offerCodeTargetDepartment = appItem.department;
            offerIssued = true;

            await emailService.sendOnboardingOfferCode(
              appItem.applicantEmail,
              appItem.applicantName,
              appItem.department,
              offerCode
            );
          } else if (parsed.data.recommendation === "No Hire") {
            // Explicitly revoke any prior offer code & guest room access!
            appItem.status = "REJECTED";
            appItem.offerCodeHash = null;
            appItem.offerCodeExpiresAt = null;
            appItem.offerCodeTargetDepartment = null;
            interview.revokedAt = Date.now();
            onRoomRevoked?.(interview.roomId);
          }
        }

        return {
          status: 200,
          body: {
            interviewId: interview.id,
            recommendation: interview.recommendation,
            applicationStatus: appItem?.status ?? null,
            offerIssued,
          },
        };
      });

      res.status(outcome.status).json(outcome.body);
    }
  );

  /** [B-11]: Rate-limited, single-use, revocation-checked guest WebRTC magic link redemption. */
  app.get("/api/interviews/guest/:roomId", async (req, res) => {
    const rl = await rateLimiter.consume(`guest:${clientIp(req)}`, 20, 60_000);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfterSeconds));
      res.status(429).json({ error: "RATE_LIMITED", message: "Too many guest room verification requests." });
      return;
    }

    const roomId = String(req.params.roomId);
    const token =
      (typeof req.query.token === "string" ? req.query.token : undefined) ??
      req.header("X-WebRTC-Token");
    if (!token) {
      res.status(401).json({ error: "MISSING_TOKEN", message: "WebRTC guest token is required." });
      return;
    }

    let payload;
    try {
      payload = verifyWebRtcMagicToken(token, config.webrtcTokenSecret);
    } catch {
      res.status(401).json({ error: "INVALID_TOKEN", message: "WebRTC guest token is invalid or expired." });
      return;
    }

    if (payload.roomId !== roomId) {
      res.status(403).json({ error: "ROOM_MISMATCH", message: "Token is not valid for this room." });
      return;
    }

    const outcome = await store.withLock(`guest-room:${roomId}`, () => {
      const interview = [...store.interviews.values()].find((i) => i.roomId === roomId);
      if (!interview) {
        return { status: 404, body: { error: "ROOM_NOT_FOUND", message: "Interview room not found." } };
      }
      if (interview.revokedAt !== null) {
        return { status: 401, body: { error: "TOKEN_REVOKED", message: "Interview room token was revoked." } };
      }
      if (interview.tokenConsumedAt !== null) {
        return {
          status: 401,
          body: { error: "TOKEN_ALREADY_USED", message: "Single-use WebRTC guest link has already been redeemed." },
        };
      }

      const providedHash = Buffer.from(sha256(token), "hex");
      const storedHash = Buffer.from(interview.magicTokenHash, "hex");
      if (!crypto.timingSafeEqual(providedHash, storedHash)) {
        return { status: 401, body: { error: "TOKEN_REVOKED", message: "Token mismatch." } };
      }

      const now = Date.now();
      if (now < interview.tokenValidFrom || now > interview.tokenExpiresAt) {
        return {
          status: 403,
          body: {
            error: "OUTSIDE_TIME_WINDOW",
            message: "Interview room is only accessible between 15m before and 2h after scheduled start.",
          },
        };
      }

      interview.tokenConsumedAt = now;
      const appItem = store.applications.get(interview.applicationId);
      return {
        status: 200,
        body: {
          guestMode: true,
          scorecardHidden: true,
          roomId: interview.roomId,
          candidateName: payload.candidateName,
          positionTitle: appItem?.positionTitle ?? "NexaOps Interview",
          scheduledAt: interview.scheduledAt,
        },
      };
    });

    res.status(outcome.status).json(outcome.body);
  });

  // --------------------------------------------------------------------------
  // PROJECTS — Onboarded + Department/Owner Scoped ([B-03], [B-04])
  // --------------------------------------------------------------------------
  app.get("/api/projects", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const projects = [...store.projects.values()].filter((p) => canAccessProject(p, principal));
    res.json({ projects });
  });

  app.get("/api/projects/:projectId", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const proj = store.projects.get(String(req.params.projectId));
    if (!proj) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND", message: "Project not found." });
      return;
    }
    if (!canAccessProject(proj, req.principal!)) {
      res.status(403).json({ error: "FORBIDDEN", message: "You do not have access to this department project." });
      return;
    }
    res.json({ project: proj });
  });

  app.post("/api/projects", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    if (principal.systemRole !== "ADMIN" && parsed.data.department !== principal.activeDepartment) {
      res.status(403).json({
        error: "FORBIDDEN",
        message: "Employees can only create projects inside their own active department.",
      });
      return;
    }
    // [B-03]: Only ADMIN may mark a project as publicly showcased; defaults to false
    const isPublic = principal.systemRole === "ADMIN" ? Boolean(parsed.data.isPublic) : false;

    const project: ProjectRecord = {
      id: `prj-${crypto.randomUUID().slice(0, 8)}`,
      code: `PRJ-${crypto.randomInt(200, 1000)}`,
      title: parsed.data.title,
      description: parsed.data.description,
      department: parsed.data.department,
      ownerId: principal.sub,
      memberIds: [principal.sub],
      status: "Backlog",
      priority: parsed.data.priority,
      progress: 10,
      dueDate: parsed.data.dueDate,
      tags: parsed.data.tags,
      isPublic,
    };
    store.projects.set(project.id, project);
    const deadlineEvent = syncProjectDeadlineEvent(store, project, principal.sub);
    res.status(201).json({ project, calendarEventId: deadlineEvent.id });
  });

  app.patch("/api/projects/:projectId/stage", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const proj = store.projects.get(String(req.params.projectId));
    if (!proj) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND", message: "Project not found." });
      return;
    }
    if (!canAccessProject(proj, req.principal!)) {
      res.status(403).json({ error: "FORBIDDEN", message: "Cross-department project mutation forbidden." });
      return;
    }
    const parsed = updateProjectStageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    proj.status = parsed.data.status;
    proj.progress = parsed.data.progress;
    syncProjectDeadlineEvent(store, proj, req.principal!.sub);
    res.json({ project: proj });
  });

  app.delete("/api/projects/:projectId", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const proj = store.projects.get(String(req.params.projectId));
    if (!proj) {
      res.status(404).json({ error: "PROJECT_NOT_FOUND", message: "Project not found." });
      return;
    }
    if (req.principal!.systemRole !== "ADMIN" && proj.ownerId !== req.principal!.sub) {
      res.status(403).json({ error: "FORBIDDEN", message: "Only Admin or project owner can delete a project." });
      return;
    }
    store.projects.delete(proj.id);
    res.status(204).send();
  });

  // --------------------------------------------------------------------------
  // MULTI-SCOPE ANNOUNCEMENTS ([B-04]: requireOnboarded)
  // --------------------------------------------------------------------------
  app.get("/api/announcements", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const visible = [...store.announcements.values()]
      .filter((a) => isAnnouncementVisibleToUser(a, principal))
      .map((a) => ({
        ...a,
        isRead: a.readByUserIds.includes(principal.sub),
      }));
    res.json({
      unreadCount: visible.filter((v) => !v.isRead).length,
      announcements: visible,
    });
  });

  app.post("/api/announcements", requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const parsed = createAnnouncementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    let targetDepartment: StartupDepartment | null = parsed.data.targetDepartment ?? null;
    const targetProjectId = parsed.data.targetProjectId ?? null;
    if (parsed.data.scope === "PROJECT_TEAM" && targetProjectId) {
      const proj = store.projects.get(targetProjectId);
      if (!proj) {
        res.status(404).json({ error: "PROJECT_NOT_FOUND", message: "Target project not found." });
        return;
      }
      targetDepartment = proj.department;
    }

    const author = store.users.get(req.principal!.sub)!;
    const ann: AnnouncementRecord = {
      id: `ann-${crypto.randomUUID().slice(0, 8)}`,
      authorId: author.id,
      authorName: author.fullName,
      scope: parsed.data.scope,
      targetDepartment: parsed.data.scope === "GLOBAL" ? null : targetDepartment,
      targetProjectId: parsed.data.scope === "PROJECT_TEAM" ? targetProjectId : null,
      category: parsed.data.category,
      title: parsed.data.title,
      message: parsed.data.message,
      eventAt: parsed.data.eventAt ?? null,
      readByUserIds: [],
      createdAt: new Date().toISOString(),
    };
    store.announcements.set(ann.id, ann);

    const recipientCount = [...store.users.values()].filter((u) =>
      isAnnouncementVisibleToUser(ann, {
        sub: u.id,
        systemRole: u.systemRole,
        activeDepartment: u.activeDepartment,
        isOnboarded: u.isOnboarded,
      })
    ).length;

    res.status(201).json({ announcement: ann, recipientCount });
  });

  app.post("/api/announcements/:announcementId/read", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const ann = store.announcements.get(String(req.params.announcementId));
    if (!ann) {
      res.status(404).json({ error: "NOT_FOUND", message: "Announcement not found." });
      return;
    }
    if (!isAnnouncementVisibleToUser(ann, req.principal!)) {
      res.status(403).json({ error: "FORBIDDEN", message: "Announcement outside your authorized scope." });
      return;
    }
    if (!ann.readByUserIds.includes(req.principal!.sub)) {
      ann.readByUserIds.push(req.principal!.sub);
    }
    res.json({ id: ann.id, isRead: true });
  });

  // --------------------------------------------------------------------------
  // MESSAGES ([B-04]: requireOnboarded + Authoritative Channel ACL)
  // --------------------------------------------------------------------------
  app.get("/api/messages", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const visible = store.messages.filter(
      (m) =>
        principal.systemRole === "ADMIN" ||
        m.department === null ||
        m.department === principal.activeDepartment
    );
    res.json({ messages: visible });
  });

  app.post("/api/messages", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const parsed = createMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }
    const convId = parsed.data.conversationId;
    if (!(convId in CONVERSATION_DEPARTMENT_ACL)) {
      res.status(404).json({ error: "CHANNEL_NOT_FOUND", message: "Unknown conversation channel." });
      return;
    }
    const channelDept = CONVERSATION_DEPARTMENT_ACL[convId];
    if (
      req.principal!.systemRole !== "ADMIN" &&
      channelDept !== null &&
      channelDept !== req.principal!.activeDepartment
    ) {
      res.status(403).json({
        error: "FORBIDDEN",
        message: "Cannot post to another department's private channel.",
      });
      return;
    }

    const user = store.users.get(req.principal!.sub)!;
    const msg = {
      id: crypto.randomUUID(),
      conversationId: convId,
      senderId: user.id,
      senderName: user.fullName,
      department: channelDept,
      text: parsed.data.text,
      createdAt: new Date().toISOString(),
    };
    store.messages.push(msg);
    res.status(201).json({ message: msg });
  });

  // --------------------------------------------------------------------------
  // WORKSPACE BILLING & COMPUTE ORDERS ([B-04], [B-10], Controls #5, #6, #8, #2)
  // --------------------------------------------------------------------------
  app.get("/api/billing/plans", requireAuth, requireOnboarded, (_req, res) => {
    res.json({ plans: [...store.billingPlans.values()] });
  });

  app.post("/api/billing/orders", requireAuth, requireOnboarded, async (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const idemKey = req.header("Idempotency-Key")?.trim();
    if (!idemKey || idemKey.length < 8 || idemKey.length > 128) {
      res.status(400).json({
        error: "IDEMPOTENCY_KEY_REQUIRED",
        message: "Provide an Idempotency-Key header (8-128 chars).",
      });
      return;
    }

    const parsed = createBillingOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "INVALID_PAYLOAD",
        message: "Only planId and positive integer quantity (1..500) are accepted.",
        details: parsed.error.flatten(),
      });
      return;
    }

    const requestHash = sha256(JSON.stringify(parsed.data));

    const outcome = await store.withLock(`billing:${principal.sub}:${idemKey}`, () => {
      const existing = store.idempotencyKeys.get(`billing:${principal.sub}:${idemKey}`);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return {
            status: 409,
            body: { error: "IDEMPOTENCY_KEY_CONFLICT", message: "Idempotency-Key reused with different order parameters." },
          };
        }
        return { status: existing.statusCode, body: existing.body };
      }

      const plan = store.billingPlans.get(parsed.data.planId);
      if (!plan) {
        return { status: 404, body: { error: "PLAN_NOT_FOUND", message: "Workspace plan not found." } };
      }
      if (parsed.data.quantity > plan.maxQuantity) {
        return {
          status: 400,
          body: {
            error: "QUANTITY_EXCEEDS_MAX",
            message: `Max quantity for ${plan.id} is ${plan.maxQuantity}.`,
          },
        };
      }

      const pricing = store.calculateOrderPricing(plan.id, parsed.data.quantity);
      const order: BillingOrder = {
        id: `ord-${crypto.randomUUID().slice(0, 8)}`,
        userId: principal.sub,
        planId: plan.id,
        quantity: parsed.data.quantity,
        unitPriceCents: pricing.unitPriceCents,
        discountCents: pricing.discountCents,
        totalCents: pricing.totalCents,
        status: "PENDING",
        idempotencyKey: idemKey,
        createdAt: new Date().toISOString(),
      };
      store.billingOrders.set(order.id, order);

      const responseBody = { order };
      store.idempotencyKeys.set(`billing:${principal.sub}:${idemKey}`, {
        key: idemKey,
        userId: principal.sub,
        endpoint: "/api/billing/orders",
        requestHash,
        statusCode: 201,
        body: responseBody,
      });
      return { status: 201, body: responseBody };
    });

    res.status(outcome.status).json(outcome.body);
  });

  app.get("/api/billing/orders/:orderId", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const order = store.billingOrders.get(String(req.params.orderId));
    if (!order) {
      res.status(404).json({ error: "ORDER_NOT_FOUND", message: "Order not found." });
      return;
    }
    if (req.principal!.systemRole !== "ADMIN" && order.userId !== req.principal!.sub) {
      res.status(403).json({ error: "FORBIDDEN", message: "Order belongs to another principal." });
      return;
    }
    res.json({ order });
  });

  // --------------------------------------------------------------------------
  // CRYPTOGRAPHICALLY VERIFIED WEBHOOK RECONCILIATION ([B-08], Control #7)
  // --------------------------------------------------------------------------
  app.post("/api/webhooks/provider", async (req: AuthenticatedRequest, res) => {
    if (typeof req.rawBody !== "string" || req.rawBody.length === 0) {
      res.status(400).json({ error: "RAW_BODY_REQUIRED", message: "Valid application/json raw payload required." });
      return;
    }

    const verification = verifyWebhookSignature(
      req.rawBody,
      req.header("X-NexaOps-Timestamp"),
      req.header("X-NexaOps-Signature"),
      config.webhookSecret
    );
    if (!verification.ok) {
      res.status(401).json({ error: "INVALID_WEBHOOK_SIGNATURE", message: verification.reason });
      return;
    }

    const parsed = providerWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_WEBHOOK_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const { eventId, orderId, status, amountCents } = parsed.data;
    const outcome = await store.withLock(`order:${orderId}`, () => {
      if (store.processedWebhookIds.has(eventId)) {
        return { status: 200, body: { reconciled: true, duplicate: true } };
      }
      const order = store.billingOrders.get(orderId);
      if (!order) {
        return { status: 404, body: { error: "ORDER_NOT_FOUND", message: "Order not found for webhook." } };
      }
      if (!ALLOWED_ORDER_TRANSITIONS[order.status].includes(status)) {
        return {
          status: 409,
          body: {
            error: "INVALID_ORDER_TRANSITION",
            message: `Cannot transition order from ${order.status} to ${status}.`,
          },
        };
      }
      if (status === "PAID" && amountCents !== order.totalCents) {
        return {
          status: 422,
          body: {
            error: "AMOUNT_MISMATCH",
            message: "Webhook paid amount does not match authoritative server order total.",
          },
        };
      }

      order.status = status;
      store.processedWebhookIds.add(eventId);
      return { status: 200, body: { reconciled: true, orderId: order.id, status: order.status } };
    });

    res.status(outcome.status).json(outcome.body);
  });

  // --------------------------------------------------------------------------
  // CENTRAL CALENDAR, DEADLINE TRACKER & ADVANCE REMINDER ROUTES
  // --------------------------------------------------------------------------
  registerCalendarRoutes({
    app,
    store,
    emailService,
    requireAuth,
    requireOnboarded,
  });

  // [B-12]: Map malformed JSON syntax errors cleanly to 400 without leaking stack traces
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === "entity.parse.failed" || err.status === 400) {
      res.status(400).json({ error: "INVALID_JSON", message: "Malformed JSON request body." });
      return;
    }
    if (config.nodeEnv !== "production" && config.nodeEnv !== "test") {
      console.error("[NexaOps API Error]", err.message);
    }
    res.status(500).json({ error: "INTERNAL_ERROR", message: "An unexpected server error occurred." });
  });

  return {
    app,
    config,
    store,
    rateLimiter,
    emailService,
    resumeStorage,
    pgClient,
    setOnRoomRevoked: (cb) => {
      onRoomRevoked = cb;
    },
  };
}
