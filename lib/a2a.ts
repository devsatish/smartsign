// Server-only: each negotiating agent as an A2A (Agent2Agent protocol, v1.0)
// endpoint — an agent card for discovery and a JSON-RPC `SendMessage` method.
//
// The agents are stateless: a caller sends the standing offer plus the public
// transcript, and gets back the agent's move. What crosses the wire is exactly
// what a counterparty is entitled to see — the message and the terms. The
// agent's private reasoning and its policy-engine blocks never leave the
// process; they are returned to the in-process caller on a side channel only.

import type {
  AgentMove,
  Bounds,
  DealTerms,
  Party,
  PolicyBlock,
} from "./types";
import { tcvOf } from "./format";
import { getAgentMove, type PublicMove } from "./agents";
import { agentDid, principalDid } from "./delegation";
import {
  AGENT_SLUG,
  DEAL,
  DEFAULT_CONFIG,
  PRINCIPAL_TITLE,
  profileFor,
} from "./scenario";

export const A2A_VERSION = "1.0";
export const OFFER_MEDIA_TYPE = "application/vnd.smartsign.offer+json";
export const MAX_ROUNDS = 10;

export function agentCard(party: Party, origin: string) {
  const p = profileFor(party);
  const url = `${origin}/a2a/${AGENT_SLUG[party]}`;
  return {
    name: p.agentName,
    description: `${p.role} for ${p.org}. ${p.tagline} Negotiates ${DEAL.subject.toLowerCase()} agreements under a signed delegation from its principal.`,
    supportedInterfaces: [
      { url, protocolBinding: "JSONRPC", protocolVersion: A2A_VERSION },
    ],
    provider: { organization: p.org, url: origin },
    version: "1.0.0",
    documentationUrl: `${origin}/#protocol`,
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain", OFFER_MEDIA_TYPE],
    defaultOutputModes: ["text/plain", OFFER_MEDIA_TYPE],
    skills: [
      {
        id: "negotiate-capacity",
        name: "Negotiate inference capacity",
        description:
          "Send a standing offer (and the public transcript so far) as a data " +
          `part with mediaType ${OFFER_MEDIA_TYPE}; receive this agent's move: ` +
          "open, counter, accept, or walk, with a full set of terms.",
        tags: ["negotiation", "contracts", "procurement", "smartsign"],
        examples: [
          '{"offer":{"pricePerMillionTokens":8,"monthlyVolumeMTokens":1000,"latencySLAms":250,"uptimeSLApct":99.9,"termMonths":12},"transcript":[]}',
        ],
      },
    ],
    // SmartSign extension: who this agent is, and who it answers to.
    metadata: {
      "smartsign/agentDid": agentDid(party),
      "smartsign/principalDid": principalDid(party),
      "smartsign/principal": `${PRINCIPAL_TITLE[party]}, ${p.org}`,
      "smartsign/verify": `${origin}/api/verify`,
    },
  };
}

// ---- wire shapes -------------------------------------------------------------

interface Part {
  text?: string;
  data?: unknown;
  mediaType?: string;
}

