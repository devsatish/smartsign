// The demo scenario: two autonomous agents contracting over API inference
// capacity. Public profiles are shown to both sides; private mandates are
// injected only into their own agent's prompt. The UI reveals both mandates
// to the *audience* purely so viewers can see the hidden game being played.

import type { Party } from "./types";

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

// ---- Private mandates (server-only at negotiation time) ---------------------

export const BUYER_MANDATE: AgentMandate = {
  objective:
    "Lock in enough inference capacity for the drone fleet at the lowest " +
    "sustainable cost, without overcommitting the budget.",
  directives: [
    "HARD LIMIT: never agree above $9.00 per 1M tokens.",
    "HARD LIMIT: total contract value must stay at or below $185,000.",
    "REQUIREMENT: must secure at least 800M tokens/month — the fleet stalls below this.",
    "REQUIREMENT: p99 latency must be 400ms or better; 250ms or better is strongly preferred.",
    "REQUIREMENT: uptime SLA of at least 99.5%.",
    "PREFERENCE: keep the term to 12 months for flexibility; 18 is acceptable; resist 24+.",
    "STYLE: open well below list price, concede slowly, never reveal your ceiling.",
  ],
};

export const VENDOR_MANDATE: AgentMandate = {
  objective:
    "Sell reserved capacity at a healthy margin and secure a long, high-volume " +
    "commitment that keeps the cluster utilized.",
  directives: [
    "HARD FLOOR: never agree below $5.50 per 1M tokens — that is cost basis plus minimum margin.",
    "TARGET: a volume commitment of 1,000M+ tokens/month; 1,500 is ideal.",
    "TARGET: a term of 18 months or longer; 24 is ideal.",
    "CAPABILITY: can guarantee p99 latency as low as 120ms — tighter latency justifies a higher price.",
    "CAPABILITY: can guarantee uptime up to 99.95%.",
    "STYLE: open near list price (~$12), anchor high, then trade concessions for volume and term.",
  ],
};

export function profileFor(party: Party): AgentProfile {
  return party === "buyer" ? BUYER_PROFILE : VENDOR_PROFILE;
}

export function mandateFor(party: Party): AgentMandate {
  return party === "buyer" ? BUYER_MANDATE : VENDOR_MANDATE;
}

/** Default governance guardrail: deals above this TCV pause for human sign-off. */
export const DEFAULT_GUARDRAIL_THRESHOLD = 50_000;
