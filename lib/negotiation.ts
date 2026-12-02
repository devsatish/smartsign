// Server-only: orchestrates the alternating negotiation between the two agents.
//
// Each turn is an A2A `SendMessage` exchange: the side that just moved sends
// its offer to the counterparty's agent endpoint and gets a move back. The
// orchestrator dispatches those requests in-process (no network hop between
// two functions of the same deployment), but through the same handler that
// serves the public /a2a/<agent> endpoints.

import type {
  AgentMove,
  DealTerms,
  Party,
  ScenarioConfig,
  StreamEvent,
} from "./types";
import { tcvOf } from "./format";
import { AGENT_SLUG, profileFor } from "./scenario";
import { handleA2A, offerRequest, MAX_ROUNDS } from "./a2a";
import type { PublicMove } from "./agents";
import { agentDid } from "./delegation";
import { hashOf } from "./identity";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface NegotiationResult {
  outcome: "agreed" | "failed";
  terms?: DealTerms;
  rounds: number;
  transcript: PublicMove[];
}

type Audit = (
  type: string,
  actor: string,
  summary: string,
  data?: Record<string, unknown>
) => Promise<void>;

/**
 * Runs the negotiation. The vendor opens; agents then alternate. Each move is
 * streamed to the caller via `emit` and recorded on the audit trail.
 */
export async function runNegotiation(
  emit: (e: StreamEvent) => Promise<void>,
  opts: { config: ScenarioConfig; contextId: string; audit: Audit }
): Promise<NegotiationResult> {
  const { config, contextId, audit } = opts;
  const transcript: PublicMove[] = [];
  let standing: DealTerms | null = null;
  let lastMessage: string | null = null;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const party: Party = round % 2 === 1 ? "vendor" : "buyer";
    const other: Party = party === "buyer" ? "vendor" : "buyer";
    const agent = profileFor(party).agentName;

    await emit({
      type: "status",
      phase: "negotiating",
      text:
        round === 1
          ? `${agent} is writing its opening offer…`
          : `${agent} is considering the offer…`,
    });
    // A brief beat so the audience can register whose turn it is.
    await sleep(500);

    const request = offerRequest(contextId, round, standing, transcript, lastMessage);
    const started = Date.now();
    const { response, internal } = await handleA2A(party, request, {
      bounds: config[party],
    });
    if (!internal) {
      throw new Error(response.error?.message ?? `${agent} did not respond`);
    }
    const move: AgentMove = { ...internal.move, round };

    await emit({
      type: "a2a",
      trace: {
        round,
        from: profileFor(other).agentName,
        to: agent,
        endpoint: `/a2a/${AGENT_SLUG[party]}`,
        request,
        response,
        ms: Date.now() - started,
      },
    });

    for (const block of internal.blocks) {
      await emit({ type: "policy_block", block: { ...block, round } });
      await audit(
        "policy.blocked",
        agentDid(party),
        `${agent}'s policy engine blocked a move before it was sent`,
        {
          round,
          // The counterparty learns that a block happened, not what the limit is.
          attemptedDigest: hashOf(block.attempted),
          rules: block.violations.length,
        }
      );
    }

    transcript.push({
      round,
      party,
      action: move.action,
      terms: move.terms,
      message: move.message,
    });
    await emit({ type: "move", move });
    await audit(
      `negotiation.${move.action}`,
      agentDid(party),
      `${agent} ${move.action === "open" ? "opened" : move.action === "counter" ? "countered" : move.action === "accept" ? "accepted" : "walked away"} in round ${round}`,
      {
        round,
        terms: move.terms,
        tcv: tcvOf(move.terms),
        message: move.message,
        // Private reasoning stays private: only its digest is on the record.
        reasoningDigest: hashOf(move.reasoning),
      }
    );
    await sleep(700);

    if (move.action === "accept" && standing) {
      await emit({
        type: "agreement",
        terms: standing,
        tcv: tcvOf(standing),
        rounds: round,
      });
      return { outcome: "agreed", terms: standing, rounds: round, transcript };
    }

    if (move.action === "walk") {
      await emit({
        type: "negotiation_failed",
        reason: move.message,
        by: party,
      });
      return { outcome: "failed", rounds: round, transcript };
    }

    standing = move.terms;
    lastMessage = move.message;
  }

  await emit({
    type: "negotiation_failed",
    reason:
      "The agents exhausted the negotiation window without converging on terms.",
    by: "buyer",
  });
  return { outcome: "failed", rounds: MAX_ROUNDS, transcript };
}
