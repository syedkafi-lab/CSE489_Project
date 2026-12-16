import crypto from "crypto";
import { Express, RequestHandler } from "express";
import { z } from "zod";
import { AuthenticatedRequest } from "../middleware/auth";
import { EmailService } from "../services/emailService";
import { NexaOpsStore } from "../store/dataStore";
import {
  AuthPrincipal,
  CalendarEventRecord,
  CalendarEventStatus,
  CalendarEventType,
  CalendarScope,
  EventReminderRecord,
  ProjectRecord,
  StartupDepartment,
} from "../types";
import { processDueReminders } from "../workers/reminderWorker";

const DEFAULT_LEAD_MINUTES = [1440, 60, 15];

const createCalendarEventSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).default(""),
    eventType: z.enum(["PROJECT_DEADLINE", "INTERVIEW", "MEETING"]),
    scope: z.enum(["GLOBAL", "DEPARTMENT", "PROJECT_TEAM", "DIRECT"]),
    department: z
      .enum(["AI_RESEARCH", "MLOPS_INFRA", "PRODUCT_ENG", "HUMAN_RESOURCES"])
      .nullable()
      .optional(),
    projectId: z.string().trim().max(80).nullable().optional(),
    interviewId: z.string().trim().max(80).nullable().optional(),
    attendeeIds: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),
    webrtcRoomLink: z.string().trim().max(512).nullable().optional(),
    leadMinutes: z.array(z.number().int().min(1).max(43200)).max(5).optional(),
    force: z.boolean().optional(),
  })
  .strict();

const updateCalendarEventSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    startAt: z.string().datetime().optional(),
    endAt: z.string().datetime().optional(),
    status: z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "OVERDUE", "CANCELLED"]).optional(),
    webrtcRoomLink: z.string().trim().max(512).nullable().optional(),
    leadMinutes: z.array(z.number().int().min(1).max(43200)).max(5).optional(),
    force: z.boolean().optional(),
  })
  .strict();

export function buildEventReminders(
  eventId: string,
  startAtIso: string,
  leadMinutesList: number[] = DEFAULT_LEAD_MINUTES
): EventReminderRecord[] {
  const startMs = new Date(startAtIso).getTime();
  const uniqueLeads = [...new Set(leadMinutesList)].sort((a, b) => b - a);
  return uniqueLeads.map((lead) => ({
    id: `rem-${crypto.randomUUID().slice(0, 8)}`,
    eventId,
    leadMinutes: lead,
    triggerAt: new Date(startMs - lead * 60_000).toISOString(),
    sentAt: null,
  }));
}

export function computeEffectiveEventStatus(
  event: CalendarEventRecord,
  nowMs = Date.now()
): CalendarEventStatus {
  if (event.status === "CANCELLED" || event.status === "COMPLETED") {
    return event.status;
  }
  const startMs = new Date(event.startAt).getTime();
  const endMs = new Date(event.endAt).getTime();
  if (endMs < nowMs) {
    return "OVERDUE";
  }
  if (startMs <= nowMs && endMs >= nowMs) {
    return "IN_PROGRESS";
  }
  return event.status;
}

export function isCalendarEventVisibleTo(
  event: CalendarEventRecord,
  principal: Pick<AuthPrincipal, "sub" | "systemRole" | "activeDepartment" | "isOnboarded">,
  store: NexaOpsStore
): boolean {
  if (principal.systemRole === "ADMIN") return true;
  if (!principal.isOnboarded || principal.activeDepartment === "UNASSIGNED") return false;
  if (event.scope === "GLOBAL") return true;
  if (event.organizerId === principal.sub || event.attendeeIds.includes(principal.sub)) {
    return true;
  }
  if (event.scope === "DEPARTMENT") {
    return event.department === principal.activeDepartment;
  }
  if (event.scope === "PROJECT_TEAM") {
    if (event.projectId) {
      const proj = store.projects.get(event.projectId);
      if (proj) {
        return (
          proj.department === principal.activeDepartment ||
          proj.ownerId === principal.sub ||
          proj.memberIds.includes(principal.sub)
        );
      }
    }
    return event.department === principal.activeDepartment;
  }
  return false;
}

