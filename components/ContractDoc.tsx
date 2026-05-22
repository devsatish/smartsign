import type { Contract, Party, SignatureRecord } from "@/lib/types";
import { usd0 } from "@/lib/format";
import { IconCheck } from "./icons";

function trunc(s: string, head = 12, tail = 10): string {
  return s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s;
}

function SignBlock({
  party,
  contract,
  sig,
  pending,
}: {
  party: Party;
  contract: Contract;
  sig: SignatureRecord | undefined;
  pending: boolean;
}) {
  const cp = party === "buyer" ? contract.buyer : contract.vendor;

  if (!sig) {
    return (
      <div className={`sign-block sign-block--${party}`}>
        <div className="sign-waiting">
          <span className={`sign-pending-dot ${pending ? "active" : ""}`} />
          {pending ? "Signing the agreement…" : "Awaiting agent signature"}
        </div>
      </div>
    );
  }

  return (
    <div className={`sign-block sign-block--${party} sign-block--filled`}>
      <div className="sign-head">
        <div>
          <div className="sign-name">{cp.agentName}</div>
          <div className="sign-by">on behalf of {cp.org}</div>
        </div>
        {sig.verified && (
          <span className="sign-verified">
            <IconCheck size={13} />
            VERIFIED
          </span>
        )}
      </div>
      <div className="sig-rows">
        <div className="sig-row">
          <span className="sk">Scheme</span>
          <span className="sv">{sig.algorithm}</span>
        </div>
        <div className="sig-row">
          <span className="sk">Key fp</span>
          <span className="sv">{trunc(sig.publicKeyFingerprint, 14, 12)}</span>
        </div>
        <div className="sig-row">
          <span className="sk">Sig</span>
          <span className="sv">{trunc(sig.signature, 16, 14)}</span>
        </div>
        <div className="sig-row">
          <span className="sk">Signed</span>
          <span className="sv">
            {new Date(sig.signedAt).toISOString().replace("T", " ").slice(0, 19)}Z
          </span>
        </div>
      </div>
    </div>
  );
}

export function ContractDoc({
  contract,
  signatures,
  pendingParty,
}: {
  contract: Contract;
  signatures: SignatureRecord[];
  pendingParty: Party | null;
}) {
  const buyerSig = signatures.find((s) => s.party === "buyer");
  const vendorSig = signatures.find((s) => s.party === "vendor");

  return (
    <article className="contract">
      <div className="contract-edge" />
      <div className="contract-body">
        <div className="contract-top">
          <div>
            <h1 className="contract-title">{contract.title}</h1>
            <div className="contract-protocol">{contract.protocol}</div>
          </div>
          <div className="contract-id">
            <div className="cid">{contract.id}</div>
            <div className="cdate">EFFECTIVE {contract.effectiveDate}</div>
          </div>
        </div>

        <div className="contract-parties">
          <div className="cparty cparty--buyer">
            <div className="crole">Buyer</div>
            <div className="corg">{contract.buyer.org}</div>
            <div className="cagent">
              agent {contract.buyer.agentName} · {contract.buyer.walletId}
            </div>
          </div>
          <div className="cparty cparty--vendor">
            <div className="crole">Vendor</div>
            <div className="corg">{contract.vendor.org}</div>
            <div className="cagent">
              agent {contract.vendor.agentName} · {contract.vendor.walletId}
            </div>
          </div>
        </div>

        <p className="contract-recital">{contract.recital}</p>

        <div className="contract-economics">
          <div className="ceco">
            <div className="eck">Monthly value</div>
            <div className="ecv">{usd0(contract.economics.monthlyValue)}</div>
          </div>
          <div className="ceco">
            <div className="eck">First MPP settlement</div>
            <div className="ecv">{usd0(contract.economics.firstSettlement)}</div>
          </div>
          <div className="ceco ceco--tcv">
            <div className="eck">Total contract value</div>
            <div className="ecv">{usd0(contract.economics.tcv)}</div>
          </div>
        </div>

        <div className="clauses">
          {contract.clauses.map((c) => (
            <div className="clause" key={c.n}>
              <div className="clause-n">{String(c.n).padStart(2, "0")}</div>
              <div>
                <div className="clause-head">{c.heading}</div>
                <div className="clause-body">{c.body}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="sign-row">
          <SignBlock
            party="buyer"
            contract={contract}
            sig={buyerSig}
            pending={pendingParty === "buyer"}
          />
          <SignBlock
            party="vendor"
            contract={contract}
            sig={vendorSig}
            pending={pendingParty === "vendor"}
          />
        </div>
      </div>
    </article>
  );
}
