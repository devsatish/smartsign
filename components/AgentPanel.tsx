import type { AgentProfile } from "@/lib/scenario";
import { LIMIT_FIELDS, mandateFor } from "@/lib/scenario";
import type { Bounds, DealTerms, Delegation } from "@/lib/types";
import { TERM_FIELDS, usd0 } from "@/lib/format";
import { shortDid } from "@/lib/directory";
import { IconLock } from "./icons";

export interface AgentStatus {
  text: string;
  tone: "idle" | "live" | "buyer" | "vendor" | "done";
}

export function AgentPanel({
  profile,
  bounds,
  onBoundsChange,
  editable,
  counterpartyName,
  status,
  offer,
  wallet,
  walletTone,
  did,
  principalTitle,
  delegation,
  blockedMoves,
}: {
  profile: AgentProfile;
  bounds: Bounds;
  onBoundsChange: (b: Bounds) => void;
  editable: boolean;
  counterpartyName: string;
  status: AgentStatus;
  offer: DealTerms | null;
  wallet: number;
  walletTone: "idle" | "up" | "down";
  did: string | null;
  principalTitle: string;
  delegation: Delegation | null;
  blockedMoves: number;
}) {
  const mandate = mandateFor(profile.party, bounds);
  const style = mandate.directives
    .filter((d) => !d.startsWith("HARD"))
    .map((d) => d.slice(d.indexOf(":") + 1).trim());

  return (
    <aside className={`agent agent--${profile.party}`}>
      <header className="agent-top">
        <div className="agent-avatar">{profile.agentName.charAt(0)}</div>
        <div>
          <div className="agent-name">{profile.agentName}</div>
          <div className="agent-org">
            {profile.party === "buyer" ? "Buys for" : "Sells for"} {profile.org}
          </div>
        </div>
        <span className="agent-status" data-tone={status.tone}>
          <i />
          {status.text}
        </span>
      </header>

      <section className="agent-sec">
        <h4>What it is allowed to do</h4>
        <dl className="facts">
          <div>
            <dt>Authorized by</dt>
            <dd>{principalTitle}</dd>
          </div>
          {delegation ? (
            <>
              <div>
                <dt>Can sign deals up to</dt>
                <dd>{usd0(delegation.authority.maxCommitment)}</dd>
              </div>
              <div>
                <dt>Needs a person to approve</dt>
                <dd>
                  {delegation.authority.humanCosignAbove === null
                    ? "Never"
                    : `Over ${usd0(delegation.authority.humanCosignAbove)}`}
                </dd>
              </div>
            </>
          ) : (
            <div>
              <dt>Authorization</dt>
              <dd className="dim">Signed when the deal starts</dd>
            </div>
          )}
          <div>
            <dt>Agent ID</dt>
            <dd>
              <code title={did ?? undefined}>{shortDid(did)}</code>
            </dd>
          </div>
        </dl>
      </section>

      <section className="agent-sec">
        <h4>
          Limits it cannot cross
          {blockedMoves > 0 && (
            <span className="blocked-count">{blockedMoves} blocked</span>
          )}
        </h4>
        <div className="limits">
          {LIMIT_FIELDS[profile.party].map((f) => {
            const value = bounds[f.key]?.[f.side];
            return (
              <label className="limit" key={`${f.key}-${f.side}`}>
                <span>{f.label}</span>
                <span className="limit-input">
                  {f.prefix && <i>{f.prefix}</i>}
                  <input
                    type="number"
                    value={value ?? ""}
                    step={f.step}
                    min={f.range[0]}
                    max={f.range[1]}
                    disabled={!editable}
                    onChange={(e) => {
                      const n = e.target.valueAsNumber;
                      onBoundsChange({
                        ...bounds,
                        [f.key]: {
                          ...bounds[f.key],
                          [f.side]: Number.isFinite(n) ? n : undefined,
                        },
                      });
                    }}
                  />
                  {f.suffix && <i>{f.suffix}</i>}
                </span>
              </label>
            );
          })}
        </div>
        <p className="agent-private">
          <IconLock size={12} />
          {counterpartyName} never sees these.
          {editable ? " You can change them before the deal starts." : ""}
        </p>
        <details className="agent-style">
          <summary>How it negotiates</summary>
          <ul>
            {style.map((line, i) => (
              <li key={i}>{line.charAt(0).toUpperCase() + line.slice(1)}</li>
            ))}
          </ul>
        </details>
      </section>

      <section className="agent-sec">
        <h4>{offer ? "Its latest offer" : "No offer yet"}</h4>
        {offer && (
          <dl className="facts facts--offer">
            {TERM_FIELDS.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{f.render(offer[f.key])}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <footer className="agent-wallet">
        <span>Wallet balance</span>
        <b className={walletTone === "idle" ? "" : walletTone}>{usd0(wallet)}</b>
      </footer>
    </aside>
  );
}
