import crypto from "crypto";
import { EmailService } from "../services/emailService";
import { NexaOpsStore } from "../store/dataStore";
import { AnnouncementCategory, AnnouncementRecord, AnnouncementScope } from "../types";

export interface ReminderDispatchSummary {
  processedCount: number;
  announcementIds: string[];
  emailedGuests: string[];
}

function formatLeadLabel(leadMinutes: number): string {
  if (leadMinutes >= 1440) {
    const days = Math.round(leadMinutes / 1440);
    return days === 1 ? "24h" : `${days}d`;
  }
  if (leadMinutes >= 60) {
    return `${Math.round(leadMinutes / 60)}h`;
  }
  return `${leadMinutes}m`;
}

/**
 * Automated Advance Reminder Dispatcher.
 * Atomically locks & marks due event reminders (`triggerAt <= nowMs`), emits targeted
 * in-app NotificationItems, and dispatches advance email reminders for external guests.
 */
export async function processDueReminders(
  store: NexaOpsStore,
  emailService: EmailService,
  nowMs = Date.now()
): Promise<ReminderDispatchSummary> {
  const announcementIds: string[] = [];
  const emailedGuests: string[] = [];
  let processedCount = 0;

  for (const event of store.calendarEvents.values()) {
    if (event.status === "CANCELLED" || event.status === "COMPLETED") {
      continue;
    }
    for (const reminder of event.reminders) {
      if (reminder.sentAt !== null) continue;
      const triggerMs = new Date(reminder.triggerAt).getTime();
      if (!Number.isFinite(triggerMs) || triggerMs > nowMs) continue;

      await store.withLock(`reminder:${reminder.id}`, async () => {
        // Re-check inside lock for idempotent single-fire guarantee
        if (reminder.sentAt !== null) return;
        reminder.sentAt = new Date(nowMs).toISOString();
        processedCount += 1;

        const leadLabel = formatLeadLabel(reminder.leadMinutes);
        const category: AnnouncementCategory =
          event.eventType === "PROJECT_DEADLINE" ? "DEADLINE" : "CLIENT_MEETING";
        const scope: AnnouncementScope =
          event.scope === "DIRECT"
            ? event.department
              ? "DEPARTMENT"
              : "GLOBAL"
            : event.scope;

        const announcement: AnnouncementRecord = {
          id: `rem-ann-${crypto.randomUUID().slice(0, 8)}`,
          authorId: event.organizerId,
          authorName: "NexaOps Calendar Reminder",
          scope,
          targetDepartment: scope === "GLOBAL" ? null : event.department,
          targetProjectId: scope === "PROJECT_TEAM" ? event.projectId : null,
          category,
          title: `[${leadLabel} Reminder] ${event.title}`,
          message:
            event.webrtcRoomLink
              ? `${event.description || "Upcoming scheduled event."} Join WebRTC Room: ${event.webrtcRoomLink}`
              : `${event.description || "Upcoming scheduled deadline/meeting."} Starts at ${event.startAt}.`,
          eventAt: event.startAt,
          readByUserIds: [],
          createdAt: new Date(nowMs).toISOString(),
        };
        store.announcements.set(announcement.id, announcement);
        announcementIds.push(announcement.id);

        if (event.guestEmail) {
          await emailService.sendCalendarReminderEmail({
            toEmail: event.guestEmail,
            recipientName: event.guestName ?? "Candidate",
            eventTitle: event.title,
            startAtIso: event.startAt,
            leadMinutes: reminder.leadMinutes,
            webrtcRoomLink: event.webrtcRoomLink,
          });
          emailedGuests.push(event.guestEmail);
        }
      });
    }
  }

  return { processedCount, announcementIds, emailedGuests };
}

export function startReminderWorker(
  store: NexaOpsStore,
  emailService: EmailService,
  intervalMs = 30_000
): { stop: () => void } {
  const timer = setInterval(() => {
    void processDueReminders(store, emailService).catch((err) => {
      console.error("[ReminderWorker] dispatch tick failed:", err);
    });
  }, intervalMs);
  timer.unref();
  return {
    stop: () => clearInterval(timer),
  };
}
