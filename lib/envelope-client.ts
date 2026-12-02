// Browser-side helpers for working with an executed envelope.

import type { Envelope, VerifyReport } from "./types";

export const LAST_ENVELOPE_KEY = "smartsign:last-envelope";

export async function verifyRemote(envelope: unknown): Promise<VerifyReport> {
  const res = await fetch("/api/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ envelope }),
  });
  if (!res.ok) throw new Error(`Verification request failed (${res.status})`);
  return (await res.json()) as VerifyReport;
}

/** A sample envelope built by this server: scripted negotiation, real signatures. */
export async function fetchSampleEnvelope(): Promise<Envelope> {
  const res = await fetch("/api/sample");
  if (!res.ok) throw new Error(`Could not load the sample (${res.status})`);
  return (await res.json()) as Envelope;
}

export function downloadEnvelope(envelope: Envelope) {
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${envelope.contract.id}-envelope.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** A copy of the envelope with the agreed price quietly lowered by a dollar. */
export function tamperedCopy(envelope: Envelope): Envelope {
  const copy = JSON.parse(JSON.stringify(envelope)) as Envelope;
  copy.contract.terms.pricePerMillionTokens = Math.max(
    0.01,
    copy.contract.terms.pricePerMillionTokens - 1
  );
  return copy;
}
