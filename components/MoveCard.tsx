import type { AgentMove, DealTerms, PolicyBlock } from "@/lib/types";
import { TERM_FIELDS } from "@/lib/format";
import { profileFor } from "@/lib/scenario";
import { IconLock, IconShield } from "./icons";

const ACTION: Record<AgentMove["action"], string> = {
  open: "Opening offer",
  counter: "Counter-offer",
  accept: "Accepted",
  walk: "Walked away",
};

/** One turn in the negotiation thread. Buyer turns sit left, vendor right. */
export function MoveCard({
  move,
  prevTerms,
  blocks,
  latest,
}: {
  move: AgentMove;
  prevTerms: DealTerms | null;
  blocks: PolicyBlock[];
  latest: boolean;
}) {
  const agent = profileFor(move.party);
  const other = profileFor(move.party === "buyer" ? "vendor" : "buyer");

  return (
    <li className={`msg msg--${move.party} ${latest ? "msg--latest" : ""}`}>
      <div className="msg-avatar" aria-hidden>
        {agent.agentName.charAt(0)}
      </div>
      <div className="msg-card">
        <div className="msg-head">
          <b>{agent.agentName}</b>
          <span className="msg-action" data-a={move.action}>
            {ACTION[move.action]}
          </span>
          <span className="msg-round">Round {move.round}</span>
        </div>

        {blocks.map((b, i) => (
          <div className="msg-blocked" key={i}>
            <IconShield size={14} />
            <span>
              <b>First attempt blocked.</b> {agent.agentName} tried to{" "}
              {b.action === "accept" ? "accept" : "offer"} terms where{" "}
              {b.violations.map((v) => v.text).join("; ")}. That breaks its
              limits, so the offer was never sent.
            </span>
          </div>
        ))}

        <p className="msg-text">{move.message}</p>

        {move.action !== "walk" && (
          <div className="msg-terms">
            {TERM_FIELDS.map((f) => {
              const val = move.terms[f.key];
              const prev = prevTerms ? prevTerms[f.key] : undefined;
              const changed = prev !== undefined && prev !== val;
              return (
                <div className={`mt ${changed ? "mt--changed" : ""}`} key={f.key}>
                  <span>{f.shortLabel}</span>
                  <b>{f.short(val)}</b>
                  {changed && (
                    <em>
                      {val > (prev as number) ? "↑" : "↓"} was {f.short(prev as number)}
                    </em>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <p className="msg-note">
          <IconLock size={12} />
          <span>
            <b>Private note, hidden from {other.agentName}.</b> {move.reasoning}
          </span>
        </p>
      </div>
    </li>
  );
}