interface A2AMessage {
  role: "ROLE_USER" | "ROLE_AGENT";
  messageId: string;
  contextId?: string;
  parts: Part[];
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface OfferPayload {
  round?: number;
  offer?: DealTerms | null;
  transcript?: PublicMove[];
}

function rpcError(
  id: JsonRpcRequest["id"],
  code: number,
  message: string
): JsonRpcResponse {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

const TERM_KEYS: (keyof DealTerms)[] = [
  "pricePerMillionTokens",
  "monthlyVolumeMTokens",
  "latencySLAms",
  "uptimeSLApct",
  "termMonths",
];

function parseTerms(raw: unknown): DealTerms | null {
  if (!raw || typeof raw !== "object") return null;
  const out = {} as DealTerms;
  for (const k of TERM_KEYS) {
    const v = Number((raw as Record<string, unknown>)[k]);
    if (!Number.isFinite(v)) return null;
    out[k] = v;
  }
  return out;
}

function parseTranscript(raw: unknown): PublicMove[] {
  if (!Array.isArray(raw)) return [];
  const out: PublicMove[] = [];
  for (const [i, m] of raw.slice(0, MAX_ROUNDS).entries()) {
    const terms = parseTerms((m as PublicMove)?.terms);
    const party = (m as PublicMove)?.party;
    if (!terms || (party !== "buyer" && party !== "vendor")) continue;
    const action = (m as PublicMove).action;
    out.push({
      round: i + 1,
      party,
      action: ["open", "counter", "accept", "walk"].includes(action)
        ? action
        : "counter",
      terms,
      message: String((m as PublicMove).message ?? "").slice(0, 600),
    });
  }
  return out;
}

/** Builds the SendMessage request one agent sends to its counterparty. */
export function offerRequest(
  contextId: string,
  round: number,
  offer: DealTerms | null,
  transcript: PublicMove[],
  lastMessage: string | null
): JsonRpcRequest {
  const data: OfferPayload = { round, offer, transcript };
  return {
    jsonrpc: "2.0",
    id: `${contextId}-r${round}`,
    method: "SendMessage",
    params: {
      message: {
        role: "ROLE_USER",
        messageId: `${contextId}-r${round}-req`,
        contextId,
        parts: [
          {
            text:
              lastMessage ??
              "We would like a quote for reserved inference capacity. Please open with your terms.",
          },
          { data, mediaType: OFFER_MEDIA_TYPE },
        ],
      } satisfies A2AMessage,
    },
  };
}

export interface A2AResult {
  response: JsonRpcResponse;
  /** Private to the agent's own side. Never serialized onto the wire. */
  internal?: { move: AgentMove; blocks: PolicyBlock[] };
}

/**
 * Handles one JSON-RPC request addressed to an agent. The HTTP route and the
 * in-process orchestrator both go through here, so the public endpoint behaves
 * exactly like the demo does.
 */
export async function handleA2A(
  party: Party,
  req: JsonRpcRequest,
  opts: { bounds?: Bounds } = {}
): Promise<A2AResult> {
  if (!req || req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return { response: rpcError(req?.id, -32600, "Invalid JSON-RPC request") };
  }
  if (req.method !== "SendMessage") {
    return {
      response: rpcError(
        req.id,
        -32601,
        `Method not found: ${req.method}. This agent supports SendMessage.`
      ),
    };
  }

  const message = (req.params?.message ?? null) as A2AMessage | null;
  if (!message || !Array.isArray(message.parts)) {
    return { response: rpcError(req.id, -32602, "params.message.parts is required") };
  }
  const dataPart = message.parts.find((p) => p && typeof p.data === "object");
  const payload = (dataPart?.data ?? {}) as OfferPayload;

  const transcript = parseTranscript(payload.transcript);
  const offer = payload.offer ? parseTerms(payload.offer) : null;
  if (payload.offer && !offer) {
    return {
      response: rpcError(req.id, -32602, "offer must carry all five numeric terms"),
    };
  }
  const round = transcript.length + 1;
  if (round > MAX_ROUNDS) {
    return { response: rpcError(req.id, -32602, "negotiation window exhausted") };
  }

  const { move, blocks } = await getAgentMove(party, {
    round,
    totalRounds: MAX_ROUNDS,
    standingTerms: offer,
    history: transcript,
    bounds: opts.bounds ?? DEFAULT_CONFIG[party],
  });

  const contextId = message.contextId ?? `ctx-${crypto.randomUUID().slice(0, 8)}`;
  const reply: A2AMessage = {
    role: "ROLE_AGENT",
    messageId: `${contextId}-r${round}-${AGENT_SLUG[party]}`,
    contextId,
    parts: [
      { text: move.message },
      {
        data: {
          round,
          action: move.action,
          terms: move.terms,
          totalContractValue: tcvOf(move.terms),
          agentDid: agentDid(party),
        },
        mediaType: OFFER_MEDIA_TYPE,
      },
    ],
  };

  return {
    response: { jsonrpc: "2.0", id: req.id ?? null, result: { message: reply } },
    internal: { move, blocks },
  };
}
