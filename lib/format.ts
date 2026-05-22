// Pure helpers shared by client and server. No runtime dependencies.

import type { DealTerms } from "./types";

/** Total Contract Value = price x monthly volume x term. */
export function tcvOf(terms: DealTerms): number {
  return (
    terms.pricePerMillionTokens *
    terms.monthlyVolumeMTokens *
    terms.termMonths
  );
}

/** The committed monthly spend under the deal. */
export function monthlyValueOf(terms: DealTerms): number {
  return terms.pricePerMillionTokens * terms.monthlyVolumeMTokens;
}

/** USD with cents, e.g. $7,612.50 */
export function usd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** USD, whole dollars, e.g. $121,800 */
export function usd0(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

/** Compact number, e.g. 1,050 */
export function num(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Display config for the five negotiable terms, in canonical order. */
export const TERM_FIELDS: {
  key: keyof DealTerms;
  label: string;
  render: (n: number) => string;
}[] = [
  { key: "pricePerMillionTokens", label: "Price /1M", render: (n) => `$${num(n)}` },
  { key: "monthlyVolumeMTokens", label: "Volume", render: (n) => `${num(n)}M` },
  { key: "latencySLAms", label: "p99 Latency", render: (n) => `${num(n)}ms` },
  { key: "uptimeSLApct", label: "Uptime", render: (n) => `${num(n)}%` },
  { key: "termMonths", label: "Term", render: (n) => `${num(n)}mo` },
];