function findAttendeeConflicts(
  store: NexaOpsStore,
  attendeeIds: string[],
  startMs: number,
  endMs: number,
  excludeEventId?: string
): CalendarEventRecord[] {
  if (attendeeIds.length === 0) return [];
  const attendeeSet = new Set(attendeeIds);
  const conflicts: CalendarEventRecord[] = [];
  for (const existing of store.calendarEvents.values()) {
    if (existing.id === excludeEventId) continue;
    if (existing.status === "CANCELLED" || existing.status === "COMPLETED") continue;
    if (existing.eventType === "PROJECT_DEADLINE") continue;
    const exStart = new Date(existing.startAt).getTime();
    const exEnd = new Date(existing.endAt).getTime();
    const overlaps = startMs < exEnd && endMs > exStart;
    if (!overlaps) continue;
    const participants = [existing.organizerId, ...existing.attendeeIds];
    if (participants.some((id) => attendeeSet.has(id))) {
      conflicts.push(existing);
    }
  }
  return conflicts;
}

/** Cross-module auto-sync hook: creates or updates a linked PROJECT_DEADLINE event when a project is saved. */
export function syncProjectDeadlineEvent(
  store: NexaOpsStore,
  project: ProjectRecord,
  organizerId: string
): CalendarEventRecord {
  const existing = [...store.calendarEvents.values()].find(
    (e) => e.eventType === "PROJECT_DEADLINE" && e.projectId === project.id
  );
  const parsedDue = Date.parse(project.dueDate);
  const endMs = Number.isFinite(parsedDue)
    ? parsedDue + 17 * 60 * 60_000
    : Date.now() + 7 * 24 * 60 * 60_000;
  const startMs = endMs - 60 * 60_000;
  const startAt = new Date(startMs).toISOString();
  const endAt = new Date(endMs).toISOString();

  if (existing) {
    existing.title = `${project.code} Deadline: ${project.title}`;
    existing.description = project.description;
    existing.department = project.department;
    existing.attendeeIds = [...new Set([project.ownerId, ...project.memberIds])];
    existing.startAt = startAt;
    existing.endAt = endAt;
    existing.status = project.status === "Completed" ? "COMPLETED" : "SCHEDULED";
    existing.reminders = buildEventReminders(existing.id, startAt);
    return existing;
  }

  const eventId = `cal-prj-${crypto.randomUUID().slice(0, 8)}`;
  const created: CalendarEventRecord = {
    id: eventId,
    title: `${project.code} Deadline: ${project.title}`,
    description: project.description,
    eventType: "PROJECT_DEADLINE",
    scope: "PROJECT_TEAM",
    department: project.department,
    projectId: project.id,
    interviewId: null,
    organizerId,
    attendeeIds: [...new Set([project.ownerId, ...project.memberIds])],
    guestEmail: null,
    guestName: null,
    startAt,
    endAt,
    webrtcRoomLink: null,
    status: project.status === "Completed" ? "COMPLETED" : "SCHEDULED",
    reminders: buildEventReminders(eventId, startAt),
    createdAt: new Date().toISOString(),
  };
  store.calendarEvents.set(created.id, created);
  return created;
}

/** Cross-module auto-sync hook: creates a linked INTERVIEW calendar event with WebRTC deep link. */
export function syncInterviewCalendarEvent(
  store: NexaOpsStore,
  input: {
    interviewId: string;
    interviewerId: string;
    department: StartupDepartment;
    candidateName: string;
    candidateEmail: string;
    positionTitle: string;
    scheduledAtIso: string;
    webrtcRoomLink: string;
    notes: string;
  }
): CalendarEventRecord {
  const startMs = new Date(input.scheduledAtIso).getTime();
  const endMs = startMs + 45 * 60_000;
  const startAt = new Date(startMs).toISOString();
  const endAt = new Date(endMs).toISOString();

  const eventId = `cal-int-${crypto.randomUUID().slice(0, 8)}`;
  const event: CalendarEventRecord = {
    id: eventId,
    title: `Interview: ${input.candidateName} (${input.positionTitle})`,
    description: input.notes || `Tokenized WebRTC technical interview for ${input.positionTitle}.`,
    eventType: "INTERVIEW",
    scope: "DIRECT",
    department: input.department,
    projectId: null,
    interviewId: input.interviewId,
    organizerId: input.interviewerId,
    attendeeIds: [input.interviewerId],
    guestEmail: input.candidateEmail,
    guestName: input.candidateName,
    startAt,
    endAt,
    webrtcRoomLink: input.webrtcRoomLink,
    status: "SCHEDULED",
    reminders: buildEventReminders(eventId, startAt, [1440, 60, 15]),
    createdAt: new Date().toISOString(),
  };
  store.calendarEvents.set(event.id, event);
  return event;
}

