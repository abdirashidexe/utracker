/**
 * Push notification sender.
 *
 * PushSender is an interface so tests can inject NoopPushSender and never hit
 * the network. Production code uses ExpoPushSender which sends via
 * https://exp.host/--/api/v2/push/send (batch size ≤ 100 per Expo docs).
 *
 * Lost alerts: high priority, 1 hour TTL, retry up to 3 times.
 * Find pings:  high priority, 15 min TTL, no blocking retry.
 *
 * Receipt checking: after 15 minutes, check push receipts. If a receipt
 * reports DeviceNotRegistered, the push_token is cleared from the DB so we
 * stop wasting requests on that device.
 */
import type { Db } from "./db";

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channelId?: string;
  priority?: "default" | "normal" | "high";
  sound?: "default" | null;
  /** TTL in seconds. */
  ttl?: number;
  /** Internal: member id for receipt-based token cleanup. */
  _memberId?: number;
}

export interface PushSendOptions {
  /** Number of attempts. Lost alerts use 3; Find uses 1. */
  retries?: number;
}

export interface PushSender {
  send(messages: PushMessage[], options?: PushSendOptions): Promise<void>;
}

// ---------------------------------------------------------------------------
// No-op sender (used in tests)
// ---------------------------------------------------------------------------

export class NoopPushSender implements PushSender {
  async send(_messages: PushMessage[], _options?: PushSendOptions): Promise<void> {
    // intentionally empty
  }
}

// ---------------------------------------------------------------------------
// Expo push sender (production)
// ---------------------------------------------------------------------------

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const BATCH_SIZE = 100;
const DEFAULT_RETRIES = 3;
const RECEIPT_DELAY_MS = 15 * 60 * 1000; // 15 minutes

interface PushTicket {
  status: "ok" | "error";
  id?: string;
  details?: { error?: string };
}

interface PushReceiptMap {
  [id: string]: { status: string; details?: { error?: string } };
}

export class ExpoPushSender implements PushSender {
  constructor(
    private readonly db: Db,
    private readonly accessToken?: string,
  ) {}

  async send(messages: PushMessage[], options?: PushSendOptions): Promise<void> {
    if (messages.length === 0) return;
    const retries = options?.retries ?? DEFAULT_RETRIES;
    const batches: Promise<void>[] = [];
    for (let i = 0; i < messages.length; i += BATCH_SIZE) {
      batches.push(this.sendWithRetry(messages.slice(i, i + BATCH_SIZE), 0, retries));
    }
    await Promise.all(batches);
  }

  private async sendWithRetry(
    messages: PushMessage[],
    attempt: number,
    retries: number,
  ): Promise<void> {
    try {
      const tickets = await this.sendBatch(messages);
      this.clearUnregisteredFromTickets(tickets, messages);
      const timer = setTimeout(
        () => void this.checkReceipts(tickets, messages).catch(console.error),
        RECEIPT_DELAY_MS,
      );
      timer.unref();
    } catch (err) {
      if (attempt < retries - 1) {
        const delayMs = Math.pow(2, attempt) * 1000; // 1 s, 2 s, 4 s
        await new Promise((r) => setTimeout(r, delayMs));
        return this.sendWithRetry(messages, attempt + 1, retries);
      }
      throw err;
    }
  }

  private async sendBatch(messages: PushMessage[]): Promise<PushTicket[]> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (this.accessToken) {
      headers["Authorization"] = `Bearer ${this.accessToken}`;
    }

    const payload = messages.map((msg) => ({
      to: msg.to,
      title: msg.title,
      body: msg.body,
      data: msg.data,
      channelId: msg.channelId,
      priority: msg.priority,
      sound: msg.sound,
      ttl: msg.ttl,
    }));

    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Expo push API returned ${res.status}`);
    }

    const json = (await res.json()) as { data: PushTicket[] | PushTicket };
    if (Array.isArray(json.data)) return json.data;
    return json.data ? [json.data] : [];
  }

  private clearUnregisteredFromTickets(tickets: PushTicket[], messages: PushMessage[]): void {
    tickets.forEach((ticket, i) => {
      if (
        ticket.status === "error" &&
        ticket.details?.error === "DeviceNotRegistered" &&
        messages[i]?._memberId != null
      ) {
        this.clearToken(messages[i]._memberId!);
      }
    });
  }

  private clearToken(memberId: number): void {
    this.db.prepare("UPDATE members SET push_token = NULL WHERE id = ?").run(memberId);
  }

  private async checkReceipts(tickets: PushTicket[], messages: PushMessage[]): Promise<void> {
    const ticketToMember = new Map<string, number>();
    tickets.forEach((t, i) => {
      if (t.status === "ok" && t.id && messages[i]?._memberId != null) {
        ticketToMember.set(t.id, messages[i]._memberId!);
      }
    });

    const ids = Array.from(ticketToMember.keys());
    if (ids.length === 0) return;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (this.accessToken) {
      headers["Authorization"] = `Bearer ${this.accessToken}`;
    }

    for (let i = 0; i < ids.length; i += 1000) {
      const chunk = ids.slice(i, i + 1000);
      try {
        const res = await fetch(EXPO_RECEIPTS_URL, {
          method: "POST",
          headers,
          body: JSON.stringify({ ids: chunk }),
        });
        if (!res.ok) continue;

        const json = (await res.json()) as { data: PushReceiptMap };
        for (const [id, receipt] of Object.entries(json.data ?? {})) {
          if (receipt.status === "error" && receipt.details?.error === "DeviceNotRegistered") {
            const memberId = ticketToMember.get(id);
            if (memberId != null) this.clearToken(memberId);
          }
        }
      } catch {
        // Receipt check failures are non-fatal
      }
    }
  }
}
