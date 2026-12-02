import type { VerifyCheck, VerifyReport } from "@/lib/types";
import { IconCheck, IconX } from "./icons";

const GROUPS: { key: VerifyCheck["group"]; title: string }[] = [
  { key: "integrity", title: "Nothing was changed" },
  { key: "identity", title: "Who signed" },
  { key: "authority", title: "Who authorized them" },
  { key: "governance", title: "Human approval" },
  { key: "negotiation", title: "The negotiation" },
  { key: "settlement", title: "Payment" },
];

export function VerifyChecks({ report }: { report: VerifyReport }) {
  const failed = report.checks.filter((c) => !c.ok).length;
  return (
    <div className="verify">
      <div className={`verify-verdict ${report.ok ? "ok" : "bad"}`}>
        <span className="vv-icon">
          {report.ok ? <IconCheck size={18} /> : <IconX size={18} />}
        </span>
        <div>
          <b>
            {report.ok
              ? "This contract is genuine and unchanged"
              : `This file did not pass: ${failed} of ${report.checks.length} checks failed`}
          </b>
          <span>
            {`${report.checks.length} checks run`}
            {report.envelopeId ? ` · ${report.envelopeId}` : ""}
          </span>
        </div>
      </div>
      {GROUPS.map((g) => {
        const items = report.checks.filter((c) => c.group === g.key);
        if (!items.length) return null;
        return (
          <div className="verify-group" key={g.key}>
            <div className="verify-group-title">{g.title}</div>
            {items.map((c) => (
              <div className={`check ${c.ok ? "ok" : "bad"}`} key={c.id}>
                <span className="check-icon">
                  {c.ok ? <IconCheck size={12} /> : <IconX size={12} />}
                </span>
                <div>
                  <div className="check-label">{c.label}</div>
                  <div className="check-detail">{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
