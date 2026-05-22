import type { AgentProfile, AgentMandate } from "@/lib/scenario";
import type { DealTerms } from "@/lib/types";
import { TERM_FIELDS, usd0 } from "@/lib/format";
import { IconLock, IconSpark, IconCoin } from "./icons";

export interface AgentStatus {
  text: string;
  tone: "idle" | "live" | "buyer" | "vendor" | "done";
}

export function AgentPanel({
  profile,
  mandate,
  counterpartyName,
  status,
  offer,
  wallet,
  walletTone,
}: {
  profile: AgentProfile;
  mandate: AgentMandate;
  counterpartyName: string;
  status: AgentStatus;
  offer: DealTerms | null;
  wallet: number;
  walletTone: "idle" | "up" | "down";
}) {
  const sideLabel = profile.party === "buyer" ? "Buyer-side agent" : "Vendor-side agent";
  const live = status.tone === "live";
  const toned = ["buyer", "vendor", "done"].includes(status.tone);

  return (
    <aside className={`agent-panel agent-panel--${profile.party}`}>
      <div className="agent-head">
        <div className="agent-avatar">{profile.agentName.charAt(0)}</div>
        <div className="agent-meta">
          <div className="agent-side">{sideLabel}</div>
          <div className="agent-name">{profile.agentName}</div>
          <div className="agent-org">{profile.org}</div>
          <div className="agent-role">{profile.role}</div>
        </div>
      </div>

      <div
        className="status-pill"
        data-live={live ? "1" : undefined}
        data-tone={toned ? status.tone : undefined}
      >
        <span className="dot" />
        <span>{status.text}</span>
      </div>

      <div className="panel-section">
        <div className="section-label">
          <IconSpark size={11} />
          Offer on the table
        </div>
        {offer ? (
          <div className="offer-grid">
            {TERM_FIELDS.map((f) => (
              <div className="offer-cell" key={f.key}>
                <div className="k">{f.label}</div>
                <div className="v">{f.render(offer[f.key])}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="offer-empty">No offer submitted yet.</div>
        )}
      </div>

      <div className="panel-section">
        <div className="section-label">
          <span className="lock">
            <IconLock size={12} />
          </span>
          Confidential mandate
        </div>
        <div className="mandate-obj">{mandate.objective}</div>
        <ul className="mandate-list">
          {mandate.directives.map((d, i) => {
            const colon = d.indexOf(":");
            const head = colon > 0 ? d.slice(0, colon + 1) : "";
            const rest = colon > 0 ? d.slice(colon + 1) : d;
            return (
              <li key={i}>
                {head && <b>{head}</b>}
                {rest}
              </li>
            );
          })}
        </ul>
        <div className="mandate-hidden">
          <IconLock size={11} />
          Never disclosed to {counterpartyName}
        </div>
      </div>

      <div className="panel-section">
        <div className="section-label">
          <IconCoin size={11} />
          MPP wallet
        </div>
        <div className="wallet">
          <span className="wallet-id">{profile.walletId}</span>
          <span
            className={`wallet-balance ${walletTone === "idle" ? "" : walletTone}`}
          >
            {usd0(wallet)}
          </span>
        </div>
      </div>
    </aside>
  );
}
