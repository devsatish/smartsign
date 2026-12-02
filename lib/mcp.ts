// Server-only: SmartSign as an MCP server, so any MCP-capable agent can
// discover the signing agents, check what they are authorized to commit to,
// negotiate a turn, and verify an executed agreement.
//
// Stateless JSON-RPC over HTTP. Speaks the current MCP revision (2026-07-28:
// `server/discover`, no sessions) and still answers `initialize` so clients on
// the previous revisions can connect.

import { handleA2A, offerRequest } from "./a2a";
import { agentDid, issueDelegation, principalDid } from "./delegation";
import { verifyEnvelope } from "./envelope";
import { didOf } from "./identity";
import {
  AGENT_SLUG,
  DEAL,
  DEFAULT_CONFIG,
  DEFAULT_GUARDRAIL_THRESHOLD,
  PRINCIPAL_TITLE,
  partyOfSlug,
  profileFor,
} from "./scenario";
import type { DealTerms, Party } from "./types";

export const MCP_CURRENT = "2026-07-28";
const MCP_LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SERVER_INFO = { name: "smartsign", title: "SmartSign", version: "0.2.0" };

const TERMS_SCHEMA = {
  type: "object",
  description: "A full set of deal terms.",
  properties: {
    pricePerMillionTokens: { type: "number", description: "USD per 1M tokens" },
    monthlyVolumeMTokens: { type: "number", description: "Millions of tokens per month" },
    latencySLAms: { type: "number", description: "Guaranteed p99 latency, ms" },
    uptimeSLApct: { type: "number", description: "Guaranteed uptime, percent" },
    termMonths: { type: "number", description: "Contract length, months" },
  },
  required: [
    "pricePerMillionTokens",
    "monthlyVolumeMTokens",
    "latencySLAms",
    "uptimeSLApct",
    "termMonths",
  ],
};

const AGENT_ARG = {
  type: "string",
  enum: ["atlas", "nimbus"],
  description: "atlas = buyer agent (Meridian Robotics); nimbus = vendor agent (Cirrus Compute)",
};