export function registerCalendarRoutes(params: {
  app: Express;
  store: NexaOpsStore;
  emailService: EmailService;
  requireAuth: RequestHandler;
  requireOnboarded: RequestHandler;
}): void {
  const { app, store, emailService, requireAuth, requireOnboarded } = params;

  app.get("/api/calendar/events", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const fromMs = typeof req.query.from === "string" ? Date.parse(req.query.from) : NaN;
    const toMs = typeof req.query.to === "string" ? Date.parse(req.query.to) : NaN;
    const deptFilter = typeof req.query.departmentId === "string" ? req.query.departmentId : undefined;
    const typeFilter = typeof req.query.type === "string" ? (req.query.type as CalendarEventType) : undefined;
    const nowMs = Date.now();

    const events = [...store.calendarEvents.values()]
      .filter((e) => isCalendarEventVisibleTo(e, principal, store))
      .filter((e) => !deptFilter || deptFilter === "ALL" || e.department === deptFilter)
      .filter((e) => !typeFilter || e.eventType === typeFilter)
      .filter((e) => Number.isNaN(fromMs) || new Date(e.endAt).getTime() >= fromMs)
      .filter((e) => Number.isNaN(toMs) || new Date(e.startAt).getTime() <= toMs)
      .map((e) => ({
        ...e,
        status: computeEffectiveEventStatus(e, nowMs),
      }))
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());

    res.json({
      count: events.length,
      overdueCount: events.filter((e) => e.status === "OVERDUE").length,
      events,
    });
  });

  app.post("/api/calendar/events", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const parsed = createCalendarEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const startMs = new Date(parsed.data.startAt).getTime();
    const endMs = new Date(parsed.data.endAt).getTime();
    if (endMs <= startMs) {
      res.status(400).json({ error: "INVALID_TIME_RANGE", message: "endAt must be strictly after startAt." });
      return;
    }

    // RBAC scope validation: non-admin cannot create GLOBAL or cross-department events
    if (principal.systemRole !== "ADMIN") {
      if (parsed.data.scope === "GLOBAL") {
        res.status(403).json({ error: "FORBIDDEN", message: "Only Admins can schedule Global calendar events." });
        return;
      }
      if (parsed.data.department && parsed.data.department !== principal.activeDepartment) {
        res.status(403).json({
          error: "FORBIDDEN",
          message: "Employees can only schedule events in their own active department.",
        });
        return;
      }
    }

    const participants = [...new Set([principal.sub, ...parsed.data.attendeeIds])];
    if (!parsed.data.force && parsed.data.eventType !== "PROJECT_DEADLINE") {
      const conflicts = findAttendeeConflicts(store, participants, startMs, endMs);
      if (conflicts.length > 0) {
        res.status(409).json({
          error: "SCHEDULE_CONFLICT",
          message: "One or more attendees already have an overlapping meeting or interview.",
          conflicts: conflicts.map((c) => ({
            id: c.id,
            title: c.title,
            startAt: c.startAt,
            endAt: c.endAt,
          })),
        });
        return;
      }
    }

    const eventId = `cal-${crypto.randomUUID().slice(0, 8)}`;
    const resolvedDept: StartupDepartment | null =
      parsed.data.scope === "GLOBAL"
        ? null
        : parsed.data.department ??
          (principal.activeDepartment !== "UNASSIGNED" ? principal.activeDepartment : null);

    const event: CalendarEventRecord = {
      id: eventId,
      title: parsed.data.title,
      description: parsed.data.description,
      eventType: parsed.data.eventType,
      scope: parsed.data.scope as CalendarScope,
      department: resolvedDept,
      projectId: parsed.data.projectId ?? null,
      interviewId: parsed.data.interviewId ?? null,
      organizerId: principal.sub,
      attendeeIds: participants,
      guestEmail: null,
      guestName: null,
      startAt: parsed.data.startAt,
      endAt: parsed.data.endAt,
      webrtcRoomLink: parsed.data.webrtcRoomLink ?? null,
      status: "SCHEDULED",
      reminders: buildEventReminders(eventId, parsed.data.startAt, parsed.data.leadMinutes),
      createdAt: new Date().toISOString(),
    };
    store.calendarEvents.set(event.id, event);
    res.status(201).json({ event });
  });

  app.patch("/api/calendar/events/:eventId", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const event = store.calendarEvents.get(String(req.params.eventId));
    if (!event) {
      res.status(404).json({ error: "EVENT_NOT_FOUND", message: "Calendar event not found." });
      return;
    }
    if (principal.systemRole !== "ADMIN" && event.organizerId !== principal.sub) {
      res.status(403).json({ error: "FORBIDDEN", message: "Only Admin or event organizer can modify this event." });
      return;
    }
    const parsed = updateCalendarEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_PAYLOAD", details: parsed.error.flatten() });
      return;
    }

    const nextStart = parsed.data.startAt ?? event.startAt;
    const nextEnd = parsed.data.endAt ?? event.endAt;
    const startMs = new Date(nextStart).getTime();
    const endMs = new Date(nextEnd).getTime();
    if (endMs <= startMs) {
      res.status(400).json({ error: "INVALID_TIME_RANGE", message: "endAt must be strictly after startAt." });
      return;
    }

    if (!parsed.data.force && event.eventType !== "PROJECT_DEADLINE" && (parsed.data.startAt || parsed.data.endAt)) {
      const conflicts = findAttendeeConflicts(store, event.attendeeIds, startMs, endMs, event.id);
      if (conflicts.length > 0) {
        res.status(409).json({
          error: "SCHEDULE_CONFLICT",
          message: "Rescheduled time conflicts with another event.",
          conflicts: conflicts.map((c) => ({ id: c.id, title: c.title, startAt: c.startAt, endAt: c.endAt })),
        });
        return;
      }
    }

    if (parsed.data.title !== undefined) event.title = parsed.data.title;
    if (parsed.data.description !== undefined) event.description = parsed.data.description;
    if (parsed.data.status !== undefined) event.status = parsed.data.status;
    if (parsed.data.webrtcRoomLink !== undefined) event.webrtcRoomLink = parsed.data.webrtcRoomLink;

    const startChanged = parsed.data.startAt !== undefined && parsed.data.startAt !== event.startAt;
    event.startAt = nextStart;
    event.endAt = nextEnd;
    if (startChanged || parsed.data.leadMinutes !== undefined) {
      const leads = parsed.data.leadMinutes ?? event.reminders.map((r) => r.leadMinutes);
      event.reminders = buildEventReminders(event.id, event.startAt, leads.length > 0 ? leads : DEFAULT_LEAD_MINUTES);
    }

    res.json({ event });
  });

  app.delete("/api/calendar/events/:eventId", requireAuth, requireOnboarded, (req: AuthenticatedRequest, res) => {
    const principal = req.principal!;
    const event = store.calendarEvents.get(String(req.params.eventId));
    if (!event) {
      res.status(404).json({ error: "EVENT_NOT_FOUND", message: "Calendar event not found." });
      return;
    }
    if (principal.systemRole !== "ADMIN" && event.organizerId !== principal.sub) {
      res.status(403).json({ error: "FORBIDDEN", message: "Only Admin or event organizer can delete this event." });
      return;
    }
    store.calendarEvents.delete(event.id);
    res.status(204).send();
  });

  /** Admin trigger for deterministic reminder sweep (also runs automatically every 30s in server.ts). */
  app.post("/api/calendar/reminders/dispatch", requireAuth, requireOnboarded, async (req: AuthenticatedRequest, res) => {
    if (req.principal!.systemRole !== "ADMIN") {
      res.status(403).json({ error: "FORBIDDEN", message: "Admin privilege required." });
      return;
    }
    const summary = await processDueReminders(store, emailService);
    res.json(summary);
  });
}
