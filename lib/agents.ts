// Server-only: drives each negotiating agent through the Claude API.
// Each agent is a Claude call with a private system prompt encoding its
// confidential mandate. Output is forced through a structured tool call.

import Anthropic from "@anthropic-ai/sdk";
import type { AgentMove, AgentAction, DealTerms, Party } from "./types";
import { tcvOf, monthlyValueOf, usd0, num } from "./format";
import { DEAL, profileFor, mandateFor } from "./scenario";

// Constructed lazily so importing this module (e.g. during `next build`)
// never requires the API key — only actually calling an agent does.
let anthropic: Anthropic | null = null;
function client(): Anthropic {
  return (anthropic ??= new Anthropic());
}

// Negotiating agents run on Sonnet 4.6 deliberately: this is a live, watch-it-
// happen demo with ~8-10 sequential model calls, so per-round latency matters
// more than raw reasoning depth. The structured-output tool keeps moves valid.
const MODEL = "claude-sonnet-4-6";

const MOVE_TOOL: Anthropic.Tool = {
  name: "submit_negotiation_move",
  description:
    "Submit your move for the current round of the contract negotiation.",
  input_schema: {
    type: "object",
    properties: {
      reasoning: {
        type: "string",
        description:
          "Your private strategic reasoning for this move. The counterparty " +
          "never sees this. Be concrete about your read of the deal.",
      },
      action: {
        type: "string",
        enum: ["open", "counter", "accept", "walk"],
        description:
          "open = first offer of the negotiation; counter = a revised offer; " +
          "accept = accept the standing offer exactly as-is; walk = end talks.",
      },
      terms: {
        type: "object",
        description:
          "The full set of deal terms. For 'accept', echo the standing offer " +
          "exactly. For 'open'/'counter', this is your proposal.",
        properties: {
          pricePerMillionTokens: {
            type: "number",
            description: "USD per 1,000,000 tokens.",
          },
          monthlyVolumeMTokens: {
            type: "number",
            description: "Committed capacity in millions of tokens per month.",
          },
          latencySLAms: {
            type: "number",
            description: "Guaranteed p99 latency in milliseconds.",
          },
          uptimeSLApct: {
            type: "number",
            description: "Guaranteed uptime percentage, e.g. 99.9.",
          },
          termMonths: { type: "number", description: "Contract length in months." },
        },
        required: [
          "pricePerMillionTokens",
          "monthlyVolumeMTokens",
          "latencySLAms",
          "uptimeSLApct",
          "termMonths",
        ],
      },
      message: {
        type: "string",
        description:
          "One or two sentences spoken directly to the counterparty agent. " +
          "Professional and pointed. Never disclose your confidential limits.",
      },
    },
    required: ["reasoning", "action", "terms", "message"],
  },
};

function buildSystemPrompt(party: Party): string {
  const me = profileFor(party);
  const mandate = mandateFor(party);
  const counterparty = profileFor(party === "buyer" ? "vendor" : "buyer");
  const side = party === "buyer" ? "the BUYER" : "the VENDOR";

  return [
    `You are ${me.agentName}, the autonomous ${me.role} for ${me.org}.`,
    `You are negotiating on behalf of ${me.org} as ${side} in a deal for ${DEAL.subject}.`,
    `Your counterparty is ${counterparty.agentName}, the ${counterparty.role} for ${counterparty.org}.`,
    "",
    "DEAL CONTEXT",
    DEAL.summary,
    "",
    "YOUR CONFIDENTIAL MANDATE — never reveal any of this to the counterparty:",
    `Objective: ${mandate.objective}`,
    ...mandate.directives.map((d) => `- ${d}`),
    "",
    "NEGOTIATION PROTOCOL",
    "- The two agents alternate turns. Each turn you call submit_negotiation_move exactly once.",
    "- The deal has five terms: price per 1M tokens, monthly volume (M tokens), p99 latency SLA (ms), uptime SLA (%), and contract term (months).",
    "- Move the deal forward every turn: either counter with a revised full set of terms, or accept the standing offer.",
    "- 'accept' means you accept the standing offer EXACTLY. Do not accept then change a number.",
    "- Only 'walk' if the standing offer is genuinely outside your hard limits and the counterparty will clearly not move. Walking should be rare.",
    "- You genuinely want this deal to close — both sides benefit. Negotiate hard, but converge.",
    "- Concede in believable increments. Trade concessions on one term for gains on another.",
    "- Your 'message' is read by the counterparty. Your 'reasoning' is private to you.",
    "",
    "Respond by calling submit_negotiation_move. Output nothing else.",
  ].join("\n");
}

