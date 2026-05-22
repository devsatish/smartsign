"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type {
  AgentMove,
  Contract,
  DealRecord,
  DealTerms,
  ExecutionReceipt,
  MppStep,
  Party,
  SignatureRecord,
  StreamEvent,
} from "@/lib/types";
import { streamEvents } from "@/lib/sse-client";
import {
  BUYER_PROFILE,
  VENDOR_PROFILE,
  BUYER_MANDATE,
  VENDOR_MANDATE,
  DEAL,
  DEFAULT_GUARDRAIL_THRESHOLD,
} from "@/lib/scenario";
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
  IconSpark,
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

const PHASES = ["Negotiate", "Draft", "Govern", "Sign", "Settle"];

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

  const contractRef = useRef<Contract | null>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const contractElRef = useRef<HTMLDivElement>(null);
  const gateElRef = useRef<HTMLDivElement>(null);
  const mppElRef = useRef<HTMLDivElement>(null);
  const receiptElRef = useRef<HTMLDivElement>(null);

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
  }

  async function runFinalize(c: Contract) {
    setPhase("finalizing");
    setBusy(true);
    setStatusText("Preparing execution…");
    try {
      for await (const ev of streamEvents("/api/finalize", { contract: c })) {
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
    setStatusText("Opening a secure agent-to-agent negotiation channel…");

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

    if (autoNext && contractRef.current) {
      await runFinalize(contractRef.current);
    } else {
      setBusy(false);
    }
  }

  function approve() {
    if (contractRef.current) runFinalize(contractRef.current);
  }

  function reject() {
    setFailure({
      reason:
        "The agreement was rejected by the human reviewer at the governance checkpoint. No signatures were applied and no funds moved.",
    });
    setPhase("failed");
  }

  // ---- auto-scroll to follow the live action -------------------------------

  useEffect(() => {
    let el: HTMLElement | null = null;
    let block: ScrollLogicalPosition = "start";
    if (receipt) {
      el = receiptElRef.current;
      block = "end";
    } else if (mppSteps.length > 0) {
      el = mppElRef.current;
      block = "end";
    } else if (signatures.length > 0) {
      el = contractElRef.current;
      block = "end";
    } else if (phase === "gate") {
      el = gateElRef.current;
      block = "center";
    } else if (contract) {
      el = contractElRef.current;
      block = "start";
    } else if (moves.length > 0) {
      el = feedEndRef.current;
      block = "end";
    }
    el?.scrollIntoView({ behavior: "smooth", block });
  }, [
    moves.length,
    agreement,
    contract,
    phase,
    signatures.length,
    mppSteps.length,
    receipt,
  ]);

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
      return { text: "Agreement executed", tone: "done" };
    if (phase === "failed") return { text: "Negotiation closed", tone: "idle" };
    if (phase === "finalizing") {
      if (signatures.some((s) => s.party === party))
        return { text: "Signed · verified", tone: "done" };
      if (pendingParty === party)
        return { text: "Signing the agreement…", tone: "live" };
      return { text: "Awaiting signature", tone: "idle" };
    }
    if (phase === "gate")
      return { text: "Holding for human approval", tone: "idle" };
    if (phase === "drafting") return { text: "Terms agreed", tone: party };
    if (phase === "negotiating") {
      if (agreement) return { text: "Terms agreed", tone: party };
      const liveParty: Party =
        moves.length === 0
          ? "vendor"
          : moves[moves.length - 1].party === "buyer"
            ? "vendor"
            : "buyer";
      if (liveParty === party) return { text: "Negotiating…", tone: "live" };
      const mine = party === "buyer" ? lastBuyerMove : lastVendorMove;
      return mine
        ? { text: `Last move · ${mine.action}`, tone: party }
        : { text: "Standing by", tone: "idle" };
    }
    return { text: "Standing by", tone: "idle" };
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

  const dealRecord: DealRecord | null =
    receipt && contract && agreement
      ? { contract, agreement, moves, signatures, mppSteps, receipt }
      : null;

  return (
    <div className="shell">
      <header className="site-header">
        <div className="brand">
          <div className="brand-mark">
            <IconMark size={26} />
          </div>
          <div>
            <div className="brand-name">
              Smart<b>Sign</b>
            </div>
            <div className="brand-sub">
              Autonomous Agreement &amp; Settlement
            </div>
          </div>
        </div>
        <div className="header-right">
          <span className="chip">Anthropic Claude · Sonnet 4.6</span>
          <span className="chip chip--mpp">
            <span className="dot" />
            MPP rail online
          </span>
        </div>
      </header>

      <section className="hero">
        <h1>
          Two AI agents <em>negotiate</em>, sign, and{" "}
          <em className="v">settle</em> a contract — autonomously.
        </h1>
        <p>{DEAL.summary}</p>
        <div className="hero-flow">
          <span>
            <b>01</b> Negotiate
          </span>
          <i>→</i>
          <span>
            <b>02</b> Draft
          </span>
          <i>→</i>
          <span>
            <b>03</b> Govern
          </span>
          <i>→</i>
          <span>
            <b>04</b> Sign · Ed25519
          </span>
          <i>→</i>
          <span>
            <b>05</b> Settle · MPP
          </span>
        </div>
      </section>

      <div className="control-bar">
        <div className="control-group">
          <label className="toggle">
            <input
              type="checkbox"
              checked={guardrailEnabled}
              onChange={(e) => setGuardrailEnabled(e.target.checked)}
              disabled={settingsLocked}
            />
            <span className="toggle-track" />
            <span className="toggle-text">Governance guardrail</span>
          </label>
          <div className="threshold">
            <span>hold above</span>
            <span>$</span>
            <input
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
              disabled={!guardrailEnabled || settingsLocked}
              inputMode="numeric"
              aria-label="Governance threshold in dollars"
            />
          </div>
        </div>

        <div className="control-divider" />

        <div className="phase-track">
          {PHASES.map((p, i) => (
            <Fragment key={p}>
              {i > 0 && <span className="phase-sep" />}
              <div
                className={`phase-step ${i < activeStep ? "done" : ""} ${
                  i === activeStep ? "active" : ""
                }`}
              >
                <span className="pn">{i < activeStep ? "✓" : i + 1}</span>
                <span className="pl">{p}</span>
              </div>
            </Fragment>
          ))}
        </div>

        <div className="control-spacer" />

        {phase === "idle" && (
          <button className="btn btn-primary" onClick={start}>
            <IconBolt size={16} />
            Run autonomous deal
          </button>
        )}
        {busy && (
          <button className="btn" disabled>
            <span className="btn-pulse" />
            Agents working…
          </button>
        )}
        {(phase === "executed" || phase === "failed") && !busy && (
          <button className="btn btn-ghost" onClick={resetState}>
            <IconRefresh size={15} />
            Run again
          </button>
        )}
      </div>

      <div className="console">
        <div className="agent-col">
          <AgentPanel
            profile={BUYER_PROFILE}
            mandate={BUYER_MANDATE}
            counterpartyName={VENDOR_PROFILE.agentName}
            status={statusFor("buyer")}
            offer={buyerOffer}
            wallet={wallets.buyer}
            walletTone={buyerWalletTone}
          />
        </div>

        <div className="stage">
          {phase === "idle" && (
            <div className="empty-stage">
              <div className="ring">
                <IconSpark size={26} />
              </div>
              <h3>Console idle</h3>
              <p>
                Press <b>Run autonomous deal</b>. Two AI agents will negotiate
                the terms live, draft a contract, clear governance, sign it with
                Ed25519, and settle the first payment over MPP — with no human
                writing a clause.
              </p>
            </div>
          )}

          {busy && (
            <div className="live-banner">
              <span className="thinking">
                <i />
                <i />
                <i />
              </span>
              <span>{statusText}</span>
            </div>
          )}

          {moves.length > 0 && (
            <div className="stage-card">
              <div className="stage-card-head">
                <div className="stage-card-title">
                  <span className="idx">01</span>
                  Live negotiation transcript
                </div>
                <span className="stage-card-title">{moves.length} moves</span>
              </div>
              <div className="feed">
                {moves.map((m, i) => (
                  <MoveCard
                    key={m.round}
                    move={m}
                    prevTerms={i > 0 ? moves[i - 1].terms : null}
                  />
                ))}
                <div ref={feedEndRef} />
              </div>
            </div>
          )}

          {agreement && (
            <div className="agreement">
              <div className="agreement-head">
                <span className="seal">
                  <IconSeal size={17} />
                </span>
                <h3>Terms agreed</h3>
                <span>
                  {agreement.rounds} rounds · {BUYER_PROFILE.agentName} ⇄{" "}
                  {VENDOR_PROFILE.agentName}
                </span>
              </div>
              <div className="agreement-terms">
                {TERM_FIELDS.map((f) => (
                  <div className="at" key={f.key}>
                    <div className="atk">{f.label}</div>
                    <div className="atv">{f.render(agreement.terms[f.key])}</div>
                  </div>
                ))}
                <div className="at">
                  <div className="atk">Total contract value</div>
                  <div className="atv accent">{usd0(agreement.tcv)}</div>
                </div>
              </div>
            </div>
          )}

          {contract && (
            <div ref={contractElRef}>
              <ContractDoc
                contract={contract}
                signatures={signatures}
                pendingParty={pendingParty}
              />
            </div>
          )}

          {gate && gateMode !== "none" && (
            <div
              ref={gateElRef}
              className={`gate ${
                gateMode === "cleared" ? "gate--cleared" : "gate--hold"
              }`}
            >
              <div className="gate-top">
                <div className="gate-icon">
                  {gateMode === "hold" && <IconPause size={18} />}
                  {gateMode === "cleared" && <IconShield size={18} />}
                  {gateMode === "rejected" && <IconX size={18} />}
                </div>
                <div>
                  <div className="gate-title">
                    {gateMode === "hold" && "Human approval required"}
                    {gateMode === "cleared" &&
                      (gate.guardrailEnabled
                        ? "Governance check cleared"
                        : "Autonomous execution")}
                    {gateMode === "rejected" &&
                      "Rejected at the governance checkpoint"}
                  </div>
                  <div className="gate-desc">
                    {gateMode === "hold" &&
                      "The total contract value exceeds the governance threshold. Execution and settlement are paused until a human principal approves."}
                    {gateMode === "cleared" &&
                      !gate.guardrailEnabled &&
                      "The governance guardrail is disabled — the agents execute and settle fully autonomously."}
                    {gateMode === "cleared" &&
                      gate.guardrailEnabled &&
                      gate.decision === "auto" &&
                      "The total contract value is within the guardrail threshold, so the agents proceed without human review."}
                    {gateMode === "cleared" &&
                      gate.guardrailEnabled &&
                      gate.decision === "approval_required" &&
                      "A human reviewer approved this deal at the governance checkpoint. The agents may now execute."}
                    {gateMode === "rejected" &&
                      "A human reviewer declined this deal. No signatures were applied and no funds moved."}
                  </div>
                </div>
              </div>
              <div className="gate-metrics">
                <div className="gate-metric">
                  <div className="gmk">Total contract value</div>
                  <div
                    className={`gmv ${gate.tcv > gate.threshold ? "over" : ""}`}
                  >
                    {usd0(gate.tcv)}
                  </div>
                </div>
                <div className="gate-metric">
                  <div className="gmk">Guardrail threshold</div>
                  <div className="gmv">
                    {gate.guardrailEnabled ? usd0(gate.threshold) : "disabled"}
                  </div>
                </div>
                <div className="gate-metric">
                  <div className="gmk">Checkpoint</div>
                  <div
                    className={`gmv ${gateMode === "cleared" ? "" : "over"}`}
                  >
                    {gateMode === "hold"
                      ? "PAUSED"
                      : gateMode === "rejected"
                        ? "REJECTED"
                        : "CLEARED"}
                  </div>
                </div>
              </div>
              {gateMode === "hold" && (
                <div className="gate-actions">
                  <button className="btn btn-approve" onClick={approve}>
                    <IconCheck size={15} />
                    Approve &amp; execute
                  </button>
                  <button className="btn btn-reject" onClick={reject}>
                    <IconX size={15} />
                    Reject deal
                  </button>
                </div>
              )}
            </div>
          )}

          {mppSteps.length > 0 && (
            <div className="stage-card" ref={mppElRef}>
              <div className="stage-card-head">
                <div className="stage-card-title">
                  <IconCoin size={14} />
                  Machine Payments Protocol · settlement
                </div>
                <span className="stage-card-title">{mppSteps.length} / 4</span>
              </div>
              <MppRail
                steps={mppSteps}
                buyerBalance={wallets.buyer}
                vendorBalance={wallets.vendor}
                flowing={mppSteps.length > 0 && !receipt}
              />
            </div>
          )}

          {receipt && (
            <div className="receipt" ref={receiptElRef}>
              <div className="receipt-seal">
                <IconCheck size={30} />
              </div>
              <h2>
                Agreement <em>executed &amp; settled</em>
              </h2>
              <p>
                {BUYER_PROFILE.agentName} and {VENDOR_PROFILE.agentName}{" "}
                negotiated, drafted, signed, and settled this contract
                end-to-end — autonomously.
              </p>
              <div className="receipt-grid">
                <div className="rg">
                  <div className="rgk">Agreement</div>
                  <div className="rgv">{receipt.agreementId}</div>
                </div>
                <div className="rg">
                  <div className="rgk">Status</div>
                  <div className="rgv">{receipt.status}</div>
                </div>
                <div className="rg rg--wide">
                  <div className="rgk">Contract hash · SHA-256</div>
                  <div className="rgv">{receipt.contractHash}</div>
                </div>
                <div className="rg">
                  <div className="rgk">Signatures verified</div>
                  <div className="rgv">{receipt.signatures} / 2 · Ed25519</div>
                </div>
                <div className="rg">
                  <div className="rgk">Settlement transaction</div>
                  <div className="rgv">{receipt.settlementTxId}</div>
                </div>
                <div className="rg">
                  <div className="rgk">First settlement</div>
                  <div className="rgv">{usd(receipt.firstSettlement)}</div>
                </div>
                <div className="rg">
                  <div className="rgk">Total contract value</div>
                  <div className="rgv">{usd0(receipt.tcv)}</div>
                </div>
              </div>
              {dealRecord && <ExportBar record={dealRecord} />}
            </div>
          )}

          {failure && (
            <div className="failbox">
              <h3>
                <IconX size={18} />
                {failure.by
                  ? "Negotiation ended — no deal"
                  : "Execution halted"}
              </h3>
              <p>{failure.reason}</p>
            </div>
          )}
        </div>

        <div className="agent-col">
          <AgentPanel
            profile={VENDOR_PROFILE}
            mandate={VENDOR_MANDATE}
            counterpartyName={BUYER_PROFILE.agentName}
            status={statusFor("vendor")}
            offer={vendorOffer}
            wallet={wallets.vendor}
            walletTone={vendorWalletTone}
          />
        </div>
      </div>

      <footer className="site-footer">
        <span>SmartSign — agentic contract demo</span>
        <span>
          Real Ed25519 signatures · simulated MPP settlement · built on the
          Claude API
        </span>
      </footer>
    </div>
  );
}
