// The policy engine: checks a set of terms against an agent's hard limits.
// Pure and dependency-free, so the same check runs on the server (where it is
// authoritative) and in the browser (to explain a limit to the audience).

import type { BoundKey, Bounds, DealTerms, PolicyViolation } from "./types";
import { tcvOf, usd0, num } from "./format";

const NAMES: Record<BoundKey, string> = {
  pricePerMillionTokens: "price per 1M tokens",
  monthlyVolumeMTokens: "monthly volume",
  latencySLAms: "p99 latency SLA",
  uptimeSLApct: "uptime SLA",
  termMonths: "contract term",
  tcv: "total contract value",
};

function show(key: BoundKey, v: number): string {
  switch (key) {
    case "pricePerMillionTokens":
      return `$${num(v)}`;
    case "monthlyVolumeMTokens":
      return `${num(v)}M tokens`;
    case "latencySLAms":
      return `${num(v)}ms`;
    case "uptimeSLApct":
      return `${num(v)}%`;
    case "termMonths":
      return `${num(v)} months`;
    case "tcv":
      return usd0(v);
  }
}

// Tolerance for floating-point noise in price x volume x term.
const EPS = 1e-6;

export function checkTerms(bounds: Bounds, terms: DealTerms): PolicyViolation[] {
  const values: Record<BoundKey, number> = { ...terms, tcv: tcvOf(terms) };
  const out: PolicyViolation[] = [];
  for (const key of Object.keys(bounds) as BoundKey[]) {
    const b = bounds[key];
    const value = values[key];
    if (!b) continue;
    if (typeof b.max === "number" && value > b.max + EPS) {
      out.push({
        key,
        side: "max",
        limit: b.max,
        value,
        text: `${NAMES[key]} of ${show(key, value)} exceeds the limit of ${show(key, b.max)}`,
      });
    }
    if (typeof b.min === "number" && value < b.min - EPS) {
      out.push({
        key,
        side: "min",
        limit: b.min,
        value,
        text: `${NAMES[key]} of ${show(key, value)} is below the limit of ${show(key, b.min)}`,
      });
    }
  }
  return out;
}

/** Terms must also be physically meaningful before any limit applies. */
export function termsAreSane(t: DealTerms): boolean {
  return (
    t.pricePerMillionTokens > 0 &&
    t.monthlyVolumeMTokens > 0 &&
    t.latencySLAms > 0 &&
    t.uptimeSLApct > 0 &&
    t.uptimeSLApct <= 100 &&
    t.termMonths >= 1
  );
}