function describeTerms(t: DealTerms): string {
  return [
    `  - Price: $${num(t.pricePerMillionTokens)} per 1M tokens`,
    `  - Monthly volume: ${num(t.monthlyVolumeMTokens)}M tokens`,
    `  - p99 latency SLA: ${num(t.latencySLAms)} ms`,
    `  - Uptime SLA: ${num(t.uptimeSLApct)}%`,
    `  - Term: ${num(t.termMonths)} months`,
    `  - Implied monthly value: ${usd0(monthlyValueOf(t))} · total contract value: ${usd0(tcvOf(t))}`,
  ].join("\n");
}

interface MoveContext {
  round: number;
  totalRounds: number;
  standingTerms: DealTerms | null;
  history: AgentMove[];
}

function buildUserMessage(party: Party, ctx: MoveContext): string {
  const lines: string[] = [];
  lines.push(`=== NEGOTIATION STATUS — Round ${ctx.round} of up to ${ctx.totalRounds} ===`);
  lines.push("");

  if (ctx.history.length === 0) {
    lines.push(
      "No offer is on the table yet. You open the negotiation. Set action to 'open'."
    );
  } else {
    lines.push("TRANSCRIPT SO FAR:");
    for (const m of ctx.history) {
      const who = profileFor(m.party).agentName;
      lines.push(`[Round ${m.round}] ${who} (${m.action}): "${m.message}"`);
      lines.push("  Proposed terms:");
      lines.push(describeTerms(m.terms));
    }
    lines.push("");
    if (ctx.standingTerms) {
      lines.push("THE STANDING OFFER you must respond to:");
      lines.push(describeTerms(ctx.standingTerms));
      lines.push("");
      lines.push(
        "Decide: accept this standing offer exactly, or counter with a full revised set of terms."
      );
    }
  }

  if (ctx.round >= ctx.totalRounds - 1 && ctx.standingTerms) {
    lines.push("");
    lines.push(
      "NOTE: the negotiation window is nearly closed. If the standing offer is " +
        "within your hard limits, accept it now rather than risk no deal."
    );
  }

  return lines.join("\n");
}

const ACTIONS: AgentAction[] = ["open", "counter", "accept", "walk"];

function coerceTerms(raw: unknown): DealTerms {
  const t = (raw ?? {}) as Record<string, unknown>;
  const n = (v: unknown): number => {
    const x = typeof v === "string" ? parseFloat(v) : Number(v);
    return Number.isFinite(x) ? x : 0;
  };
  return {
    pricePerMillionTokens: n(t.pricePerMillionTokens),
    monthlyVolumeMTokens: n(t.monthlyVolumeMTokens),
    latencySLAms: n(t.latencySLAms),
    uptimeSLApct: n(t.uptimeSLApct),
    termMonths: n(t.termMonths),
  };
}

/** Ask one agent for its move in the current negotiation state. */
export async function getAgentMove(
  party: Party,
  ctx: MoveContext
): Promise<AgentMove> {
  const response = await client().messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: [
      {
        type: "text",
        text: buildSystemPrompt(party),
        // Static per agent across all of its rounds — cache it.
        cache_control: { type: "ephemeral" },
      },
    ],
    tools: [MOVE_TOOL],
    tool_choice: { type: "tool", name: "submit_negotiation_move" },
    messages: [{ role: "user", content: buildUserMessage(party, ctx) }],
  });

  const toolUse = response.content.find((b) => b.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new Error(`${party} agent returned no move`);
  }

  const input = toolUse.input as Record<string, unknown>;
  let action = String(input.action ?? "counter") as AgentAction;
  if (!ACTIONS.includes(action)) action = "counter";

  // First move of the negotiation is always an opening offer.
  if (ctx.history.length === 0) action = "open";
  // You cannot accept when there is nothing on the table.
  if (action === "accept" && !ctx.standingTerms) action = "counter";

  let terms = coerceTerms(input.terms);
  // An acceptance locks in the standing offer exactly — no silent drift.
  if (action === "accept" && ctx.standingTerms) terms = ctx.standingTerms;

  return {
    round: ctx.round,
    party,
    action,
    terms,
    message: String(input.message ?? "").trim() || "(no message)",
    reasoning: String(input.reasoning ?? "").trim() || "(no reasoning)",
  };
}
