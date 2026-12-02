// Server-only: drives each negotiating agent through the Claude API.
// Each agent is a Claude call with a private system prompt encoding its
// confidential mandate. Output is forced through a structured tool call.

import Anthropic from "@anthropic-ai/sdk";
import type {
  AgentMove,
  AgentAction,
  Bounds,
  DealTerms,
  Party,
  PolicyBlock,
  PolicyViolation,
  PublicMove,
} from "./types";
import { tcvOf, monthlyValueOf, usd0, num } from "./format";
import { DEAL, profileFor, mandateFor } from "./scenario";
import { checkTerms, termsAreSane } from "./policy";

// Constructed lazily so importing this module (e.g. during `next build`)
// never requires the API key — only actually calling an agent does.
let anthropic: Anthropic | null = null;
function client(): Anthropic {
  return (anthropic ??= new Anthropic());
}

// Negotiating agents run on Claude Opus 5.5 at low effort: the strongest
// general model, kept quick because this is a live demo with ~8-10 sequential
// calls. Opus 5.5 rejects a forced tool_choice, so the move tool is `strict`
// (schema-valid arguments guaranteed) and the prompt tells the agent to call
// it; we check that it did.
const MODEL = "claude-opus-5-5";

const MOVE_TOOL: Anthropic.Tool = {
  name: "submit_negotiation_move",
  description:
    "Submit your move for the current round of the contract negotiation. " +
    "This is the only way to act: call it exactly once per turn.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      note_to_principal: {
        type: "string",
        description:
          "Two or three sentences for your own principal's deal log: your read " +
          "of where the deal stands and what this move trades. The counterparty " +
          "never sees this.",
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
        additionalProperties: false,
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
    required: ["note_to_principal", "action", "terms", "message"],
  },
};

