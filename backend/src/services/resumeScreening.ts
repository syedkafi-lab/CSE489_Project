import { DegreeLevel, JobPosition, ScreeningTier } from "../types";
import { evaluateUntrustedPrompt } from "../security/validators";

// Load pdf-parse core module directly to avoid index.js self-test file read
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParseCore: (
  dataBuffer: Buffer,
  options?: { max?: number }
) => Promise<{ text: string; numpages: number }> = require("pdf-parse/lib/pdf-parse.js");

const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const MAX_PDF_PAGES = 15;
const MAX_TEXT_ANALYSIS_CHARS = 60_000;

/**
 * Canonical AI/Startup skill dictionary with alias normalization.
 * Mirrors Android offline ResumeParserEngine so online & offline scoring stay identical.
 */
const CANONICAL_SKILLS: ReadonlyArray<{ canonical: string; aliases: ReadonlyArray<string> }> = [
  { canonical: "PyTorch", aliases: ["pytorch", "torch", "libtorch"] },
  { canonical: "TensorFlow", aliases: ["tensorflow", "tf", "keras"] },
  { canonical: "Python", aliases: ["python", "python3", "py"] },
  { canonical: "RLHF", aliases: ["rlhf", "dpo", "ppo", "reinforcement learning from human feedback"] },
  { canonical: "Transformers", aliases: ["transformers", "llm", "llms", "foundation models", "moe", "mixture of experts", "multimodal"] },
  { canonical: "CUDA", aliases: ["cuda", "triton", "gpu kernels", "flashattention", "cublas"] },
  { canonical: "Kubernetes", aliases: ["kubernetes", "k8s", "helm"] },
  { canonical: "Docker", aliases: ["docker", "containerd"] },
  { canonical: "Rust", aliases: ["rust", "cargo", "tokio"] },
  { canonical: "C++", aliases: ["c++", "cpp", "c++20"] },
  { canonical: "vLLM", aliases: ["vllm", "tensorrt", "tensorrt-llm", "sglang", "triton inference"] },
  { canonical: "Kotlin", aliases: ["kotlin", "jetpack compose", "android", "android sdk"] },
  { canonical: "WebRTC", aliases: ["webrtc", "livekit", "sdp", "ice", "dtls-srtp"] },
  { canonical: "TypeScript", aliases: ["typescript", "ts", "node.js", "nodejs"] },
  { canonical: "JavaScript", aliases: ["javascript", "js", "es2022"] },
  { canonical: "PostgreSQL", aliases: ["postgresql", "postgres", "psql", "rls", "sql"] },
  { canonical: "Redis", aliases: ["redis", "valkey"] },
  { canonical: "GraphQL", aliases: ["graphql"] },
  { canonical: "AWS", aliases: ["aws", "s3", "ec2", "eks", "gcp", "cloudflare r2"] },
  { canonical: "Technical Recruiting", aliases: ["technical recruiting", "full-cycle recruiting", "talent acquisition", "sourcing", "executive search"] },
  { canonical: "ATS", aliases: ["ats", "greenhouse", "lever", "ashby", "workday"] },
  { canonical: "People Ops", aliases: ["people ops", "hrbp", "compensation", "interview loops", "hiring pipeline"] },
];

const DEGREE_RANK: Record<string, number> = {
  None: 0,
  ANY: 0,
  "B.Sc.": 1,
  "M.Sc.": 2,
  "Ph.D.": 3,
};

export interface ResumeScreeningResult {
  extractedTextPreview: string;
  parsedSummary: string;
  extractedSkills: string[];
  extractedYearsExp: number;
  extractedDegree: string;
  matchScore: number;
  matchedMustHaves: string[];
  missingMustHaves: string[];
  matchedPreferred: string[];
  screeningTier: ScreeningTier;
  autoShortlisted: boolean;
  promptInjectionFlagged: boolean;
  scoreBreakdown: {
    mustHaveScore: number;
    experienceScore: number;
    preferredScore: number;
    educationScore: number;
  };
}

