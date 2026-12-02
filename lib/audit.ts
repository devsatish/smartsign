// Server-only: a tamper-evident audit trail. Each event carries the hash of
// the one before it, so altering, dropping, or reordering any entry breaks
// every hash after it.

import type { AuditEvent } from "./types";
import { hashOf } from "./identity";

export const GENESIS = "0".repeat(64);

function eventHash(e: Omit<AuditEvent, "hash">): string {
  return hashOf(e);
}

export class AuditLog {
  readonly events: AuditEvent[];

  constructor(existing: AuditEvent[] = []) {
    this.events = [...existing];
  }

  head(): string {
    return this.events.length
      ? this.events[this.events.length - 1].hash
      : GENESIS;
  }

  append(
    type: string,
    actor: string,
    summary: string,
    data: Record<string, unknown> = {}
  ): AuditEvent {
    const base = {
      seq: this.events.length + 1,
      at: new Date().toISOString(),
      type,
      actor,
      summary,
      data,
      prev: this.head(),
    };
    const event: AuditEvent = { ...base, hash: eventHash(base) };
    this.events.push(event);
    return event;
  }
}

/** Recompute the whole chain. Returns the first broken sequence number. */
export function verifyChain(events: AuditEvent[]): {
  ok: boolean;
  brokenAt: number | null;
  head: string;
} {
  let prev = GENESIS;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const { hash, ...rest } = e;
    if (e.seq !== i + 1 || e.prev !== prev || eventHash(rest) !== hash) {
      return { ok: false, brokenAt: i + 1, head: prev };
    }
    prev = hash;
  }
  return { ok: true, brokenAt: null, head: prev };
}
