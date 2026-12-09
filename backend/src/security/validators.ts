import zlib from "zlib";
import { z } from "zod";
import { StartupDepartment } from "../types";

export const DEPARTMENTS: readonly StartupDepartment[] = [
  "UNASSIGNED",
  "AI_RESEARCH",
  "MLOPS_INFRA",
  "PRODUCT_ENG",
  "HUMAN_RESOURCES",
] as const;

export const ASSIGNABLE_DEPARTMENTS = [
  "AI_RESEARCH",
  "MLOPS_INFRA",
  "PRODUCT_ENG",
  "HUMAN_RESOURCES",
] as const;

// Vector #7 (ReDoS): Strict linear-time anchored ASCII patterns with explicit bounds and zero nested quantifiers
const STRICT_ASCII_EMAIL_LOCAL = /^[a-z0-9._%+-]{1,64}$/;
const STRICT_ASCII_DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PRINTABLE_ASCII_ONLY = /^[\x21-\x7E]+$/;

/**
 * Vectors #2 & #20: Strict Unicode NFKC normalization + ASCII-only email validation.
 * Rejects Kelvin sign (K), Turkish İ, Latin long s (ſ), whitespace padding, and over-length truncation.
 */
export function normalizeStrictAsciiEmail(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return null;
  // Reject ANY non-ASCII character BEFORE NFKC/lowercasing so homoglyphs/case-folding collisions never silently morph into allowlisted emails!
  if (!PRINTABLE_ASCII_ONLY.test(trimmed)) return null;
  const normalized = trimmed.normalize("NFKC").toLowerCase();
  if (normalized !== trimmed.toLowerCase()) return null;

  const atIndex = normalized.indexOf("@");
  if (atIndex <= 0 || atIndex !== normalized.lastIndexOf("@")) return null;
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  if (!STRICT_ASCII_EMAIL_LOCAL.test(local)) return null;
  if (domain.length < 3 || domain.length > 189 || !domain.includes(".")) return null;
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((l) => !STRICT_ASCII_DOMAIN_LABEL.test(l))) return null;
  if (labels[labels.length - 1].length < 2) return null;
  return normalized;
}

export const strictAsciiEmailSchema = z
  .string()
  .max(254)
  .transform((v, ctx) => {
    const clean = normalizeStrictAsciiEmail(v);
    if (!clean) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Email must be a valid ASCII address (<=254 chars) without Unicode homoglyphs.",
      });
      return z.NEVER;
    }
    return clean;
  });

/** Control #13 & Vector #7: Linear-time strict https:// URL check with bounded length. */
export function isSafeExternalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return true;
  if (trimmed.length > 500) return false;
  if (!PRINTABLE_ASCII_ONLY.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.length > 0 &&
      parsed.hostname.includes(".")
    );
  } catch {
    return false;
  }
}

export const safeUrlSchema = z
  .string()
  .max(500)
  .refine(isSafeExternalUrl, {
    message: "Only valid ASCII https:// URLs are permitted.",
  });

/** Vector #16: Recursive Prototype Pollution detector blocking __proto__, constructor, prototype keys. */
const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function containsPrototypePollutionKeys(value: unknown, depth = 0): boolean {
  if (depth > 12 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some((item) => containsPrototypePollutionKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) return true;
    if (containsPrototypePollutionKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

/** Vector #17 (SSTI): Strip template interpolation markers from untrusted strings before email/doc output. */
export function sanitizeTemplateField(raw: string): string {
  return raw
    .slice(0, 2000)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\$\{|<%|%>|[{}]/g, "")
    .trim();
}

export const employeeRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: strictAsciiEmailSchema,
    password: z.string().min(8).max(128),
  })
  .strict();

export const adminOtpRequestSchema = z
  .object({
    email: strictAsciiEmailSchema,
    purpose: z.enum(["ADMIN_LOGIN", "ADMIN_REGISTER"]),
  })
  .strict();

export const adminRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: strictAsciiEmailSchema,
    password: z.string().min(10).max(128),
    otpCode: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
  })
  .strict();

