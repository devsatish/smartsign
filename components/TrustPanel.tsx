"use client";

import { useState } from "react";
import type {
  Approval,
  AuditEvent,
  Envelope,
  EnvelopeParty,
  VerifyReport,
} from "@/lib/types";
import { usd0 } from "@/lib/format";
import { shortDid } from "@/lib/directory";
import {
  downloadEnvelope,
  fetchSampleEnvelope,
  tamperedCopy,
  verifyRemote,
} from "@/lib/envelope-client";
import { EnvelopeViewer } from "./EnvelopeViewer";
import { VerifyChecks } from "./VerifyChecks";
import { IconDownload, IconLock, IconShield } from "./icons";

function actorName(actor: string, parties: EnvelopeParty[]): string {
  if (actor === "smartsign") return "SmartSign";
  for (const p of parties) {
    if (p.agentDid === actor) return p.agentName;
    if (p.delegation.issuer.did === actor)
      return `${p.delegation.issuer.title}, ${p.org}`;
  }
  return shortDid(actor);
}

export function TrustPanel(props: {
  parties: EnvelopeParty[];
  approval: Approval | null;
  audit: AuditEvent[];
  envelope: Envelope | null;
}) {
  // Before any run there is nothing to show, so the panel can load a sample
  // envelope instead. A live run always takes over from the sample.
  const [report, setReport] = useState<VerifyReport | null>(null);
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [mode, setMode] = useState<"real" | "tampered" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sample, setSample] = useState<Envelope | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const live = props.parties.length > 0;
  const showingSample = !live && !!sample;
  const envelope = live ? props.envelope : sample;
  const parties = live ? props.parties : (sample?.parties ?? []);
  const approval = live ? props.approval : (sample?.approval ?? null);
  const audit = live ? props.audit : (sample?.events ?? []);

  async function loadSample() {
    setLoadingSample(true);
    setError(null);
    try {
      setSample(await fetchSampleEnvelope());
      setReport(null);
      setMode(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the sample.");
    } finally {
      setLoadingSample(false);
    }
  }


  async function run(which: "real" | "tampered") {
    if (!envelope) return;
    setBusy(true);
    setError(null);
    try {
      setReport(
        await verifyRemote(which === "real" ? envelope : tamperedCopy(envelope))
      );
      setReportFor(envelope.id);
      setMode(which);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  if (parties.length === 0) {
    return (
      <div className="empty-stage">
        <div className="ring">
          <IconShield size={26} />
        </div>
        <h3>Nothing to check yet</h3>
        <p>
          Once a deal starts, this tab shows who authorized each agent, the
          record of every step, and a set of checks you can run on the signed
          contract.
        </p>
        <p>
          <button className="btn" onClick={loadSample} disabled={loadingSample}>
            {loadingSample ? "Loading…" : "Show me a sample contract file"}
          </button>
        </p>
        {error && <div className="export-result err">{error}</div>}
      </div>
    );
  }

  const shownReport = report && reportFor === envelope?.id ? report : null;

  return (
    <>
      {showingSample && (
        <div className="tamper-note">
          This is a sample. Its negotiation is scripted rather than live, but
          every signature in it is real. Start a deal to replace it with yours.
        </div>
      )}
      <div className="stage-card">
        <div className="stage-card-head">
          <div className="stage-card-title">
            <IconShield size={14} />
            Who authorized each agent
          </div>
          <span className="stage-card-title">Signed by a person at each company</span>
        </div>
        <div className="dlg-grid">
          {parties.map((p) => {
            const d = p.delegation;
            return (
              <div className={`dlg dlg--${p.party}`} key={p.party}>
                <div className="dlg-chain">
                  <div>
                    <span>Person</span>
                    <b>{d.issuer.title}</b>
                    <code title={d.issuer.did}>{shortDid(d.issuer.did)}</code>
                  </div>
                  <i>authorizes</i>
                  <div>
                    <span>Agent</span>
                    <b>
                      {p.agentName} · {p.org}
                    </b>
                    <code title={p.agentDid}>{shortDid(p.agentDid)}</code>
                  </div>
                </div>
                <div className="dlg-rows">
                  <div>
                    <span>Allowed to</span>
                    <b>{d.authority.actions.join(" · ")}</b>
                  </div>
                  <div>
                    <span>Sign deals up to</span>
                    <b>{usd0(d.authority.maxCommitment)}</b>
                  </div>
                  <div>
                    <span>Needs a person to approve</span>
                    <b>
                      {d.authority.humanCosignAbove === null
                        ? "Never"
                        : `Over ${usd0(d.authority.humanCosignAbove)}`}
                    </b>
                  </div>
                  <div>
                    <span>Expires</span>
                    <b>{d.expiresAt.slice(0, 16).replace("T", " ")} UTC</b>
                  </div>
                </div>
                <div className="dlg-private">
                  <IconLock size={11} />
                  <span>
                    The agent&apos;s negotiating limits are not in this
                    authorization, only a fingerprint of them{" "}
                    <code>{d.constraintsCommitment.slice(0, 12)}…</code>. The
                    other side can see it is authorized without learning how
                    far it will go.
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        {approval && (
          <div className="dlg-approval">
            <IconShield size={14} />
            <span>
              <b>
                Approved by the {approval.approver.title},{" "}
                {approval.approver.org}
              </b>{" "}
              {`The ${usd0(approval.tcv)} deal was over the agent's ${usd0(approval.threshold)} limit. Signature `}
              <code>{approval.proof.signature.slice(0, 24)}…</code>
            </span>
          </div>
        )}
      </div>

      <div className="stage-card">
        <div className="stage-card-head">
          <div className="stage-card-title">Check this contract</div>
          <span className="stage-card-title">
            {envelope ? envelope.id : "Available once it is signed"}
          </span>
        </div>
        <div className="verify-body">
          {!envelope ? (
            <p className="muted">
              When the contract is signed, everything about it goes into one
              file: the contract, both signatures, both authorizations and the
              record of every step. Anyone holding that file can check it.
            </p>
          ) : (
            <>
              <p className="muted">
                These checks confirm that nothing in the file was changed, that
                both agents really signed it, and that each was authorized to.
                A file signed with unknown keys fails.
              </p>
              <div className="verify-actions">
                <button className="btn btn-primary" onClick={() => run("real")} disabled={busy}>
                  <IconShield size={15} />
                  Run all checks
                </button>
                <button className="btn" onClick={() => run("tampered")} disabled={busy}>
                  Change the price by $1 and re-check
                </button>
                <button className="btn btn-ghost" onClick={() => downloadEnvelope(envelope)}>
                  <IconDownload size={15} />
                  Download file
                </button>
                <a className="btn btn-ghost" href="/verify" target="_blank" rel="noreferrer">
                  Open the checker in a new tab
                </a>
              </div>
              {error && <div className="export-result err">{error}</div>}
              {shownReport && (
                <>
                  {mode === "tampered" && (
                    <div className="tamper-note">
                      These results are for a copy with the price lowered by $1
                      after signing. The real file is unchanged.
                    </div>
                  )}
                  <VerifyChecks report={shownReport} />
                </>
              )}
            </>
          )}
        </div>
      </div>

      {envelope && <EnvelopeViewer envelope={envelope} sample={showingSample} />}

      <div className="stage-card">
        <div className="stage-card-head">
          <div className="stage-card-title">Record of every step</div>
          <span className="stage-card-title">{audit.length} entries</span>
        </div>
        <ol className="audit">
          {audit.map((e) => (
            <li key={e.seq}>
              <span className="audit-seq">{String(e.seq).padStart(2, "0")}</span>
              <div className="audit-main">
                <div className="audit-summary">{e.summary}</div>
                <div className="audit-meta">
                  <span>{actorName(e.actor, parties)}</span>
                  <span>{e.type}</span>
                  <span>{e.at.slice(11, 19)} UTC</span>
                </div>
              </div>
              <code className="audit-hash" title={`hash ${e.hash}\nprev ${e.prev}`}>
                {e.hash.slice(0, 10)}
              </code>
            </li>
          ))}
        </ol>
        <div className="audit-foot">
          Each entry includes a fingerprint of the one before it, so none can
          be changed or removed without breaking the rest. Private notes are
          stored as fingerprints only, because both sides get this record.
        </div>
      </div>
    </>
  );
}