function isPdfMagicBytes(buf: Buffer): boolean {
  return (
    buf.length >= 5 &&
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d // -
  );
}

/** Normalize extracted text safely: NFKC, strip control chars, cap length (ReDoS protection). */
export function normalizeExtractedText(raw: string): string {
  return raw
    .slice(0, MAX_TEXT_ANALYSIS_CHARS)
    .normalize("NFKC")
    // Strip ASCII control chars except newline/tab
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\r?\n\s*\r?\n+/g, "\n")
    .trim();
}

/**
 * Fallback literal-string extractor for lightweight/synthetic PDFs where pdf-parse
 * yields minimal text (e.g. minimal single-page test PDFs or uncompressed text streams).
 */
function extractFallbackPdfStrings(buffer: Buffer): string {
  const latin = buffer.subarray(0, Math.min(buffer.length, 512 * 1024)).toString("latin1");
  const literals: string[] = [];
  // Extract parenthesized PDF text literals "(...)" safely without catastrophic backtracking
  let idx = 0;
  while (idx < latin.length && literals.length < 4000) {
    const open = latin.indexOf("(", idx);
    if (open === -1) break;
    let end = open + 1;
    let chunk = "";
    while (end < latin.length && chunk.length < 400) {
      const ch = latin[end];
      if (ch === "\\" && end + 1 < latin.length) {
        chunk += latin[end + 1];
        end += 2;
        continue;
      }
      if (ch === ")") break;
      chunk += ch;
      end += 1;
    }
    if (chunk.trim().length >= 2) {
      literals.push(chunk);
    }
    idx = end + 1;
  }
  if (literals.length > 0) {
    return literals.join(" ");
  }
  // If no parenthesized PDF strings exist, extract printable ASCII lines excluding PDF structural headers
  return latin
    .replace(/[^\x20-\x7E\n]/g, " ")
    .split("\n")
    .filter((line) => !/^(%PDF|%%EOF|xref|trailer|startxref|\d+\s+\d+\s+obj|endobj|stream|endstream|<<|>>)/.test(line.trim()))
    .join(" ");
}

/**
 * Secure PDF text extraction with 10 MB cap, %PDF- magic-byte enforcement, and 15-page DoS cap.
 */
export async function extractPdfTextSafe(buffer: Buffer): Promise<string> {
  if (buffer.length === 0 || buffer.length > MAX_RESUME_BYTES) {
    return "";
  }
  if (!isPdfMagicBytes(buffer)) {
    return "";
  }
  let parsedText = "";
  try {
    const parsed = await pdfParseCore(buffer, { max: MAX_PDF_PAGES });
    parsedText = parsed?.text ?? "";
  } catch {
    parsedText = "";
  }
  const normalized = normalizeExtractedText(parsedText);
  if (normalized.length >= 20) {
    return normalized;
  }
  return normalizeExtractedText(extractFallbackPdfStrings(buffer));
}

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textMatchesAlias(lowerText: string, alias: string): boolean {
  const escaped = escapeRegexLiteral(alias.toLowerCase());
  // Use non-alphanumeric boundaries so "c++" matches while "py" doesn't match "copy"
  const rx = new RegExp(`(^|[^a-z0-9+#])${escaped}($|[^a-z0-9+#])`, "i");
  return rx.test(lowerText);
}

export function extractCanonicalSkills(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const entry of CANONICAL_SKILLS) {
    if (entry.aliases.some((alias) => textMatchesAlias(lower, alias))) {
      found.push(entry.canonical);
    }
  }
  return found;
}

export function normalizeSkillName(raw: string): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  for (const entry of CANONICAL_SKILLS) {
    if (entry.canonical.toLowerCase() === lower || entry.aliases.includes(lower)) {
      return entry.canonical;
    }
  }
  return trimmed;
}

