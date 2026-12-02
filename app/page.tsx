"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type {
  A2ATrace,
  AgentMove,
  Approval,
  AuditEvent,
  Bounds,
  Contract,
  DealRecord,
  DealTerms,
  Envelope,
  EnvelopeParty,
  ExecutionReceipt,
  MppStep,
  Party,
  PolicyBlock,
  ScenarioConfig,
  SealedDraft,
  SignatureRecord,
  StreamEvent,
} from "@/lib/types";
import { streamEvents } from "@/lib/sse-client";
import {
  BUYER_PROFILE,
  VENDOR_PROFILE,
  DEFAULT_CONFIG,
  DEFAULT_GUARDRAIL_THRESHOLD,
  PRINCIPAL_TITLE,
} from "@/lib/scenario";
import type { Directory } from "@/lib/directory";
import { LAST_ENVELOPE_KEY } from "@/lib/envelope-client";
import { ConvergenceChart } from "@/components/ConvergenceChart";
import { TrustPanel } from "@/components/TrustPanel";
import { ProtocolPanel } from "@/components/ProtocolPanel";
import { TERM_FIELDS, usd, usd0 } from "@/lib/format";
import { AgentPanel, type AgentStatus } from "@/components/AgentPanel";
import { MoveCard } from "@/components/MoveCard";
import { ContractDoc } from "@/components/ContractDoc";
import { MppRail } from "@/components/MppRail";
import { ExportBar } from "@/components/ExportBar";
import {
  IconMark,
  IconBolt,
  IconRefresh,
  IconSeal,
  IconPause,
  IconShield,
  IconCheck,
  IconX,
  IconCoin,
} from "@/components/icons";

type Phase =
  | "idle"
  | "negotiating"
  | "drafting"
  | "gate"
  | "finalizing"
  | "executed"
  | "failed";

const PHASES = ["Negotiate", "Write contract", "Approve", "Sign", "Pay"];

type View = "deal" | "trust" | "protocol";

/** One-click setups that show the three outcomes worth seeing. */
const PRESETS: {
  id: string;
  label: string;
  hint: string;
  config: ScenarioConfig;
}[] = [
  {
    id: "balanced",
    label: "Room to agree",
    hint: "Their limits overlap, so expect a deal in five to eight rounds.",
    config: DEFAULT_CONFIG,
  },
  {
    id: "tight",
    label: "Tight budget",
    hint: "Meridian's total budget drops to $80,000. ATLAS has to trade volume or term to fit.",
    config: {
      ...DEFAULT_CONFIG,
      buyer: { ...DEFAULT_CONFIG.buyer, tcv: { max: 80_000 } },
    },
  },
  {
    id: "nodeal",
    label: "No overlap",
    hint: "ATLAS can pay at most $5. NIMBUS cannot go below $5.50. Expect no deal.",
    config: {
      ...DEFAULT_CONFIG,
      buyer: { ...DEFAULT_CONFIG.buyer, pricePerMillionTokens: { max: 5 } },
    },
  },
];

interface GateState {
  decision: "auto" | "approval_required";
  tcv: number;
  threshold: number;
  guardrailEnabled: boolean;
}

