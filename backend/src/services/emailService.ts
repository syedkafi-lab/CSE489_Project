import crypto from "crypto";
import { AppConfig } from "../config";
import { sanitizeTemplateField } from "../security/validators";

export interface DispatchedEmail {
  id: string;
  to: string;
  subject: string;
  textBody: string;
  icsAttachment?: string;
  deepLinkUrl?: string;
  webLinkUrl?: string;
  deliveredVia: "resend" | "local_outbox";
  sentAt: string;
}

/** [B-11]: Strip CR (\r) and escape RFC-5545 special chars to prevent ICS injection. */
function escapeIcs(value: string): string {
  return value
    .replace(/\r/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function toIcsTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildInterviewIcs(params: {
  uid: string;
  candidateName: string;
  positionTitle: string;
  scheduledAt: Date;
  durationMinutes: number;
  webLinkUrl: string;
}): string {
  const start = toIcsTimestamp(params.scheduledAt);
  const end = toIcsTimestamp(new Date(params.scheduledAt.getTime() + params.durationMinutes * 60_000));
  const now = toIcsTimestamp(new Date());
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NexaOps AI//Interview Scheduler//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${escapeIcs(params.uid)}@nexaops.ai`,
    `DTSTAMP:${now}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeIcs(`NexaOps Interview — ${params.positionTitle}`)}`,
    `DESCRIPTION:${escapeIcs(`Hello ${params.candidateName}, join your secure WebRTC interview room: ${params.webLinkUrl}`)}`,
    `LOCATION:${escapeIcs(params.webLinkUrl)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export class EmailService {
  /** [B-11]: Populated strictly in test mode so production heap never retains plaintext OTPs/tokens. */
  readonly outbox: DispatchedEmail[] = [];

  constructor(private readonly config: AppConfig) {}

  async sendInterviewInvite(params: {
    toEmail: string;
    candidateName: string;
    positionTitle: string;
    roomId: string;
    scheduledAtIso: string;
    magicToken: string;
  }): Promise<DispatchedEmail> {
    const encodedToken = encodeURIComponent(params.magicToken);
    const webLinkUrl = `${this.config.appPublicBaseUrl}/interview/room/${encodeURIComponent(params.roomId)}?token=${encodedToken}`;
    const deepLinkUrl = `nexaops://interview/room/${encodeURIComponent(params.roomId)}?token=${encodedToken}`;
    const scheduledDate = new Date(params.scheduledAtIso);
    const ics = buildInterviewIcs({
      uid: params.roomId,
      candidateName: params.candidateName,
      positionTitle: params.positionTitle,
      scheduledAt: scheduledDate,
      durationMinutes: 45,
      webLinkUrl,
    });

    const subject = `NexaOps AI Interview Invitation — ${params.positionTitle}`;
    const textBody = [
      `Hi ${params.candidateName},`,
      "",
      `You have been shortlisted for ${params.positionTitle} at NexaOps AI.`,
      `Scheduled Time (UTC): ${scheduledDate.toISOString()}`,
      "",
      `Direct In-App WebRTC Link: ${deepLinkUrl}`,
      `Browser/Universal Link: ${webLinkUrl}`,
      "",
      "This single-use guest link activates 15 minutes before the interview and expires 2 hours after start.",
    ].join("\n");

    return this.dispatch({
      to: params.toEmail,
      subject,
      textBody,
      icsAttachment: ics,
      deepLinkUrl,
      webLinkUrl,
    });
  }

  async sendAdminOtp(toEmail: string, otpCode: string, purpose: string): Promise<DispatchedEmail> {
    return this.dispatch({
      to: toEmail,
      subject: `NexaOps Admin Verification Code (${purpose})`,
      textBody: `Your one-time NexaOps Admin verification code is ${otpCode}. It expires in 10 minutes and allows at most 5 attempts.`,
    });
  }

  async sendOnboardingOfferCode(
    toEmail: string,
    candidateName: string,
    department: string,
    offerCode: string
  ): Promise<DispatchedEmail> {
    return this.dispatch({
      to: toEmail,
      subject: `Welcome to NexaOps AI — Your Onboarding Code`,
      textBody: [
        `Congratulations ${candidateName}!`,
        `You have been selected to join ${department}.`,
        `Use your single-use onboarding offer code in the NexaOps Profile screen within 7 days: ${offerCode}`,
      ].join("\n"),
    });
  }

  async sendCalendarReminderEmail(input: {
    toEmail: string;
    recipientName: string;
    eventTitle: string;
    startAtIso: string;
    leadMinutes: number;
    webrtcRoomLink?: string | null;
  }): Promise<DispatchedEmail> {
    const safeName = sanitizeTemplateField(input.recipientName);
    const safeTitle = sanitizeTemplateField(input.eventTitle);
    const leadLabel =
      input.leadMinutes >= 1440
        ? `${Math.round(input.leadMinutes / 60)} hours`
        : input.leadMinutes >= 60
        ? `${Math.round(input.leadMinutes / 60)} hour(s)`
        : `${input.leadMinutes} minutes`;
    const lines = [
      `Hi ${safeName},`,
      ``,
      `Advance Reminder (${leadLabel} before start): ${safeTitle}`,
      `Scheduled Time (UTC): ${input.startAtIso}`,
    ];
    if (input.webrtcRoomLink) {
      lines.push(`Direct WebRTC Room Link: ${input.webrtcRoomLink}`);
    }
    return this.dispatch({
      to: input.toEmail,
      subject: `Reminder (${leadLabel}): ${safeTitle}`,
      textBody: lines.join("\n"),
      deepLinkUrl: input.webrtcRoomLink ?? undefined,
    });
  }

  private async dispatch(input: {
    to: string;
    subject: string;
    textBody: string;
    icsAttachment?: string;
    deepLinkUrl?: string;
    webLinkUrl?: string;
  }): Promise<DispatchedEmail> {
    let deliveredVia: "resend" | "local_outbox" = "local_outbox";

    if (this.config.resendApiKey && this.config.nodeEnv !== "test") {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.config.resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: this.config.emailFrom,
            to: [input.to],
            subject: input.subject,
            text: input.textBody,
            attachments: input.icsAttachment
              ? [
                  {
                    filename: "nexaops-interview.ics",
                    content: Buffer.from(input.icsAttachment, "utf8").toString("base64"),
                  },
                ]
              : undefined,
          }),
        });
        if (res.ok) {
          deliveredVia = "resend";
        }
      } catch {
        deliveredVia = "local_outbox";
      }
    }

    const record: DispatchedEmail = {
      id: crypto.randomUUID(),
      to: input.to,
      subject: input.subject,
      textBody: input.textBody,
      icsAttachment: input.icsAttachment,
      deepLinkUrl: input.deepLinkUrl,
      webLinkUrl: input.webLinkUrl,
      deliveredVia,
      sentAt: new Date().toISOString(),
    };

    if (this.config.nodeEnv === "test") {
      this.outbox.push(record);
    }
    return record;
  }
}