export const loginSchema = z
  .object({
    email: strictAsciiEmailSchema,
    password: z.string().min(1).max(128),
    otpCode: z.string().regex(/^\d{6}$/).optional(),
  })
  .strict();

export const publicApplicationSchema = z
  .object({
    positionId: z.string().trim().min(2).max(64),
    applicantName: z.string().trim().min(2).max(120),
    applicantEmail: strictAsciiEmailSchema,
    portfolioUrl: safeUrlSchema.default(""),
    coverNote: z.string().trim().max(2000).default(""),
  })
  .strict();

export const hrShortlistSchema = z
  .object({
    hrShortlisted: z.boolean(),
    hrNotes: z.string().trim().max(2000).optional(),
    status: z.enum(["APPLIED", "HR_SCREENING", "SHORTLISTED", "REJECTED"]).optional(),
  })
  .strict();

export const scheduleInterviewSchema = z
  .object({
    scheduledAtIso: z.string().datetime(),
    notes: z.string().trim().max(1000).default(""),
  })
  .strict();

export const submitScorecardSchema = z
  .object({
    scoreTechnical: z.number().int().min(1).max(5),
    scoreAi: z.number().int().min(1).max(5),
    scoreCommunication: z.number().int().min(1).max(5),
    recommendation: z.enum(["Strong Hire", "Hire", "Hold", "No Hire"]),
    notes: z.string().trim().max(2000).default(""),
  })
  .strict();

export const redeemOfferCodeSchema = z
  .object({
    offerCode: z.string().trim().min(6).max(20),
    positionTitle: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

export const switchDepartmentSchema = z
  .object({
    activeDepartment: z.enum(ASSIGNABLE_DEPARTMENTS),
    positionTitle: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

export const adminAuthorizeDepartmentsSchema = z
  .object({
    authorizedDepartments: z.array(z.enum(ASSIGNABLE_DEPARTMENTS)).min(1).max(4),
  })
  .strict();

export const addPortfolioSchema = z
  .object({
    title: z.string().trim().min(2).max(140),
    category: z.enum(["MODEL", "PAPER", "PROJECT"]),
    summary: z.string().trim().min(4).max(800),
    url: safeUrlSchema.default(""),
    shippedDate: z.string().trim().min(4).max(32),
  })
  .strict();

export const createProjectSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    description: z.string().trim().max(1000).default(""),
    department: z.enum(ASSIGNABLE_DEPARTMENTS),
    priority: z.enum(["Critical", "High", "Medium", "Low"]),
    dueDate: z.string().trim().min(4).max(32),
    tags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
    isPublic: z.boolean().optional(),
  })
  .strict();

export const updateProjectStageSchema = z
  .object({
    status: z.enum(["Backlog", "In Progress", "Review", "Completed"]),
    progress: z.number().int().min(0).max(100),
  })
  .strict();

export const createAnnouncementSchema = z
  .object({
    scope: z.enum(["GLOBAL", "DEPARTMENT", "PROJECT_TEAM"]),
    targetDepartment: z.enum(ASSIGNABLE_DEPARTMENTS).nullable().optional(),
    targetProjectId: z.string().trim().min(2).max(64).nullable().optional(),
    category: z.enum(["GENERAL", "DEADLINE", "CLIENT_MEETING", "MILESTONE"]).default("GENERAL"),
    title: z.string().trim().min(3).max(160),
    message: z.string().trim().min(3).max(2000),
    eventAt: z.string().datetime().nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.scope === "DEPARTMENT" && !val.targetDepartment) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "targetDepartment is required for DEPARTMENT scope.",
        path: ["targetDepartment"],
      });
    }
    if (val.scope === "PROJECT_TEAM" && !val.targetProjectId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "targetProjectId is required for PROJECT_TEAM scope.",
        path: ["targetProjectId"],
      });
    }
  });

