// The demo scenario: two autonomous agents contracting over API inference
// capacity. Public profiles are shown to both sides; private mandates are
// injected only into their own agent's prompt. The UI reveals both mandates
// to the *audience* purely so viewers can see the hidden game being played.

import type { BoundKey, Bounds, Party, ScenarioConfig } from "./types";

export interface AgentProfile {
  party: Party;
  agentName: string;
  org: string;
  role: string;
  tagline: string;
  walletId: string;
  walletStart: number;
}

export interface AgentMandate {
  /** Headline shown in the UI mandate panel. */
  objective: string;
  /** Hard limits + preferences, rendered as bullets in the UI and the prompt. */
  directives: string[];
}

/** What the agents are negotiating over. */
export const DEAL = {
  subject: "Managed LLM inference capacity",
  product: "the SkyTensor inference cluster",
  unit: "1M tokens",
  summary:
    "A wholesale agreement for guaranteed LLM inference capacity. The buyer " +
    "is an autonomous fleet operator that needs reliable, low-latency " +
    "inference; the vendor sells reserved capacity on a GPU cluster. The two " +
    "negotiating agents must converge on price, committed volume, latency and " +
    "uptime service levels, and contract term — then sign and settle with no " +
    "human in the loop.",
  bounds: {
    price: { label: "Price / 1M tokens", min: 4, max: 14, unit: "USD" },
    volume: { label: "Monthly volume", min: 400, max: 2000, unit: "M tokens" },
    latency: { label: "p99 latency SLA", min: 100, max: 600, unit: "ms" },
    uptime: { label: "Uptime SLA", min: 99.0, max: 99.99, unit: "%" },
    term: { label: "Contract term", min: 6, max: 36, unit: "months" },
  },
} as const;

export const BUYER_PROFILE: AgentProfile = {
  party: "buyer",
  agentName: "ATLAS",
  org: "Meridian Robotics",
  role: "Procurement Agent",
  tagline:
    "Sources compute for a fleet of 4,000 autonomous inspection drones.",
  walletId: "mpp:0x7c4a·b19f",
  walletStart: 240_000,
};

export const VENDOR_PROFILE: AgentProfile = {
  party: "vendor",
  agentName: "NIMBUS",
  org: "Cirrus Compute",
  role: "Revenue Agent",
  tagline: "Sells reserved inference capacity on the SkyTensor cluster.",
  walletId: "mpp:0x2e8d·5a03",
  walletStart: 18_500,
};

// ---- Private mandates ------------------------------------------------------
//
// A mandate has two parts. The HARD LIMITS are structured numbers: they are
// written into the agent's prompt *and* enforced in code by the policy engine,
// and the human principal can edit them from the console before a run. The
// soft guidance (preferences, style) only ever lives in the prompt.

export const DEFAULT_CONFIG: ScenarioConfig = {
  buyer: {
    pricePerMillionTokens: { max: 9 },
    tcv: { max: 185_000 },
    monthlyVolumeMTokens: { min: 800 },
    latencySLAms: { max: 400 },
    uptimeSLApct: { min: 99.5 },
  },
  vendor: {
    pricePerMillionTokens: { min: 5.5 },
    latencySLAms: { min: 120 },
    uptimeSLApct: { max: 99.95 },
  },
};

export interface LimitField {
  key: BoundKey;
  side: "min" | "max";
  label: string;
  prefix?: string;
  suffix?: string;
  step: number;
  /** Sanity range for the editor — not the limit itself. */
  range: [number, number];
  /** The sentence the agent reads, and the audience sees. */
  directive: (v: string) => string;
}