export const TOOLS = [
  {
    name: "list_agents",
    title: "List signing agents",
    description:
      "List the agents reachable through SmartSign: who they act for, their persistent DID, their A2A endpoint, and the public limits of their signing authority.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: "check_signing_authority",
    title: "Check signing authority",
    description:
      "Before negotiating, check whether an agent is authorized to sign a deal of a given total contract value, and whether a human co-signature would be required.",
    inputSchema: {
      type: "object",
      properties: {
        agent: AGENT_ARG,
        totalContractValue: { type: "number", description: "USD" },
      },
      required: ["agent", "totalContractValue"],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "negotiate_turn",
    title: "Negotiate one turn",
    description:
      `Put an offer for ${DEAL.subject.toLowerCase()} to an agent and get its move back (open, counter, accept, or walk). ` +
      "Omit `offer` to ask the agent to open. Pass the public transcript so far to continue a negotiation. Runs a live model call.",
    inputSchema: {
      type: "object",
      properties: {
        agent: AGENT_ARG,
        offer: TERMS_SCHEMA,
        transcript: {
          type: "array",
          description: "Earlier moves, oldest first.",
          items: {
            type: "object",
            properties: {
              party: { type: "string", enum: ["buyer", "vendor"] },
              action: { type: "string", enum: ["open", "counter", "accept", "walk"] },
              terms: TERMS_SCHEMA,
              message: { type: "string" },
            },
            required: ["party", "action", "terms"],
          },
        },
      },
      required: ["agent"],
    },
  },
  {
    name: "verify_envelope",
    title: "Verify an agreement envelope",
    description:
      "Independently verify an executed SmartSign envelope: contract hash, audit trail, notary seal, each agent's signature, the delegation behind it, any required human co-signature, and the payment mandate.",
    inputSchema: {
      type: "object",
      properties: {
        envelope: { type: "object", description: "The envelope JSON." },
      },
      required: ["envelope"],
    },
    annotations: { readOnlyHint: true },
  },
];

export function describeAgent(party: Party, origin: string) {
  const p = profileFor(party);
  const d = issueDelegation(party, DEFAULT_CONFIG[party], {
    origin,
    humanCosignAbove: party === "buyer" ? DEFAULT_GUARDRAIL_THRESHOLD : null,
  });
  return {
    agent: AGENT_SLUG[party],
    name: p.agentName,
    role: p.role,
    organization: p.org,
    did: agentDid(party),
    principal: { title: PRINCIPAL_TITLE[party], did: principalDid(party) },
    a2a: {
      endpoint: `${origin}/a2a/${AGENT_SLUG[party]}`,
      card: `${origin}/a2a/${AGENT_SLUG[party]}/.well-known/agent-card.json`,
    },
    authority: d.authority,
  };
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  origin: string
): Promise<unknown> {
  switch (name) {
    case "list_agents":
      return {
        agents: (["buyer", "vendor"] as Party[]).map((p) => describeAgent(p, origin)),
        notaryDid: didOf("notary"),
      };
    case "check_signing_authority": {
      const party = partyOfSlug(String(args.agent));
      const tcv = Number(args.totalContractValue);
      if (!party || !Number.isFinite(tcv)) throw new Error("agent and totalContractValue are required");
      const a = describeAgent(party, origin).authority;
      return {
        agent: AGENT_SLUG[party],
        totalContractValue: tcv,
        authorizedToSign: tcv <= a.maxCommitment,
        maxCommitment: a.maxCommitment,
        humanCosignRequired: a.humanCosignAbove !== null && tcv > a.humanCosignAbove,
        humanCosignAbove: a.humanCosignAbove,
        note: "Public authority only. The agent also has private limits it will not disclose.",
      };
    }
    case "negotiate_turn": {
      const party = partyOfSlug(String(args.agent));
      if (!party) throw new Error("agent must be 'atlas' or 'nimbus'");
      const transcript = Array.isArray(args.transcript) ? args.transcript : [];
      const req = offerRequest(
        `mcp-${crypto.randomUUID().slice(0, 8)}`,
        transcript.length + 1,
        (args.offer as DealTerms | undefined) ?? null,
        transcript as never,
        null
      );
      const { response } = await handleA2A(party, req);
      if (response.error) throw new Error(response.error.message);
      const parts = (response.result as { message: { parts: { text?: string; data?: unknown }[] } })
        .message.parts;
      return {
        agent: AGENT_SLUG[party],
        message: parts.find((p) => p.text)?.text ?? "",
        ...(parts.find((p) => p.data)?.data as object),
      };
    }
    case "verify_envelope":
      return verifyEnvelope(args.envelope);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

interface Rpc {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface McpReply {
  status: number;
  body: unknown | null;
}

export async function handleMcp(
  rpc: Rpc,
  origin: string,
  headerVersion: string | null
): Promise<McpReply> {
  const id = rpc.id ?? null;
  const meta = (rpc.params?._meta ?? {}) as Record<string, unknown>;
  const modern =
    headerVersion === MCP_CURRENT ||
    meta["io.modelcontextprotocol/protocolVersion"] === MCP_CURRENT ||
    rpc.method === "server/discover";
  const ok = (result: Record<string, unknown>, list = false): McpReply => ({
    status: 200,
    body: {
      jsonrpc: "2.0",
      id,
      result: modern
        ? {
            resultType: "complete",
            ...result,
            ...(list ? { ttlMs: 300_000, cacheScope: "public" } : {}),
          }
        : result,
    },
  });
  const fail = (code: number, message: string, status = 200): McpReply => ({
    status,
    body: { jsonrpc: "2.0", id, error: { code, message } },
  });

  if (rpc.jsonrpc !== "2.0" || typeof rpc.method !== "string") {
    return fail(-32600, "Invalid JSON-RPC request", 400);
  }
  // Notifications get no body.
  if (rpc.id === undefined) return { status: 202, body: null };

  switch (rpc.method) {
    case "server/discover":
      return ok(
        {
          supportedVersions: [MCP_CURRENT, ...MCP_LEGACY],
          capabilities: { tools: {} },
          instructions:
            "SmartSign lets agents negotiate, sign, and verify agreements under human-delegated authority.",
          _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
        },
        true
      );
    case "initialize": {
      const asked = String(rpc.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: MCP_LEGACY.includes(asked) ? asked : MCP_LEGACY[0],
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions:
          "SmartSign lets agents negotiate, sign, and verify agreements under human-delegated authority.",
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS }, true);
    case "tools/call": {
      const name = String(rpc.params?.name ?? "");
      const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
      if (!TOOLS.some((t) => t.name === name)) {
        return fail(-32602, `Unknown tool: ${name}`);
      }
      try {
        const out = await callTool(name, args, origin);
        return ok({
          content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
          structuredContent: out,
          isError: false,
        });
      } catch (e) {
        return ok({
          content: [
            { type: "text", text: e instanceof Error ? e.message : "Tool failed" },
          ],
          isError: true,
        });
      }
    }
    default:
      return fail(-32601, `Method not found: ${rpc.method}`, modern ? 404 : 200);
  }
}
