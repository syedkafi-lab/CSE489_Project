export type SystemRole = "ADMIN" | "EMPLOYEE";

export type StartupDepartment =
  | "UNASSIGNED"
  | "AI_RESEARCH"
  | "MLOPS_INFRA"
  | "PRODUCT_ENG"
  | "HUMAN_RESOURCES";

export type ApplicationStatus =
  | "APPLIED"
  | "HR_SCREENING"
  | "SHORTLISTED"
  | "INTERVIEW_SCHEDULED"
  | "OFFERED"
  | "HIRED"
  | "REJECTED";

export type AnnouncementScope = "GLOBAL" | "DEPARTMENT" | "PROJECT_TEAM";
export type AnnouncementCategory = "GENERAL" | "DEADLINE" | "CLIENT_MEETING" | "MILESTONE";
export type ProjectStatus = "Backlog" | "In Progress" | "Review" | "Completed";
export type ProjectPriority = "Critical" | "High" | "Medium" | "Low";

export type ScreeningTier = "AUTO_SHORTLISTED" | "HR_REVIEW" | "BELOW_THRESHOLD";
export type DegreeLevel = "ANY" | "B.Sc." | "M.Sc." | "Ph.D.";

export type CalendarEventType = "PROJECT_DEADLINE" | "INTERVIEW" | "MEETING";
export type CalendarScope = "GLOBAL" | "DEPARTMENT" | "PROJECT_TEAM" | "DIRECT";
export type CalendarEventStatus = "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";

export interface PortfolioArtifact {
  id: string;
  title: string;
  category: "MODEL" | "PAPER" | "PROJECT";
  summary: string;
  url: string;
  shippedDate: string;
}

export interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  systemRole: SystemRole;
  activeDepartment: StartupDepartment;
  /** [B-02]: Server/Admin-approved departments this user is authorized to activate (one at a time). */
  authorizedDepartments: StartupDepartment[];
  positionTitle: string;
  portfolio: PortfolioArtifact[];
  isOnboarded: boolean;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
}

export interface PublicUserView {
  id: string;
  fullName: string;
  email: string;
  systemRole: SystemRole;
  activeDepartment: StartupDepartment;
  authorizedDepartments: StartupDepartment[];
  positionTitle: string;
  portfolio: PortfolioArtifact[];
  isOnboarded: boolean;
}

export interface RoleAuditLog {
  id: string;
  userId: string;
  userName: string;
  previousDepartment: StartupDepartment;
  newDepartment: StartupDepartment;
  reason: string;
  changedAt: string;
}

export interface ProjectRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  department: StartupDepartment;
  ownerId: string;
  memberIds: string[];
  status: ProjectStatus;
  priority: ProjectPriority;
  progress: number;
  dueDate: string;
  tags: string[];
  /** [B-03]: Explicit showcase flag; defaults to false so internal projects never leak publicly. */
  isPublic: boolean;
}

export interface JobPosition {
  id: string;
  department: StartupDepartment;
  title: string;
  description: string;
  location: string;
  compensationBand: string;
  isOpen: boolean;
  minYearsExperience: number;
  requiredDegree: DegreeLevel;
  mustHaveSkills: string[];
  preferredSkills: string[];
  autoShortlistThreshold: number;
}

export interface JobApplication {
  id: string;
  positionId: string;
  positionTitle: string;
  department: StartupDepartment;
  applicantName: string;
  applicantEmail: string;
  portfolioUrl: string;
  coverNote: string;
  resumeStorageKey: string;
  resumeOriginalName: string;
  resumeMimeType: string;
  resumeSizeBytes: number;
  status: ApplicationStatus;
  hrShortlisted: boolean;
  hrNotes: string;
  parsedSummary: string;
  extractedSkills: string[];
  extractedYearsExp: number;
  extractedDegree: string;
  matchScore: number;
  matchedMustHaves: string[];
  missingMustHaves: string[];
  screeningTier: ScreeningTier;
  promptInjectionFlagged: boolean;
  offerCodeHash: string | null;
  offerCodeExpiresAt: number | null;
  offerCodeAttempts: number;
  offerCodeUsedAt: number | null;
  offerCodeTargetDepartment: StartupDepartment | null;
  createdAt: string;
}

export interface EventReminderRecord {
  id: string;
  eventId: string;
  leadMinutes: number;
  triggerAt: string;
  sentAt: string | null;
}

export interface CalendarEventRecord {
  id: string;
  title: string;
  description: string;
  eventType: CalendarEventType;
  scope: CalendarScope;
  department: StartupDepartment | null;
  projectId: string | null;
  interviewId: string | null;
  organizerId: string;
  attendeeIds: string[];
  guestEmail: string | null;
  guestName: string | null;
  startAt: string;
  endAt: string;
  webrtcRoomLink: string | null;
  status: CalendarEventStatus;
  reminders: EventReminderRecord[];
  createdAt: string;
}

export interface InterviewRecord {
  id: string;
  applicationId: string;
  interviewerId: string;
  roomId: string;
  scheduledAt: string;
  magicTokenHash: string;
  tokenValidFrom: number;
  tokenExpiresAt: number;
  /** [B-11]: Enforces single-use guest room token consumption and revocation. */
  tokenConsumedAt: number | null;
  revokedAt: number | null;
  scoreTechnical?: number;
  scoreAi?: number;
  scoreCommunication?: number;
  recommendation?: "Strong Hire" | "Hire" | "Hold" | "No Hire";
  notes: string;
  createdAt: string;
}

export interface AnnouncementRecord {
  id: string;
  authorId: string;
  authorName: string;
  scope: AnnouncementScope;
  targetDepartment: StartupDepartment | null;
  targetProjectId: string | null;
  category: AnnouncementCategory;
  title: string;
  message: string;
  eventAt: string | null;
  readByUserIds: string[];
  createdAt: string;
}

export interface OtpChallengeRecord {
  id: string;
  emailHash: string;
  purpose: "ADMIN_LOGIN" | "ADMIN_REGISTER";
  codeHash: string;
  createdAtMs: number;
  expiresAt: number;
  attempts: number;
  consumedAt: number | null;
}

export interface BillingPlan {
  id: string;
  name: string;
  unitPriceCents: number;
  maxQuantity: number;
}

export interface BillingOrder {
  id: string;
  userId: string;
  planId: string;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  totalCents: number;
  status: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
  idempotencyKey: string;
  createdAt: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  department: StartupDepartment | null;
  text: string;
  createdAt: string;
}

export interface AuthPrincipal {
  sub: string;
  email: string;
  systemRole: SystemRole;
  activeDepartment: StartupDepartment;
  isOnboarded: boolean;
  jti: string;
}

export interface WebRtcMagicPayload {
  type: "WEBRTC_GUEST";
  roomId: string;
  applicationId: string;
  candidateName: string;
  nbfEpochMs: number;
  expEpochMs: number;
  jti: string;
}
