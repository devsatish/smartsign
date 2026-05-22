// Server-only: orchestrates the alternating negotiation between the two agents.

import type { AgentMove, DealTerms, Party, StreamEvent } from "./types";
import { tcvOf } from "./format";
import { profileFor } from "./scenario";
import { getAgentMove } from "./agents";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface NegotiationResult {
  outcome: "agreed" | "failed";
  terms?: DealTerms;
  rounds: number;
}

/** Hard ceiling on rounds. Agents normally converge well before this. */
const MAX_ROUNDS = 10;

/**
 * Runs the negotiation. The vendor opens; agents then alternate. Each move is
 * streamed to the caller via `emit`. Returns the agreed terms, or a failure.
 */
export async function runNegotiation(
  emit: (e: StreamEvent) => Promise<void>
): Promise<NegotiationResult> {
  const moves: AgentMove[] = [];
  let standing: DealTerms | null = null;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const party: Party = round % 2 === 1 ? "vendor" : "buyer";
    const agent = profileFor(party).agentName;

    await emit({
      type: "status",
      phase: "negotiating",
      text:
        round === 1
          ? `${agent} is preparing an opening offer…`
          : `${agent} is evaluating the standing offer…`,
    });
    // A brief beat so the audience can register whose turn it is.
    await sleep(650);

    const move = await getAgentMove(party, {
      round,
      totalRounds: MAX_ROUNDS,
      standingTerms: standing,
      history: moves,
    });
    moves.push(move);
    await emit({ type: "move", move });
    await sleep(900);

    if (move.action === "accept" && standing) {
      await emit({
        type: "agreement",
        terms: standing,
        tcv: tcvOf(standing),
        rounds: round,
      });
      return { outcome: "agreed", terms: standing, rounds: round };
    }

    if (move.action === "walk") {
      await emit({
        type: "negotiation_failed",
        reason: move.message,
        by: party,
      });
      return { outcome: "failed", rounds: round };
    }

    standing = move.terms;
  }

  await emit({
    type: "negotiation_failed",
    reason:
      "The agents exhausted the negotiation window without converging on terms.",
    by: "buyer",
  });
  return { outcome: "failed", rounds: MAX_ROUNDS };
}
