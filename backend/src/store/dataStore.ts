import crypto from "crypto";
import { AppConfig } from "../config";
import { hashPasswordSync, sha256 } from "../security/crypto";
import {
  AnnouncementRecord,
  BillingOrder,
  BillingPlan,
  CalendarEventRecord,
  InterviewRecord,
  JobApplication,
  JobPosition,
  MessageRecord,
  OtpChallengeRecord,
  ProjectRecord,
  PublicUserView,
  RoleAuditLog,
  StartupDepartment,
  UserRecord,
} from "../types";

export interface IdempotencyRecord {
  key: string;
  userId: string;
  endpoint: string;
  requestHash: string;
  statusCode: number;
  body: unknown;
}

/** Vector #16: Null-prototype frozen channel ACL map immune to Object.prototype pollution. */
export const CONVERSATION_DEPARTMENT_ACL: Record<string, StartupDepartment | null> = Object.freeze(
  Object.assign(Object.create(null), {
    "ch-ai-research": "AI_RESEARCH",
    "ch-mlops": "MLOPS_INFRA",
    "ch-product": "PRODUCT_ENG",
    "ch-hr-talent": "HUMAN_RESOURCES",
    "dm-global": null,
  })
);

export class NexaOpsStore {
  readonly adminAllowlistHashes = new Set<string>();
  readonly users = new Map<string, UserRecord>();
  readonly roleAuditLogs: RoleAuditLog[] = [];
  readonly otpChallenges = new Map<string, OtpChallengeRecord>();
  readonly revokedJtis = new Set<string>();
  readonly projects = new Map<string, ProjectRecord>();
  readonly positions = new Map<string, JobPosition>();
  readonly applications = new Map<string, JobApplication>();
  readonly interviews = new Map<string, InterviewRecord>();
  readonly announcements = new Map<string, AnnouncementRecord>();
  readonly calendarEvents = new Map<string, CalendarEventRecord>();
  readonly messages: MessageRecord[] = [];
  readonly billingPlans = new Map<string, BillingPlan>();
  readonly billingOrders = new Map<string, BillingOrder>();
  readonly idempotencyKeys = new Map<string, IdempotencyRecord>();
  readonly processedWebhookIds = new Set<string>();

  private readonly locks = new Map<string, Promise<void>>();

  constructor(private readonly config: AppConfig) {
    this.seedAllowlistAndPlans();
    // [B-01]: Never seed hardcoded demo accounts or passwords in production!
    if (this.config.nodeEnv !== "production") {
      this.seedDemoWorkspace();
    }
  }