export default function Page() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [guardrailEnabled, setGuardrailEnabled] = useState(true);
  const [thresholdInput, setThresholdInput] = useState(
    String(DEFAULT_GUARDRAIL_THRESHOLD)
  );

  const [statusText, setStatusText] = useState("");
  const [moves, setMoves] = useState<AgentMove[]>([]);
  const [agreement, setAgreement] = useState<{
    terms: DealTerms;
    tcv: number;
    rounds: number;
  } | null>(null);
  const [contract, setContract] = useState<Contract | null>(null);
  const [gate, setGate] = useState<GateState | null>(null);
  const [signatures, setSignatures] = useState<SignatureRecord[]>([]);
  const [mppSteps, setMppSteps] = useState<MppStep[]>([]);
  const [wallets, setWallets] = useState({
    buyer: BUYER_PROFILE.walletStart,
    vendor: VENDOR_PROFILE.walletStart,
  });
  const [receipt, setReceipt] = useState<ExecutionReceipt | null>(null);
  const [failure, setFailure] = useState<{ reason: string; by?: Party } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const [view, setView] = useState<View>("deal");
  // Bumped on each new run so per-run panel state starts clean.
  const [runId, setRunId] = useState(0);
  const [config, setConfig] = useState<ScenarioConfig>(DEFAULT_CONFIG);
  const [presetId, setPresetId] = useState<string | null>("balanced");
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [parties, setParties] = useState<EnvelopeParty[]>([]);
  const [blocks, setBlocks] = useState<PolicyBlock[]>([]);
  const [traces, setTraces] = useState<A2ATrace[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [approval, setApproval] = useState<Approval | null>(null);
  const [envelope, setEnvelope] = useState<Envelope | null>(null);
  const draftRef = useRef<SealedDraft | null>(null);

  useEffect(() => {
    fetch("/a2a")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Directory | null) => setDirectory(d))
      .catch(() => setDirectory(null));
  }, []);

  const contractRef = useRef<Contract | null>(null);

  // ---- event handling ------------------------------------------------------

  function handleEvent(ev: StreamEvent) {
    switch (ev.type) {
      case "status":
        setStatusText(ev.text);
        if (ev.phase === "drafting") setPhase("drafting");
        if (ev.phase === "signing" || ev.phase === "settling")
          setPhase("finalizing");
        break;
      case "move":
        setMoves((p) => [...p, ev.move]);
        break;
      case "agreement":
        setAgreement({ terms: ev.terms, tcv: ev.tcv, rounds: ev.rounds });
        break;
      case "negotiation_failed":
        setFailure({ reason: ev.reason, by: ev.by });
        setPhase("failed");
        break;
      case "contract":
        setContract(ev.contract);
        contractRef.current = ev.contract;
        break;
      case "gate":
        setGate({
          decision: ev.decision,
          tcv: ev.tcv,
          threshold: ev.threshold,
          guardrailEnabled: ev.guardrailEnabled,
        });
        if (ev.decision === "approval_required") setPhase("gate");
        break;
      case "signature":
        setSignatures((p) => [...p, ev.signature]);
        break;
      case "parties":
        setParties(ev.parties);
        break;
      case "policy_block":
        setBlocks((p) => [...p, ev.block]);
        break;
      case "a2a":
        setTraces((p) => [...p, ev.trace]);
        break;
      case "audit":
        setAudit((p) => [...p, ev.event]);
        break;
      case "draft":
        draftRef.current = ev.draft;
        break;
      case "approval":
        setApproval(ev.approval);
        break;
      case "envelope":
        setEnvelope(ev.envelope);
        try {
          window.localStorage.setItem(
            LAST_ENVELOPE_KEY,
            JSON.stringify(ev.envelope, null, 2)
          );
        } catch {
          // Storage is a convenience for the standalone verifier only.
        }
        break;
      case "mpp":
        setMppSteps((p) => [...p, ev.step]);
        setWallets({
          buyer: ev.step.wallets.buyer,
          vendor: ev.step.wallets.vendor,
        });
        break;
      case "executed":
        setReceipt(ev.receipt);
        setPhase("executed");
        break;
      case "error":
        setFailure({ reason: ev.message });
        setPhase("failed");
        break;
      case "done":
        break;
    }
  }

  function resetState() {
    setPhase("idle");
    setStatusText("");
    setMoves([]);
    setAgreement(null);
    setContract(null);
    setGate(null);
    setSignatures([]);
    setMppSteps([]);
    setReceipt(null);
    setFailure(null);
    setBusy(false);
    setWallets({
      buyer: BUYER_PROFILE.walletStart,
      vendor: VENDOR_PROFILE.walletStart,
    });
    contractRef.current = null;
    draftRef.current = null;
    setParties([]);
    setBlocks([]);
    setTraces([]);
    setAudit([]);
    setApproval(null);
    setEnvelope(null);
    setRunId((n) => n + 1);
    setView("deal");
  }

  async function runFinalize(draft: SealedDraft, approve: boolean) {
    setPhase("finalizing");
    setBusy(true);
    setStatusText("Getting ready to sign…");
    try {
      for await (const ev of streamEvents("/api/finalize", {
        draft,
        config,
        approve,
      })) {
        handleEvent(ev);
      }
    } catch (e) {
      setFailure({
        reason: e instanceof Error ? e.message : "Connection error.",
      });
      setPhase("failed");
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    resetState();
    setPhase("negotiating");
    setBusy(true);
    setStatusText("Starting…");

    const threshold = Math.max(
      0,
      parseInt(thresholdInput.replace(/[^\d]/g, ""), 10) ||
        DEFAULT_GUARDRAIL_THRESHOLD
    );

    let autoNext = false;
    try {
      for await (const ev of streamEvents("/api/negotiate", {
        guardrailEnabled,
        guardrailThreshold: threshold,
        config,
      })) {
        handleEvent(ev);
        if (ev.type === "gate" && ev.decision === "auto") autoNext = true;
      }
    } catch (e) {
      setFailure({
        reason: e instanceof Error ? e.message : "Connection error.",
      });
      setPhase("failed");
      setBusy(false);
      return;
    }

    if (autoNext && draftRef.current) {
      await runFinalize(draftRef.current, false);
    } else {
      setBusy(false);
    }
  }

  function approve() {
    if (draftRef.current) runFinalize(draftRef.current, true);
  }

  function reject() {
    setFailure({
      reason:
        "You rejected the deal. Nothing was signed and no money moved.",
    });
    setPhase("failed");
  }

  // ---- derived view state --------------------------------------------------

  const settingsLocked = busy || phase !== "idle";

  const activeStep =
    phase === "negotiating"
      ? 0
      : phase === "drafting"
        ? 1
        : phase === "gate"
          ? 2
          : phase === "finalizing"
            ? signatures.length < 2
              ? 3
              : 4
            : phase === "executed"
              ? 5
              : -1;

  const lastBuyerMove = [...moves].reverse().find((m) => m.party === "buyer");
  const lastVendorMove = [...moves].reverse().find((m) => m.party === "vendor");
  const buyerOffer = agreement
    ? agreement.terms
    : lastBuyerMove?.terms ?? null;
  const vendorOffer = agreement
    ? agreement.terms
    : lastVendorMove?.terms ?? null;

  const pendingParty: Party | null =
    phase === "finalizing" && signatures.length < 2
      ? signatures.length === 0
        ? "buyer"
        : "vendor"
      : null;

  function statusFor(party: Party): AgentStatus {
    if (phase === "executed")
      return { text: "Signed", tone: "done" };
    if (phase === "failed") return { text: "Stopped", tone: "idle" };
    if (phase === "finalizing") {
      if (signatures.some((s) => s.party === party))
        return { text: "Signed", tone: "done" };
      if (pendingParty === party)
        return { text: "Signing…", tone: "live" };
      return { text: "Next to sign", tone: "idle" };
    }
    if (phase === "gate")
      return { text: "Waiting for approval", tone: "idle" };
    if (phase === "drafting") return { text: "Agreed", tone: party };
    if (phase === "negotiating") {
      if (agreement) return { text: "Agreed", tone: party };
      const liveParty: Party =
        moves.length === 0
          ? "vendor"
          : moves[moves.length - 1].party === "buyer"
            ? "vendor"
            : "buyer";
      if (liveParty === party) return { text: "Thinking…", tone: "live" };
      const mine = party === "buyer" ? lastBuyerMove : lastVendorMove;
      return mine
        ? { text: "Waiting for a reply", tone: party }
        : { text: "Ready", tone: "idle" };
    }
    return { text: "Ready", tone: "idle" };
  }

  const buyerWalletTone: "idle" | "down" =
    wallets.buyer < BUYER_PROFILE.walletStart ? "down" : "idle";
  const vendorWalletTone: "idle" | "up" =
    wallets.vendor > VENDOR_PROFILE.walletStart ? "up" : "idle";

  const gateMode = !gate
    ? "none"
    : phase === "gate"
      ? "hold"
      : phase === "failed" &&
          gate.decision === "approval_required" &&
          signatures.length === 0
        ? "rejected"
        : "cleared";

  const setBounds = (party: Party) => (b: Bounds) => {
    setConfig((c) => ({ ...c, [party]: b }));
    setPresetId(null);
  };
  const didFor = (party: Party) =>
    parties.find((p) => p.party === party)?.agentDid ??
    directory?.agents.find(
      (a) => a.agent === (party === "buyer" ? "atlas" : "nimbus")
    )?.did ??
    null;
  const delegationFor = (party: Party) =>
    parties.find((p) => p.party === party)?.delegation ?? null;
  const activePreset = PRESETS.find((p) => p.id === presetId);

  const dealRecord: DealRecord | null =
    receipt && contract && agreement
      ? { contract, agreement, moves, signatures, mppSteps, receipt }
      : null;

  const done = phase === "executed" || phase === "failed";
  const newestFirst = [...moves].reverse();

  return (
    <div className="shell">
      <header className="site-header">
        <div className="brand">
          <div className="brand-mark">
            <IconMark size={24} />
          </div>
          <div className="brand-name">
            Smart<b>Sign</b>
          </div>
        </div>
        <Link className="header-link" href="/verify">
          Check a contract file
        </Link>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <h1>Watch two AI agents negotiate and sign a contract.</h1>
          <p>
            {BUYER_PROFILE.agentName} buys GPU capacity for {BUYER_PROFILE.org}.{" "}
            {VENDOR_PROFILE.agentName} sells it for {VENDOR_PROFILE.org}. Each
            can only agree to what its company has authorized, and every step
            is signed so you can check it afterwards.
          </p>
        </div>

        <div className="setup">
          <div className="setup-row">
            <span className="setup-label">Scenario</span>
            <div className="seg" role="group" aria-label="Scenario">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  className={presetId === p.id ? "on" : ""}
                  aria-pressed={presetId === p.id}
                  disabled={settingsLocked}
                  onClick={() => {
                    setConfig(p.config);
                    setPresetId(p.id);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <p className="setup-hint">
              {activePreset
                ? activePreset.hint
                : "You changed the limits yourself. Pick a scenario to reset them."}
            </p>
          </div>

          <label className="setup-approve">
            <input
              type="checkbox"
              checked={guardrailEnabled}
              onChange={(e) => setGuardrailEnabled(e.target.checked)}
              disabled={settingsLocked}
            />
            <span className="switch" aria-hidden />
            <span>Ask a person to approve deals over</span>
            <span className="money-input">
              $
              <input
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                disabled={!guardrailEnabled || settingsLocked}
                inputMode="numeric"
                aria-label="Deal value above which a person must approve, in dollars"
              />
            </span>
          </label>

          {phase === "idle" && (
            <button className="btn btn-primary btn-lg" onClick={start}>
              <IconBolt size={16} />
              Start the negotiation
            </button>
          )}
          {busy && (
            <button className="btn btn-lg" disabled>
              <span className="btn-pulse" />
              In progress
            </button>
          )}
          {!busy && phase === "gate" && (
            <button className="btn btn-lg" disabled>
              Waiting for your approval below
            </button>
          )}
          {done && !busy && (
            <button className="btn btn-lg" onClick={resetState}>
              <IconRefresh size={15} />
              Set up a new deal
            </button>
          )}
        </div>
      </section>

      <ol className="stepper" aria-label="Progress">
        {PHASES.map((p, i) => (
          <li
            key={p}
            className={
              i < activeStep ? "done" : i === activeStep ? "active" : undefined
            }
            aria-current={i === activeStep ? "step" : undefined}
          >
            <span className="step-dot">
              {i < activeStep ? <IconCheck size={12} /> : i + 1}
            </span>
            {p}
          </li>
        ))}
      </ol>

      <div className="console">
        <div className="agent-col">
          <AgentPanel
            profile={BUYER_PROFILE}
            bounds={config.buyer}
            onBoundsChange={setBounds("buyer")}
            editable={!settingsLocked}
            counterpartyName={VENDOR_PROFILE.agentName}
            status={statusFor("buyer")}
            offer={buyerOffer}
            wallet={wallets.buyer}
            walletTone={buyerWalletTone}
            did={didFor("buyer")}
            principalTitle={PRINCIPAL_TITLE.buyer}
            delegation={delegationFor("buyer")}
            blockedMoves={blocks.filter((b) => b.party === "buyer").length}
          />
        </div>

        <div className="stage">
          <div className="tabs" role="tablist">
            {(
              [
                ["deal", "Deal", ""],
                ["trust", "Proof", audit.length ? `${audit.length}` : ""],
                ["protocol", "For developers", ""],
              ] as [View, string, string][]
            ).map(([id, label, count]) => (
              <button
                key={id}
                role="tab"
                aria-selected={view === id}
                className={`tab ${view === id ? "on" : ""}`}
                onClick={() => setView(id)}
              >
                {label}
                {count && <span>{count}</span>}
              </button>
            ))}
          </div>

          {/* All three views stay mounted, so switching tabs never loses
              what you did in one. */}
          <div className="view" hidden={view !== "trust"}>
            <TrustPanel
              key={`trust-${runId}`}
              parties={parties}
              approval={approval}
              audit={audit}
              envelope={envelope}
            />
          </div>
          <div className="view" hidden={view !== "protocol"}>
            <ProtocolPanel
              key={`protocol-${runId}`}
              directory={directory}
              traces={traces}
            />
          </div>

          {/* The deal view reads newest-first: whatever just happened is at
              the top, and the negotiation that led to it is underneath. */}
          <div className="view" hidden={view !== "deal"}>
            {phase === "idle" && (
              <div className="empty-stage">
                <h3>No deal yet</h3>
                <p>
                  Pick a scenario above. You can also change either side&apos;s
                  limits in the panels left and right. Then start the
                  negotiation and the offers will appear here, newest first.
                </p>
              </div>
            )}

            {busy && (
              <div className="live-banner" role="status">
                <span className="thinking">
                  <i />
                  <i />
                  <i />
                </span>
                <span>{statusText}</span>
              </div>
            )}

            {failure && (
              <section className="card outcome outcome--bad">
                <div className="outcome-icon">
                  <IconX size={20} />
                </div>
                <div>
                  <h3>{failure.by ? "No deal" : "Stopped"}</h3>
                  <p>{failure.reason}</p>
                </div>
              </section>
            )}

            {receipt && (
              <section className="card receipt">
                <div className="outcome outcome--good">
                  <div className="outcome-icon">
                    <IconCheck size={20} />
                  </div>
                  <div>
                    <h3>Signed and paid</h3>
                    <p>
                      Both agents signed contract {receipt.agreementId} and the
                      first payment of {usd(receipt.firstSettlement)} went
                      through.
                    </p>
                  </div>
                </div>
                <dl className="facts facts--grid">
                  <div>
                    <dt>Total value</dt>
                    <dd>{usd0(receipt.tcv)}</dd>
                  </div>
                  <div>
                    <dt>Signatures</dt>
                    <dd>{receipt.signatures} of 2 verified</dd>
                  </div>
                  <div>
                    <dt>Payment reference</dt>
                    <dd>
                      <code>{receipt.settlementTxId}</code>
                    </dd>
                  </div>
                  <div className="wide">
                    <dt>Contract fingerprint (SHA-256)</dt>
                    <dd>
                      <code>{receipt.contractHash}</code>
                    </dd>
                  </div>
                </dl>
                {dealRecord && (
                  <ExportBar
                    record={dealRecord}
                    envelope={envelope}
                    onVerify={() => {
                      setView("trust");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                )}
              </section>
            )}

            {mppSteps.length > 0 && (
              <section className="card">
                <header className="card-head">
                  <h3>
                    <IconCoin size={15} />
                    First payment
                  </h3>
                  <span>Step {mppSteps.length} of 4 · simulated</span>
                </header>
                <MppRail
                  steps={mppSteps}
                  buyerBalance={wallets.buyer}
                  vendorBalance={wallets.vendor}
                  flowing={mppSteps.length > 0 && !receipt}
                />
              </section>
            )}

            {gate && gateMode !== "none" && (
              <section className={`card gate gate--${gateMode}`}>
                <div className="outcome">
                  <div className="outcome-icon">
                    {gateMode === "hold" && <IconPause size={18} />}
                    {gateMode === "cleared" && <IconShield size={18} />}
                    {gateMode === "rejected" && <IconX size={18} />}
                  </div>
                  <div>
                    <h3>
                      {gateMode === "hold" && "This deal needs your approval"}
                      {gateMode === "rejected" && "You rejected this deal"}
                      {gateMode === "cleared" &&
                        (!gate.guardrailEnabled
                          ? "Approval was turned off"
                          : gate.decision === "auto"
                            ? "No approval needed"
                            : `Approved by the ${PRINCIPAL_TITLE.buyer}`)}
                    </h3>
                    <p>
                      {gateMode === "hold" &&
                        `It is worth ${usd0(gate.tcv)}. ${BUYER_PROFILE.agentName} may only sign deals up to ${usd0(gate.threshold)} on its own, so someone at ${BUYER_PROFILE.org} has to say yes. Neither agent signs until you do.`}
                      {gateMode === "rejected" &&
                        "Nothing was signed and no money moved."}
                      {gateMode === "cleared" &&
                        !gate.guardrailEnabled &&
                        `${BUYER_PROFILE.agentName} signed the ${usd0(gate.tcv)} deal without asking anyone.`}
                      {gateMode === "cleared" &&
                        gate.guardrailEnabled &&
                        gate.decision === "auto" &&
                        `At ${usd0(gate.tcv)}, this deal is within the ${usd0(gate.threshold)} that ${BUYER_PROFILE.agentName} may sign on its own.`}
                      {gateMode === "cleared" &&
                        gate.guardrailEnabled &&
                        gate.decision === "approval_required" &&
                        (approval
                          ? `The ${usd0(gate.tcv)} deal was over ${BUYER_PROFILE.agentName}'s ${usd0(gate.threshold)} limit. The approval is signed and attached to the contract, so anyone checking it later can see a person agreed.`
                          : "Recording the approval…")}
                    </p>
                    {gateMode === "hold" && (
                      <div className="gate-actions">
                        <button className="btn btn-approve" onClick={approve}>
                          <IconCheck size={15} />
                          Approve and sign
                        </button>
                        <button className="btn btn-reject" onClick={reject}>
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {contract && (
              <ContractDoc
                contract={contract}
                signatures={signatures}
                pendingParty={pendingParty}
              />
            )}

            {moves.length > 0 && (
              <section className="card">
                <header className="card-head">
                  <h3>Negotiation</h3>
                  <span>
                    {agreement
                      ? `Agreed in ${agreement.rounds} rounds`
                      : `${moves.length} ${moves.length === 1 ? "offer" : "offers"} so far`}{" "}
                    · newest first
                  </span>
                </header>

                {agreement && (
                  <div className="agreed">
                    <div className="agreed-title">
                      <IconSeal size={16} />
                      Terms both sides agreed to
                    </div>
                    <dl className="facts facts--grid">
                      {TERM_FIELDS.map((f) => (
                        <div key={f.key}>
                          <dt>{f.label}</dt>
                          <dd>{f.render(agreement.terms[f.key])}</dd>
                        </div>
                      ))}
                      <div>
                        <dt>Total value</dt>
                        <dd className="accent">{usd0(agreement.tcv)}</dd>
                      </div>
                    </dl>
                  </div>
                )}

                {moves.length > 1 && (
                  <ConvergenceChart
                    moves={moves}
                    buyerBounds={config.buyer}
                    vendorBounds={config.vendor}
                    agreed={!!agreement}
                  />
                )}

                <ol className="thread" reversed>
                  {newestFirst.map((m, i) => {
                    const idx = moves.length - 1 - i;
                    return (
                      <MoveCard
                        key={m.round}
                        move={m}
                        prevTerms={idx > 0 ? moves[idx - 1].terms : null}
                        blocks={blocks.filter((b) => b.round === m.round)}
                        latest={i === 0 && !agreement && phase === "negotiating"}
                      />
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
        </div>

        <div className="agent-col">
          <AgentPanel
            profile={VENDOR_PROFILE}
            bounds={config.vendor}
            onBoundsChange={setBounds("vendor")}
            editable={!settingsLocked}
            counterpartyName={BUYER_PROFILE.agentName}
            status={statusFor("vendor")}
            offer={vendorOffer}
            wallet={wallets.vendor}
            walletTone={vendorWalletTone}
            did={didFor("vendor")}
            principalTitle={PRINCIPAL_TITLE.vendor}
            delegation={delegationFor("vendor")}
            blockedMoves={blocks.filter((b) => b.party === "vendor").length}
          />
        </div>
      </div>

      <footer className="site-footer">
        A demo. The negotiation runs live on Claude Opus 5.5 and every
        signature is real. Payments are simulated; no money moves.
      </footer>
    </div>
  );
}