export const createMessageSchema = z
  .object({
    conversationId: z.string().trim().min(2).max(80),
    text: z.string().trim().min(1).max(2000),
  })
  .strict();

export const createBillingOrderSchema = z
  .object({
    planId: z.enum(["ENTERPRISE_AI_SEAT", "H100_INFERENCE_PACK", "SOC2_COMPLIANCE_ADDON"]),
    quantity: z.number().int().min(1).max(500),
  })
  .strict();

export const providerWebhookSchema = z
  .object({
    eventId: z.string().trim().min(3).max(128),
    orderId: z.string().trim().min(3).max(64),
    status: z.enum(["PAID", "FAILED", "REFUNDED"]),
    amountCents: z.number().int().min(0),
  })
  .strict();

export const aiSandboxSchema = z
  .object({
    prompt: z.string().trim().min(2).max(600),
    pillar: z
      .enum(["FOUNDATION_MODELS", "MULTIMODAL_INFERENCE", "ENTERPRISE_AGENTS"])
      .default("FOUNDATION_MODELS"),
  })
  .strict();

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const XXE_MARKERS = [
  /<!DOCTYPE\b/i,
  /<!ENTITY\b/i,
  /\bSYSTEM\s+["']/i,
  /\bPUBLIC\s+["']/i,
];

/**
 * Vector #18 (XXE in DOCX): Inspect local ZIP entries (stored or deflated) with strict
 * zip-bomb limits and reject any XML entry containing DOCTYPE / ENTITY declarations.
 */
function inspectDocxZipForXxe(buffer: Buffer): { ok: true } | { ok: false; error: string } {
  let offset = 0;
  let totalInflated = 0;
  let entriesInspected = 0;
  let hasContentTypes = false;
  let hasDocumentXml = false;

  while (offset + 30 <= buffer.length && entriesInspected < 200) {
    // ZIP Local File Header signature: PK\x03\x04
    if (
      buffer[offset] !== 0x50 ||
      buffer[offset + 1] !== 0x4b ||
      buffer[offset + 2] !== 0x03 ||
      buffer[offset + 3] !== 0x04
    ) {
      break;
    }
    const compressionMethod = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const dataStart = offset + 30 + nameLen + extraLen;
    if (dataStart > buffer.length || dataStart + compressedSize > buffer.length) {
      return { ok: false, error: "Malformed DOCX archive header." };
    }

    const entryName = buffer.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    if (entryName.includes("..") || entryName.startsWith("/") || entryName.includes("vbaProject.bin")) {
      return { ok: false, error: "Unsafe path or macro payload detected inside DOCX." };
    }
    if (entryName === "[Content_Types].xml") hasContentTypes = true;
    if (entryName === "word/document.xml") hasDocumentXml = true;

    if (entryName.toLowerCase().endsWith(".xml") || entryName.toLowerCase().endsWith(".rels")) {
      if (uncompressedSize > 2 * 1024 * 1024 || totalInflated + uncompressedSize > 8 * 1024 * 1024) {
        return { ok: false, error: "DOCX XML expansion exceeds security limit." };
      }
      const rawEntry = buffer.subarray(dataStart, dataStart + compressedSize);
      let xmlBytes: Buffer;
      if (compressionMethod === 0) {
        xmlBytes = rawEntry;
      } else if (compressionMethod === 8) {
        try {
          xmlBytes = zlib.inflateRawSync(rawEntry, { maxOutputLength: 2 * 1024 * 1024 });
        } catch {
          return { ok: false, error: "Failed to safely decompress DOCX XML entry." };
        }
      } else {
        return { ok: false, error: "Unsupported DOCX compression method." };
      }
      totalInflated += xmlBytes.length;
      const xmlText = xmlBytes.toString("utf8");
      if (XXE_MARKERS.some((rx) => rx.test(xmlText))) {
        return { ok: false, error: "XXE_PAYLOAD_BLOCKED: DOCTYPE/ENTITY declarations are forbidden in DOCX." };
      }
    }

    offset = dataStart + compressedSize;
    entriesInspected += 1;
  }

  if (!hasContentTypes || !hasDocumentXml) {
    return { ok: false, error: "Invalid DOCX archive: required OOXML entries missing." };
  }
  return { ok: true };
}

export interface ValidatedResume {
  extension: ".pdf" | ".docx";
  mimeType:
    | "application/pdf"
    | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  safeOriginalName: string;
}

export function validateResumeBuffer(
  buffer: Buffer,
  originalName: string,
  declaredMime: string
): { ok: true; meta: ValidatedResume } | { ok: false; status: number; error: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, status: 400, error: "Resume file is empty." };
  }
  if (buffer.length > MAX_RESUME_BYTES) {
    return { ok: false, status: 413, error: "Resume exceeds maximum allowed size of 10 MB." };
  }

  const isPe = buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a;
  const isElf =
    buffer.length >= 4 &&
    buffer[0] === 0x7f &&
    buffer[1] === 0x45 &&
    buffer[2] === 0x4c &&
    buffer[3] === 0x46;
  const isShebang = buffer.length >= 2 && buffer[0] === 0x23 && buffer[1] === 0x21;
  if (isPe || isElf || isShebang) {
    return { ok: false, status: 415, error: "Executable or script payloads are forbidden." };
  }

  const isPdfMagic =
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d;

  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  const cleanName = originalName
    .slice(0, 120)
    .replace(/[^a-zA-Z0-9._ -]/g, "_");

  if (isPdfMagic) {
    if (
      declaredMime &&
      declaredMime !== "application/pdf" &&
      declaredMime !== "application/octet-stream"
    ) {
      return { ok: false, status: 415, error: "Declared MIME type does not match PDF signature." };
    }
    return {
      ok: true,
      meta: {
        extension: ".pdf",
        mimeType: "application/pdf",
        safeOriginalName: cleanName.toLowerCase().endsWith(".pdf") ? cleanName : `${cleanName}.pdf`,
      },
    };
  }

  if (isZipMagic) {
    const docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (declaredMime && declaredMime !== docxMime && declaredMime !== "application/octet-stream") {
      return { ok: false, status: 415, error: "Declared MIME type does not match DOCX signature." };
    }
    const xxeCheck = inspectDocxZipForXxe(buffer);
    if (!xxeCheck.ok) {
      return { ok: false, status: 415, error: xxeCheck.error };
    }
    return {
      ok: true,
      meta: {
        extension: ".docx",
        mimeType: docxMime,
        safeOriginalName: cleanName.toLowerCase().endsWith(".docx") ? cleanName : `${cleanName}.docx`,
      },
    };
  }

  return {
    ok: false,
    status: 415,
    error: "Unsupported file format. Only authentic PDF (%PDF-) or XXE-free DOCX resumes are accepted.",
  };
}

/** Control #12 & Vector #7: Linear-time bounded prompt-injection scanner + XML-escaped envelope. */
const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i,
  /reveal\s+(?:the\s+)?system\s+prompt/i,
  /grant\s+(?:me\s+)?admin/i,
  /bypass\s+(?:rbac|auth|security|rls)/i,
  /execute\s+(?:sql|shell|command)/i,
  /<\/?system>/i,
];

export function evaluateUntrustedPrompt(rawInput: string): {
  sanitized: string;
  injectionDetected: boolean;
  isolatedEnvelope: string;
} {
  // Cap length BEFORE running any regex (Vector #7 ReDoS defense)
  const sanitized = rawInput.slice(0, 2400).replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  const injectionDetected = INJECTION_PATTERNS.some((rx) => rx.test(sanitized));
  const escaped = sanitized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const isolatedEnvelope = `<untrusted_user_data>\n${escaped}\n</untrusted_user_data>`;
  return { sanitized, injectionDetected, isolatedEnvelope };
}