export const LIMIT_FIELDS: Record<Party, LimitField[]> = {
  buyer: [
    {
      key: "pricePerMillionTokens",
      side: "max",
      label: "Highest price per 1M tokens",
      prefix: "$",
      step: 0.25,
      range: [1, 30],
      directive: (v) => `HARD LIMIT: never agree above $${v} per 1M tokens.`,
    },
    {
      key: "tcv",
      side: "max",
      label: "Largest total deal",
      prefix: "$",
      step: 5000,
      range: [1000, 5_000_000],
      directive: (v) =>
        `HARD LIMIT: total contract value must stay at or below $${v}.`,
    },
    {
      key: "monthlyVolumeMTokens",
      side: "min",
      label: "Least monthly volume",
      suffix: "M",
      step: 50,
      range: [50, 5000],
      directive: (v) =>
        `HARD LIMIT: must secure at least ${v}M tokens/month — the fleet stalls below this.`,
    },
    {
      key: "latencySLAms",
      side: "max",
      label: "Slowest response time",
      suffix: "ms",
      step: 10,
      range: [50, 2000],
      directive: (v) =>
        `HARD LIMIT: the p99 latency SLA must be ${v}ms or better (lower).`,
    },
    {
      key: "uptimeSLApct",
      side: "min",
      label: "Lowest uptime",
      suffix: "%",
      step: 0.05,
      range: [90, 99.999],
      directive: (v) => `HARD LIMIT: uptime SLA of at least ${v}%.`,
    },
  ],
  vendor: [
    {
      key: "pricePerMillionTokens",
      side: "min",
      label: "Lowest price per 1M tokens",
      prefix: "$",
      step: 0.25,
      range: [1, 30],
      directive: (v) =>
        `HARD FLOOR: never agree below $${v} per 1M tokens — that is cost basis plus minimum margin.`,
    },
    {
      key: "latencySLAms",
      side: "min",
      label: "Fastest response it can promise",
      suffix: "ms",
      step: 10,
      range: [50, 2000],
      directive: (v) =>
        `HARD LIMIT: the cluster cannot guarantee p99 latency tighter than ${v}ms — never promise lower.`,
    },
    {
      key: "uptimeSLApct",
      side: "max",
      label: "Highest uptime it can promise",
      suffix: "%",
      step: 0.05,
      range: [90, 99.999],
      directive: (v) =>
        `HARD LIMIT: the cluster cannot guarantee uptime above ${v}% — never promise higher.`,
    },
  ],
};

const OBJECTIVE: Record<Party, string> = {
  buyer:
    "Lock in enough inference capacity for the drone fleet at the lowest " +
    "sustainable cost, without overcommitting the budget.",
  vendor:
    "Sell reserved capacity at a healthy margin and secure a long, high-volume " +
    "commitment that keeps the cluster utilized.",
};

const GUIDANCE: Record<Party, string[]> = {
  buyer: [
    "PREFERENCE: p99 latency of 250ms or better is strongly preferred.",
    "PREFERENCE: keep the term to 12 months for flexibility; 18 is acceptable; resist 24+.",
    "STYLE: open well below list price, concede slowly, never reveal your ceiling.",
  ],
  vendor: [
    "TARGET: a volume commitment of 1,000M+ tokens/month; 1,500 is ideal.",
    "TARGET: a term of 18 months or longer; 24 is ideal.",
    "LEVERAGE: tighter latency justifies a higher price.",
    "STYLE: open near list price (~$12), anchor high, then trade concessions for volume and term.",
  ],
};

function plain(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

/** The mandate an agent works under, built from its principal's limits. */
export function mandateFor(party: Party, bounds: Bounds): AgentMandate {
  const hard = LIMIT_FIELDS[party].flatMap((f) => {
    const v = bounds[f.key]?.[f.side];
    return typeof v === "number" ? [f.directive(plain(v))] : [];
  });
  return { objective: OBJECTIVE[party], directives: [...hard, ...GUIDANCE[party]] };
}

/**
 * Accepts whatever the browser sent and returns a safe, complete config: only
 * known limits, only finite numbers, clamped to a sane range.
 */
export function sanitizeConfig(raw: unknown): ScenarioConfig {
  const input = (raw ?? {}) as Partial<Record<Party, Bounds>>;
  const out: ScenarioConfig = { buyer: {}, vendor: {} };
  for (const party of ["buyer", "vendor"] as const) {
    for (const f of LIMIT_FIELDS[party]) {
      const given = Number(input[party]?.[f.key]?.[f.side]);
      const fallback = DEFAULT_CONFIG[party][f.key]?.[f.side] as number;
      const v = Number.isFinite(given) ? given : fallback;
      const clamped = Math.min(f.range[1], Math.max(f.range[0], v));
      out[party][f.key] = { ...out[party][f.key], [f.side]: clamped };
    }
  }
  return out;
}

/** URL-safe handle for each agent's A2A endpoint. */
export const AGENT_SLUG: Record<Party, "atlas" | "nimbus"> = {
  buyer: "atlas",
  vendor: "nimbus",
};

export const PRINCIPAL_TITLE: Record<Party, string> = {
  buyer: "Head of Procurement",
  vendor: "VP Revenue",
};

export function partyOfSlug(slug: string): Party | null {
  return slug === "atlas" ? "buyer" : slug === "nimbus" ? "vendor" : null;
}

export function profileFor(party: Party): AgentProfile {
  return party === "buyer" ? BUYER_PROFILE : VENDOR_PROFILE;
}

/** Default governance guardrail: deals above this TCV pause for human sign-off. */
export const DEFAULT_GUARDRAIL_THRESHOLD = 50_000;
