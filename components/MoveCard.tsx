import type { AgentMove, DealTerms } from "@/lib/types";
import { TERM_FIELDS } from "@/lib/format";
import { profileFor } from "@/lib/scenario";

export function MoveCard({
  move,
  prevTerms,
}: {
  move: AgentMove;
  prevTerms: DealTerms | null;
}) {
  const agent = profileFor(move.party);

  return (
    <div className={`move move--${move.party}`}>
      <div className="move-head">
        <span className="move-round">R{move.round}</span>
        <span className="move-agent">{agent.agentName}</span>
        <span className="move-action" data-a={move.action}>
          {move.action}
        </span>
        <span className="move-spacer" />
      </div>

      <div className="move-msg">{move.message}</div>

      <div className="move-terms">
        {TERM_FIELDS.map((f) => {
          const val = move.terms[f.key];
          const prev = prevTerms ? prevTerms[f.key] : undefined;
          const changed = prev !== undefined && prev !== val;
          const dir = changed ? (val > (prev as number) ? "▲" : "▼") : null;
          return (
            <div
              className={`term ${changed ? "term--changed" : ""}`}
              key={f.key}
            >
              <div className="tk">{f.label}</div>
              <div className="tv">
                {f.render(val)}
                {dir && <span className="delta">{dir}</span>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="move-reasoning">
        <span className="reasoning-tag">PRIVATE</span>
        <span className="reasoning-text">{move.reasoning}</span>
      </div>
    </div>
  );
}
