"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { VerifyReport } from "@/lib/types";
import {
  LAST_ENVELOPE_KEY,
  fetchSampleEnvelope,
  verifyRemote,
} from "@/lib/envelope-client";
import { VerifyChecks } from "@/components/VerifyChecks";
import { IconMark, IconShield } from "@/components/icons";

function subscribeToStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export default function VerifyPage() {
  // The last agreement executed in this browser, if any. Read through
  // useSyncExternalStore so the server render and first client render agree.
  const last = useSyncExternalStore(
    subscribeToStorage,
    () => window.localStorage.getItem(LAST_ENVELOPE_KEY),
    () => null
  );
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? last ?? "";
  const setText = setEdited;
  const hasLast = !!last;
  const [report, setReport] = useState<VerifyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify(source = text) {
    setError(null);
    setReport(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(source);
    } catch {
      setError("That is not valid JSON. Paste the whole contract file.");
      return;
    }
    setBusy(true);
    try {
      setReport(await verifyRemote(parsed));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function loadSample() {
    setError(null);
    setReport(null);
    try {
      setText(JSON.stringify(await fetchSampleEnvelope(), null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the sample.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const content = await file.text();
    setText(content);
    verify(content);
  }

  return (
    <div className="shell">
      <header className="site-header">
        <Link className="brand" href="/">
          <div className="brand-mark">
            <IconMark size={26} />
          </div>
          <div>
            <div className="brand-name">
              Smart<b>Sign</b>
            </div>
            <div className="brand-sub">Contract checker</div>
          </div>
        </Link>
        <div className="header-right">
          <Link className="chip chip--link" href="/">
            Back to the demo
          </Link>
        </div>
      </header>

      <section className="hero">
        <h1>
          Check a contract without trusting whoever sent it.
        </h1>
        <p>
          Paste a SmartSign contract file or drop it below. The checks confirm
          that nothing in it was changed, that both agents signed it, that each
          was authorized by a person at its company, and that any approval the
          deal needed is there.
        </p>
      </section>

      <div className="verify-page">
        <div
          className="stage-card"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onFile(e.dataTransfer.files[0]);
          }}
        >
          <div className="stage-card-head">
            <div className="stage-card-title">Contract file</div>
            <label className="file-pick">
              Choose a file
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </label>
          </div>
          <div className="verify-body">
            <textarea
              className="envelope-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste the file contents here, or drop the .json file onto this card."
              spellCheck={false}
              aria-label="Contract file contents"
            />
            <div className="verify-actions">
              <button
                className="btn btn-primary"
                onClick={() => verify()}
                disabled={busy || !text.trim()}
              >
                <IconShield size={15} />
                {busy ? "Checking…" : "Run all checks"}
              </button>
              <button className="btn" onClick={loadSample} disabled={busy}>
                Use a sample file
              </button>
              {hasLast && (
                <span className="muted small">
                  This is the last contract signed in this browser. Change any
                  value and run the checks again to watch them fail.
                </span>
              )}
            </div>
            {error && <div className="export-result err">{error}</div>}
          </div>
        </div>

        {report && (
          <div className="stage-card">
            <div className="stage-card-head">
              <div className="stage-card-title">Result</div>
              <span className="stage-card-title">
                {report.verifiedAt.slice(0, 19).replace("T", " ")} UTC
              </span>
            </div>
            <div className="verify-body">
              <VerifyChecks report={report} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