export function extractHighestDegree(text: string): string {
  const bounded = text.slice(0, MAX_TEXT_ANALYSIS_CHARS);
  if (/\b(ph\.?\s*d\.?|doctor of philosophy|doctorate)\b/i.test(bounded)) {
    return "Ph.D.";
  }
  if (/\b(m\.?\s*sc\.?|m\.?\s*s\.?|m\.?\s*eng\.?|master'?s|masters degree|mba)\b/i.test(bounded)) {
    return "M.Sc.";
  }
  if (/\b(b\.?\s*sc\.?|b\.?\s*s\.?|b\.?\s*tech\.?|b\.?\s*eng\.?|bachelor'?s|bachelors degree)\b/i.test(bounded)) {
    return "B.Sc.";
  }
  return "None";
}

export function extractYearsExperience(text: string, referenceYear = new Date().getUTCFullYear()): number {
  const bounded = text.slice(0, MAX_TEXT_ANALYSIS_CHARS);
  let maxYears = 0;

  // 1. Explicit statements like "8+ years of experience", "5 yrs experience", "3.5 years"
  const explicitRx = /\b(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = explicitRx.exec(bounded)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 0 && val <= 45) {
      maxYears = Math.max(maxYears, val);
    }
  }

  // 2. Date ranges like "2019 - Present", "2018-2024", "2020 to Current"
  const rangeRx = /\b(19[89]\d|20[0-3]\d)\s*(?:-|–|—|to)\s*(present|current|now|19[89]\d|20[0-3]\d)\b/gi;
  let earliestStart = Number.POSITIVE_INFINITY;
  let latestEnd = 0;
  while ((m = rangeRx.exec(bounded)) !== null) {
    const startYear = Number(m[1]);
    const endRaw = m[2].toLowerCase();
    const endYear =
      endRaw === "present" || endRaw === "current" || endRaw === "now"
        ? referenceYear
        : Number(endRaw);
    if (startYear <= endYear && endYear - startYear <= 45) {
      const span = endYear - startYear;
      maxYears = Math.max(maxYears, span);
      earliestStart = Math.min(earliestStart, startYear);
      latestEnd = Math.max(latestEnd, endYear);
    }
  }
  if (earliestStart < latestEnd && latestEnd - earliestStart <= 40) {
    // Cap date-range span to avoid counting undergraduate graduation years as full work history if explicit exists
    const combinedSpan = latestEnd - earliestStart;
    if (maxYears === 0) {
      maxYears = combinedSpan;
    } else {
      maxYears = Math.max(maxYears, Math.min(combinedSpan, 25));
    }
  }

  return Math.round(maxYears * 10) / 10;
}

/**
 * Deterministic Weighted Scoring Rubric (0–100):
 * - Must-Have Skills: 45%
 * - Years of Relevant Experience: 25%
 * - Preferred / Bonus Skills: 15%
 * - Education & Domain Alignment: 15%
 */
export function evaluateResumeTextAgainstPosition(
  rawText: string,
  coverNote: string,
  position: JobPosition
): ResumeScreeningResult {
  const combinedText = normalizeExtractedText(`${rawText}\n${coverNote}`);

  // Prompt Injection Isolation: inspect untrusted resume text strictly as inert data
  const injectionCheck = evaluateUntrustedPrompt(combinedText.slice(0, 4000));
  const safeText = `<untrusted_resume_data>\n${combinedText}\n</untrusted_resume_data>`;

  const extractedSkills = extractCanonicalSkills(safeText);
  const extractedSet = new Set(extractedSkills.map((s) => s.toLowerCase()));
  const extractedYearsExp = extractYearsExperience(combinedText);
  const extractedDegree = extractHighestDegree(combinedText);

  // 1. Must-Have Skills (45 points)
  const mustHaves = position.mustHaveSkills.map(normalizeSkillName);
  const matchedMustHaves: string[] = [];
  const missingMustHaves: string[] = [];
  for (const reqSkill of mustHaves) {
    const lowerReq = reqSkill.toLowerCase();
    const found =
      extractedSet.has(lowerReq) || textMatchesAlias(combinedText.toLowerCase(), reqSkill);
    if (found) {
      matchedMustHaves.push(reqSkill);
    } else {
      missingMustHaves.push(reqSkill);
    }
  }
  const mustHaveScore =
    mustHaves.length === 0 ? 45 : Math.round((matchedMustHaves.length / mustHaves.length) * 45);

  // 2. Years of Experience (25 points)
  const minYears = Math.max(0, position.minYearsExperience);
  const experienceScore =
    minYears === 0
      ? 25
      : Math.round(Math.min(1, extractedYearsExp / minYears) * 25);

  // 3. Preferred / Bonus Skills (15 points)
  const preferred = position.preferredSkills.map(normalizeSkillName);
  const matchedPreferred: string[] = [];
  for (const prefSkill of preferred) {
    const lowerPref = prefSkill.toLowerCase();
    if (extractedSet.has(lowerPref) || textMatchesAlias(combinedText.toLowerCase(), prefSkill)) {
      matchedPreferred.push(prefSkill);
    }
  }
  const preferredScore =
    preferred.length === 0 ? 15 : Math.round((matchedPreferred.length / preferred.length) * 15);

  // 4. Education & Domain Alignment (15 points)
  const requiredRank = DEGREE_RANK[position.requiredDegree as DegreeLevel] ?? 0;
  const candidateRank = DEGREE_RANK[extractedDegree] ?? 0;
  let educationScore = 15;
  if (requiredRank > 0) {
    if (candidateRank >= requiredRank) {
      educationScore = 15;
    } else if (candidateRank === requiredRank - 1 && candidateRank > 0) {
      educationScore = 9;
    } else if (candidateRank > 0) {
      educationScore = 5;
    } else {
      educationScore = 0;
    }
  }

  const matchScore = Math.max(
    0,
    Math.min(100, mustHaveScore + experienceScore + preferredScore + educationScore)
  );

  // Automated Status Routing Rules (never auto-reject permanently)
  const threshold = position.autoShortlistThreshold || 75;
  let screeningTier: ScreeningTier;
  let autoShortlisted = false;
  if (matchScore >= threshold && missingMustHaves.length === 0) {
    screeningTier = "AUTO_SHORTLISTED";
    autoShortlisted = true;
  } else if (matchScore >= 50) {
    screeningTier = "HR_REVIEW";
  } else {
    screeningTier = "BELOW_THRESHOLD";
  }

  const summaryParts = [
    `Match ${matchScore}% (${screeningTier.replace("_", " ")})`,
    `${extractedYearsExp} yrs exp`,
    `Degree: ${extractedDegree}`,
    `Must-haves: ${matchedMustHaves.length}/${mustHaves.length}`,
  ];
  if (missingMustHaves.length > 0) {
    summaryParts.push(`Missing: ${missingMustHaves.join(", ")}`);
  }
  if (injectionCheck.injectionDetected) {
    summaryParts.push("Prompt-injection string detected & neutralized");
  }

  return {
    extractedTextPreview: combinedText.slice(0, 320),
    parsedSummary: summaryParts.join(" • "),
    extractedSkills,
    extractedYearsExp,
    extractedDegree,
    matchScore,
    matchedMustHaves,
    missingMustHaves,
    matchedPreferred,
    screeningTier,
    autoShortlisted,
    promptInjectionFlagged: injectionCheck.injectionDetected,
    scoreBreakdown: {
      mustHaveScore,
      experienceScore,
      preferredScore,
      educationScore,
    },
  };
}

export async function screenResumeBufferForPosition(
  buffer: Buffer,
  coverNote: string,
  position: JobPosition
): Promise<ResumeScreeningResult> {
  const extractedText = await extractPdfTextSafe(buffer);
  return evaluateResumeTextAgainstPosition(extractedText, coverNote, position);
}