function buildSystemPrompt(party: Party, bounds: Bounds): string {
  const me = profileFor(party);
  const mandate = mandateFor(party, bounds);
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
    "Your principal's policy engine enforces every HARD LIMIT above in code. A move " +
      "that breaks one is blocked before the counterparty ever sees it, so work out " +
      "the total contract value (price x monthly volume x term) before you commit.",
    "",
    "NEGOTIATION PROTOCOL",
    "- The two agents alternate turns. Each turn you call submit_negotiation_move exactly once.",
    "- The deal has five terms: price per 1M tokens, monthly volume (M tokens), p99 latency SLA (ms), uptime SLA (%), and contract term (months).",
    "- Move the deal forward every turn: either counter with a revised full set of terms, or accept the standing offer.",
    "- 'accept' means you accept the standing offer EXACTLY. Do not accept then change a number.",
    "- Only 'walk' if the standing offer is genuinely outside your hard limits and the counterparty will clearly not move. Walking should be rare.",
    "- You genuinely want this deal to close — both sides benefit. Negotiate hard, but converge.",
    "- Concede in believable increments. Trade concessions on one term for gains on another.",
    "- Your 'message' is read by the counterparty. Your 'note_to_principal' goes only to your own side's deal log.",
    "",
    "Respond by calling the submit_negotiation_move tool. Do not reply in plain text.",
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

export type { PublicMove };

export interface MoveContext {
  round: number;
  totalRounds: number;
  standingTerms: DealTerms | null;
  history: PublicMove[];
  bounds: Bounds;
}

function buildUserMessage(ctx: MoveContext): string {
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

/** One model call. Returns the raw tool input, or null if no tool was called. */
async function callAgent(
  party: Party,
  bounds: Bounds,
  userMessage: string
): Promise<Record<string, unknown> | null> {
  const response = await client().messages.create({
    model: MODEL,
    max_tokens: 4096,
    output_config: { effort: "low" },
    system: [
      {
        type: "text",
        text: buildSystemPrompt(party, bounds),
        // Static per agent across all of its rounds — cache it.
        cache_control: { type: "ephemeral" },
      },
    ],
    tools: [MOVE_TOOL],
    messages: [{ role: "user", content: userMessage }],
  });

  if (response.stop_reason === "refusal") {
    const details = (response as { stop_details?: { category?: string | null } })
      .stop_details;
    throw new Error(
      `${party} agent's model declined the request` +
        (details?.category ? ` (safety category: ${details.category})` : "") +
        "."
    );
  }
  const toolUse = response.content.find((b) => b.type === "tool_use");
  return toolUse && toolUse.type === "tool_use"
    ? (toolUse.input as Record<string, unknown>)
    : null;
}

function toMove(
  party: Party,
  ctx: MoveContext,
  input: Record<string, unknown>
): AgentMove {
  let action = String(input.action ?? "counter") as AgentAction;
  if (!ACTIONS.includes(action)) action = "counter";

  // First move of the negotiation is always an opening offer.
  if (ctx.history.length === 0) action = "open";
  // You cannot accept when there is nothing on the table.
  if (action === "accept" && !ctx.standingTerms) action = "counter";
  if (action === "open" && ctx.history.length > 0) action = "counter";

  let terms = coerceTerms(input.terms);
  // An acceptance locks in the standing offer exactly — no silent drift.
  if (action === "accept" && ctx.standingTerms) terms = ctx.standingTerms;
  // A walk carries no proposal; keep the last terms on the table for display.
  if (action === "walk" && ctx.standingTerms) terms = ctx.standingTerms;

  return {
    round: ctx.round,
    party,
    action,
    terms,
    message: String(input.message ?? "").trim() || "(no message)",
    reasoning: String(input.note_to_principal ?? "").trim() || "(no note)",
  };
}

function violationsOf(move: AgentMove, bounds: Bounds): PolicyViolation[] {
  if (move.action === "walk") return [];
  if (!termsAreSane(move.terms)) {
    return [
      {
        key: "tcv",
        side: "min",
        limit: 0,
        value: 0,
        text: "the proposed terms are incomplete or not meaningful",
      },
    ];
  }
  return checkTerms(bounds, move.terms);
}

/** How many times an agent may be sent back after a blocked move. */
const MAX_POLICY_RETRIES = 2;

/**
 * Ask one agent for its move. Every move passes through the policy engine
 * before it is released: a move that breaks a hard limit is blocked, the agent
 * is told why, and it tries again. If it still cannot comply, it walks —
 * an agent never sends an offer it has no authority to make.
 */
export async function getAgentMove(
  party: Party,
  ctx: MoveContext
): Promise<{ move: AgentMove; blocks: PolicyBlock[] }> {
  const base = buildUserMessage(ctx);
  const blocks: PolicyBlock[] = [];
  let userMessage = base;

  for (let attempt = 0; attempt <= MAX_POLICY_RETRIES; attempt++) {
    let input = await callAgent(party, ctx.bounds, userMessage);
    if (!input) {
      input = await callAgent(
        party,
        ctx.bounds,
        userMessage +
          "\n\nYou replied without calling submit_negotiation_move. Call it now."
      );
    }
    if (!input) throw new Error(`${party} agent returned no move`);

    const move = toMove(party, ctx, input);
    const violations = violationsOf(move, ctx.bounds);
    if (violations.length === 0) return { move, blocks };

    blocks.push({
      round: ctx.round,
      party,
      attempted: move.terms,
      action: move.action,
      violations,
    });
    userMessage =
      base +
      "\n\nPOLICY ENGINE — YOUR LAST MOVE WAS BLOCKED and was not sent:\n" +
      `You tried to ${move.action === "accept" ? "accept" : "propose"}:\n` +
      describeTerms(move.terms) +
      "\nIt breaks your hard limits:\n" +
      violations.map((v) => `  - ${v.text}`).join("\n") +
      "\nSubmit a different move that respects every hard limit. If the standing " +
      "offer is the problem, counter with terms you are allowed to agree to.";
  }

  return {
    move: {
      round: ctx.round,
      party,
      action: "walk",
      terms: ctx.standingTerms ?? blocks[blocks.length - 1].attempted,
      message:
        "I am not authorized to proceed on terms like these. I have to end the negotiation here.",
      reasoning:
        "The policy engine blocked every move I attempted — nothing I could propose " +
        "fits inside my delegated limits, so I am walking rather than exceed my authority.",
    },
    blocks,
  };
}