  /** Control #8: Per-key async critical section preventing concurrent race writes. */
  async withLock<T>(lockKey: string, task: () => Promise<T> | T): Promise<T> {
    const previous = this.locks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => next);
    this.locks.set(lockKey, chained);
    await previous;
    try {
      return await task();
    } finally {
      release();
      if (this.locks.get(lockKey) === chained) {
        this.locks.delete(lockKey);
      }
    }
  }

  toPublicUser(user: UserRecord): PublicUserView {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      systemRole: user.systemRole,
      activeDepartment: user.activeDepartment,
      authorizedDepartments: user.authorizedDepartments,
      positionTitle: user.positionTitle,
      portfolio: user.portfolio,
      isOnboarded: user.isOnboarded,
    };
  }

  findUserByEmail(email: string): UserRecord | undefined {
    const lower = email.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === lower) return u;
    }
    return undefined;
  }

  isAllowlistedAdminEmail(email: string): boolean {
    const lower = email.trim().toLowerCase();
    return lower.endsWith(this.config.adminEmailDomain) && this.adminAllowlistHashes.has(sha256(lower));
  }

  getDepartmentTelemetry(): Array<{
    department: StartupDepartment;
    activeHeadcount: number;
    projectCount: number;
    avgProjectProgress: number;
    openPositions: number;
    employees: PublicUserView[];
  }> {
    const depts: StartupDepartment[] = [
      "AI_RESEARCH",
      "MLOPS_INFRA",
      "PRODUCT_ENG",
      "HUMAN_RESOURCES",
      "UNASSIGNED",
    ];
    return depts.map((dept) => {
      const employees = [...this.users.values()]
        .filter((u) => u.status === "ACTIVE" && u.activeDepartment === dept)
        .map((u) => this.toPublicUser(u));
      const deptProjects = [...this.projects.values()].filter((p) => p.department === dept);
      const avgProgress =
        deptProjects.length === 0
          ? 0
          : Math.round(deptProjects.reduce((acc, p) => acc + p.progress, 0) / deptProjects.length);
      const openPositions = [...this.positions.values()].filter(
        (pos) => pos.isOpen && pos.department === dept
      ).length;
      return {
        department: dept,
        activeHeadcount: employees.length,
        projectCount: deptProjects.length,
        avgProjectProgress: avgProgress,
        openPositions,
        employees,
      };
    });
  }

  /** Control #5: Canonical server-side pricing computation (ignores any client-submitted price). */
  calculateOrderPricing(planId: string, quantity: number): {
    unitPriceCents: number;
    discountCents: number;
    totalCents: number;
  } {
    const plan = this.billingPlans.get(planId);
    if (!plan) {
      throw new Error("Unknown workspace plan");
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > plan.maxQuantity) {
      throw new Error(`Quantity must be an integer between 1 and ${plan.maxQuantity}`);
    }
    const subtotal = plan.unitPriceCents * quantity;
    const discountRate = quantity >= 50 ? 0.2 : quantity >= 10 ? 0.1 : 0;
    const discountCents = Math.round(subtotal * discountRate);
    return {
      unitPriceCents: plan.unitPriceCents,
      discountCents,
      totalCents: subtotal - discountCents,
    };
  }

  private seedAllowlistAndPlans(): void {
    for (const email of this.config.adminAllowlistEmails) {
      this.adminAllowlistHashes.add(sha256(email.toLowerCase()));
    }
    const plans: BillingPlan[] = [
      { id: "ENTERPRISE_AI_SEAT", name: "Enterprise AI Workspace Seat", unitPriceCents: 4900, maxQuantity: 500 },
      { id: "H100_INFERENCE_PACK", name: "Dedicated GPU Inference Pack (100h)", unitPriceCents: 24900, maxQuantity: 100 },
      { id: "SOC2_COMPLIANCE_ADDON", name: "SOC2 Audit & Private VPC Add-On", unitPriceCents: 99900, maxQuantity: 20 },
    ];
    plans.forEach((p) => this.billingPlans.set(p.id, p));
  }

  private seedDemoWorkspace(): void {
    const demoUsers: UserRecord[] = [
      {
        id: "usr-admin-01",
        fullName: "Alex Rivera",
        email: "alex@admin.nexaops.ai",
        passwordHash: hashPasswordSync("Admin#NexaOps2026"),
        systemRole: "ADMIN",
        activeDepartment: "AI_RESEARCH",
        authorizedDepartments: ["AI_RESEARCH", "MLOPS_INFRA", "PRODUCT_ENG", "HUMAN_RESOURCES"],
        positionTitle: "VP of AI Operations",
        isOnboarded: true,
        status: "ACTIVE",
        createdAt: "2026-01-10T09:00:00.000Z",
        portfolio: [
          {
            id: "art-1",
            title: "Nexa-MoE 70B Alignment Architecture",
            category: "MODEL",
            summary: "Led multi-node RLHF reward modeling and safety evaluation harness.",
            url: "https://nexaops.ai/research/nexa-moe-70b",
            shippedDate: "2026-08-14",
          },
        ],
      },
      {
        id: "usr-hr-01",
        fullName: "Marcus Vance",
        email: "marcus@nexaops.ai",
        passwordHash: hashPasswordSync("Marcus#HR2026"),
        systemRole: "EMPLOYEE",
        activeDepartment: "HUMAN_RESOURCES",
        authorizedDepartments: ["HUMAN_RESOURCES"],
        positionTitle: "Lead AI Talent Partner",
        isOnboarded: true,
        status: "ACTIVE",
        createdAt: "2026-02-01T09:00:00.000Z",
        portfolio: [],
      },
      {
        id: "usr-ai-01",
        fullName: "Dr. Elena Rostova",
        email: "elena@nexaops.ai",
        passwordHash: hashPasswordSync("Elena#Research2026"),
        systemRole: "EMPLOYEE",
        activeDepartment: "AI_RESEARCH",
        authorizedDepartments: ["AI_RESEARCH"],
        positionTitle: "Staff Research Scientist",
        isOnboarded: true,
        status: "ACTIVE",
        createdAt: "2026-02-15T09:00:00.000Z",
        portfolio: [],
      },
      {
        id: "usr-mlops-01",
        fullName: "Liam O'Connor",
        email: "liam@nexaops.ai",
        passwordHash: hashPasswordSync("Liam#MLOps2026"),
        systemRole: "EMPLOYEE",
        activeDepartment: "MLOPS_INFRA",
        authorizedDepartments: ["MLOPS_INFRA"],
        positionTitle: "Principal GPU Infra Engineer",
        isOnboarded: true,
        status: "ACTIVE",
        createdAt: "2026-03-01T09:00:00.000Z",
        portfolio: [],
      },
      {
        id: "usr-prod-01",
        fullName: "Jordan Taylor",
        email: "jordan@nexaops.ai",
        passwordHash: hashPasswordSync("Jordan#Prod2026"),
        systemRole: "EMPLOYEE",
        activeDepartment: "PRODUCT_ENG",
        authorizedDepartments: ["PRODUCT_ENG"],
        positionTitle: "Senior Mobile & Agent Engineer",
        isOnboarded: true,
        status: "ACTIVE",
        createdAt: "2026-03-10T09:00:00.000Z",
        portfolio: [],
      },
    ];
    demoUsers.forEach((u) => this.users.set(u.id, u));

    const seedProjects: ProjectRecord[] = [
      {
        id: "prj-01",
        code: "PRJ-101",
        title: "Nexa-3 Multimodal Reasoning Core",
        description: "Sparse MoE training run with tool-grounded verification and long-context memory.",
        department: "AI_RESEARCH",
        ownerId: "usr-ai-01",
        memberIds: ["usr-admin-01", "usr-ai-01"],
        status: "In Progress",
        priority: "Critical",
        progress: 74,
        dueDate: "2026-12-20",
        tags: ["Foundation Models", "RLHF"],
        isPublic: true,
      },
      {
        id: "prj-02",
        code: "PRJ-102",
        title: "Multi-Region H100 Inference Mesh",
        description: "Internal confidential CUDA scheduler and failover weights.",
        department: "MLOPS_INFRA",
        ownerId: "usr-mlops-01",
        memberIds: ["usr-admin-01", "usr-mlops-01"],
        status: "In Progress",
        priority: "High",
        progress: 68,
        dueDate: "2026-12-28",
        tags: ["CUDA", "vLLM"],
        isPublic: false,
      },
      {
        id: "prj-03",
        code: "PRJ-103",
        title: "Enterprise Autonomous Agent SDK",
        description: "Deterministic permission-gated workflow SDK for enterprise deployments.",
        department: "PRODUCT_ENG",
        ownerId: "usr-prod-01",
        memberIds: ["usr-admin-01", "usr-prod-01"],
        status: "Review",
        priority: "High",
        progress: 91,
        dueDate: "2026-12-18",
        tags: ["Kotlin", "Agents"],
        isPublic: true,
      },
      {
        id: "prj-04",
        code: "PRJ-104",
        title: "Q1 AI Fellowship & Global Hiring Sprint",
        description: "Internal recruiting metrics and offer budgets.",
        department: "HUMAN_RESOURCES",
        ownerId: "usr-hr-01",
        memberIds: ["usr-admin-01", "usr-hr-01"],
        status: "In Progress",
        priority: "Medium",
        progress: 62,
        dueDate: "2027-01-15",
        tags: ["Talent"],
        isPublic: false,
      },
    ];
    seedProjects.forEach((p) => this.projects.set(p.id, p));

    const seedPositions: JobPosition[] = [
      {
        id: "pos-ai-01",
        department: "AI_RESEARCH",
        title: "Staff Research Scientist — Multimodal Reasoning",
        description: "Design post-training reinforcement pipelines and safety benchmarks for Nexa-3.",
        location: "San Francisco / Remote",
        compensationBand: "$260k – $340k + Equity",
        isOpen: true,
        minYearsExperience: 5,
        requiredDegree: "M.Sc.",
        mustHaveSkills: ["PyTorch", "Python", "RLHF", "Transformers"],
        preferredSkills: ["CUDA", "vLLM", "C++"],
        autoShortlistThreshold: 75,
      },
      {
        id: "pos-mlops-01",
        department: "MLOPS_INFRA",
        title: "Senior MLOps & CUDA Kernel Engineer",
        description: "Optimize distributed inference kernels, quantization, and telemetry pipelines.",
        location: "New York / Remote",
        compensationBand: "$220k – $290k + Equity",
        isOpen: true,
        minYearsExperience: 4,
        requiredDegree: "B.Sc.",
        mustHaveSkills: ["CUDA", "Kubernetes", "Python"],
        preferredSkills: ["Rust", "vLLM", "Docker", "AWS"],
        autoShortlistThreshold: 75,
      },
      {
        id: "pos-prod-01",
        department: "PRODUCT_ENG",
        title: "Staff Android & AI Agent Systems Engineer",
        description: "Build low-latency mobile interfaces and real-time WebRTC collaboration experiences.",
        location: "Remote (Global)",
        compensationBand: "$210k – $275k + Equity",
        isOpen: true,
        minYearsExperience: 4,
        requiredDegree: "B.Sc.",
        mustHaveSkills: ["Kotlin", "WebRTC", "PostgreSQL"],
        preferredSkills: ["TypeScript", "Redis", "Docker"],
        autoShortlistThreshold: 75,
      },
      {
        id: "pos-hr-01",
        department: "HUMAN_RESOURCES",
        title: "Technical Recruiting Partner — AI Research",
        description: "Own full-cycle sourcing, technical screening, and executive candidate experience.",
        location: "Hybrid / Remote",
        compensationBand: "$145k – $185k + Equity",
        isOpen: true,
        minYearsExperience: 3,
        requiredDegree: "B.Sc.",
        mustHaveSkills: ["Technical Recruiting", "ATS", "People Ops"],
        preferredSkills: ["PostgreSQL", "Python"],
        autoShortlistThreshold: 75,
      },
    ];
    seedPositions.forEach((pos) => this.positions.set(pos.id, pos));

    const seedApps: JobApplication[] = [
      {
        id: "app-01",
        positionId: "pos-ai-01",
        positionTitle: "Staff Research Scientist — Multimodal Reasoning",
        department: "AI_RESEARCH",
        applicantName: "Priya Nair",
        applicantEmail: "priya.nair@example.dev",
        portfolioUrl: "https://priyanair.dev",
        coverNote: "9+ years scaling distributed RLHF and vision-language models.",
        resumeStorageKey: "11111111-1111-4111-8111-111111111111.pdf",
        resumeOriginalName: "Priya_Nair_CV.pdf",
        resumeMimeType: "application/pdf",
        resumeSizeBytes: 184320,
        status: "SHORTLISTED",
        hrShortlisted: true,
        hrNotes: "Strong first-author NeurIPS papers; cleared initial screening for Admin review.",
        parsedSummary: "Match 95% (AUTO SHORTLISTED) • 9 yrs exp • Degree: Ph.D. • Must-haves: 4/4",
        extractedSkills: ["PyTorch", "Python", "RLHF", "Transformers", "CUDA", "vLLM"],
        extractedYearsExp: 9,
        extractedDegree: "Ph.D.",
        matchScore: 95,
        matchedMustHaves: ["PyTorch", "Python", "RLHF", "Transformers"],
        missingMustHaves: [],
        screeningTier: "AUTO_SHORTLISTED",
        promptInjectionFlagged: false,
        offerCodeHash: null,
        offerCodeExpiresAt: null,
        offerCodeAttempts: 0,
        offerCodeUsedAt: null,
        offerCodeTargetDepartment: null,
        createdAt: "2026-12-06T14:20:00.000Z",
      },
      {
        id: "app-02",
        positionId: "pos-mlops-01",
        positionTitle: "Senior MLOps & CUDA Kernel Engineer",
        department: "MLOPS_INFRA",
        applicantName: "Mateo Silva",
        applicantEmail: "mateo.silva@cloudnet.org",
        portfolioUrl: "https://github.com/mateosilva-sys",
        coverNote: "Built multi-cluster Triton + vLLM serving stacks handling 40k RPS.",
        resumeStorageKey: "22222222-2222-4222-8222-222222222222.pdf",
        resumeOriginalName: "Mateo_Silva_Resume.pdf",
        resumeMimeType: "application/pdf",
        resumeSizeBytes: 142100,
        status: "HR_SCREENING",
        hrShortlisted: false,
        hrNotes: "Awaiting technical portfolio review.",
        parsedSummary: "Match 68% (HR REVIEW) • 3.5 yrs exp • Degree: B.Sc. • Must-haves: 2/3 • Missing: Python",
        extractedSkills: ["CUDA", "Kubernetes", "Rust", "vLLM", "Docker"],
        extractedYearsExp: 3.5,
        extractedDegree: "B.Sc.",
        matchScore: 68,
        matchedMustHaves: ["CUDA", "Kubernetes"],
        missingMustHaves: ["Python"],
        screeningTier: "HR_REVIEW",
        promptInjectionFlagged: false,
        offerCodeHash: null,
        offerCodeExpiresAt: null,
        offerCodeAttempts: 0,
        offerCodeUsedAt: null,
        offerCodeTargetDepartment: null,
        createdAt: "2026-12-07T11:05:00.000Z",
      },
    ];
    seedApps.forEach((a) => this.applications.set(a.id, a));

    const nowMs = Date.now();
    const seedEvents: CalendarEventRecord[] = [
      {
        id: "cal-seed-01",
        title: "PRJ-101 Deadline: Nexa-3 Multimodal Reasoning Core",
        description: "Final RLHF reward benchmark checkpoint freeze and safety report delivery.",
        eventType: "PROJECT_DEADLINE",
        scope: "PROJECT_TEAM",
        department: "AI_RESEARCH",
        projectId: "prj-01",
        interviewId: null,
        organizerId: "usr-admin-01",
        attendeeIds: ["usr-admin-01", "usr-ai-01"],
        guestEmail: null,
        guestName: null,
        startAt: new Date(nowMs + 3 * 60 * 60_000).toISOString(),
        endAt: new Date(nowMs + 4 * 60 * 60_000).toISOString(),
        webrtcRoomLink: null,
        status: "SCHEDULED",
        reminders: [
          {
            id: "rem-seed-01",
            eventId: "cal-seed-01",
            leadMinutes: 60,
            triggerAt: new Date(nowMs + 2 * 60 * 60_000).toISOString(),
            sentAt: null,
          },
        ],
        createdAt: new Date(nowMs - 86_400_000).toISOString(),
      },
      {
        id: "cal-seed-02",
        title: "Executive All-Hands & Series B Demo Sync",
        description: "Cross-department progress review with live WebRTC huddle.",
        eventType: "MEETING",
        scope: "GLOBAL",
        department: null,
        projectId: null,
        interviewId: null,
        organizerId: "usr-admin-01",
        attendeeIds: ["usr-admin-01", "usr-hr-01", "usr-ai-01", "usr-mlops-01", "usr-prod-01"],
        guestEmail: null,
        guestName: null,
        startAt: new Date(nowMs + 24 * 60 * 60_000).toISOString(),
        endAt: new Date(nowMs + 25 * 60 * 60_000).toISOString(),
        webrtcRoomLink: "nexaops://interview/room/room-allhands01?token=internal_sync_demo_token",
        status: "SCHEDULED",
        reminders: [
          {
            id: "rem-seed-02",
            eventId: "cal-seed-02",
            leadMinutes: 60,
            triggerAt: new Date(nowMs + 23 * 60 * 60_000).toISOString(),
            sentAt: null,
          },
        ],
        createdAt: new Date(nowMs - 43_200_000).toISOString(),
      },
    ];
    seedEvents.forEach((ev) => this.calendarEvents.set(ev.id, ev));

    const seedAnns: AnnouncementRecord[] = [
      {
        id: "ann-01",
        authorId: "usr-admin-01",
        authorName: "Alex Rivera",
        scope: "GLOBAL",
        targetDepartment: null,
        targetProjectId: null,
        category: "MILESTONE",
        title: "Nexa-3 Benchmark Milestone Achieved",
        message: "All hands Friday at 16:00 UTC to review internal reasoning benchmarks.",
        eventAt: "2026-12-12T16:00:00.000Z",
        readByUserIds: [],
        createdAt: "2026-12-08T10:00:00.000Z",
      },
    ];
    seedAnns.forEach((ann) => this.announcements.set(ann.id, ann));

    this.messages.push(
      {
        id: crypto.randomUUID(),
        conversationId: "ch-ai-research",
        senderId: "usr-ai-01",
        senderName: "Dr. Elena Rostova",
        department: "AI_RESEARCH",
        text: "Speculative draft verification hit 3.9x speedup on H100 cluster.",
        createdAt: "2026-12-08T14:15:00.000Z",
      },
      {
        id: crypto.randomUUID(),
        conversationId: "ch-hr-talent",
        senderId: "usr-hr-01",
        senderName: "Marcus Vance",
        department: "HUMAN_RESOURCES",
        text: "Priya Nair is shortlisted for Admin review.",
        createdAt: "2026-12-08T14:40:00.000Z",
      }
    );
  }
}
