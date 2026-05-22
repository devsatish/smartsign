import type { MppStep } from "@/lib/types";
import { usd0 } from "@/lib/format";
import { BUYER_PROFILE, VENDOR_PROFILE } from "@/lib/scenario";
import { IconArrow } from "./icons";

export function MppRail({
  steps,
  buyerBalance,
  vendorBalance,
  flowing,
}: {
  steps: MppStep[];
  buyerBalance: number;
  vendorBalance: number;
  flowing: boolean;
}) {
  return (
    <div>
      <div className="mpp-wallets">
        <div className="mpp-wallet mpp-wallet--buyer">
          <div className="mwk">Payer · {BUYER_PROFILE.walletId}</div>
          <div className="mworg">{BUYER_PROFILE.org}</div>
          <div className="mwbal">{usd0(buyerBalance)}</div>
        </div>
        <div className={`mpp-arrow ${flowing ? "flowing" : ""}`}>
          <IconArrow size={28} />
        </div>
        <div className="mpp-wallet mpp-wallet--vendor">
          <div className="mwk">Payee · {VENDOR_PROFILE.walletId}</div>
          <div className="mworg">{VENDOR_PROFILE.org}</div>
          <div className="mwbal">{usd0(vendorBalance)}</div>
        </div>
      </div>

      <div className="mpp-steps">
        {steps.map((s, i) => (
          <div className="mpp-step" key={s.step}>
            <div className="mpp-rail-col">
              <div className="mpp-node">{i + 1}</div>
              <div className="mpp-rail-line" />
            </div>
            <div className="mpp-step-body">
              <div className="mpp-step-title">{s.title}</div>
              <div className="mpp-code">{s.code}</div>
              <div className="mpp-detail">{s.detail}</div>
              <div className="mpp-fields">
                {s.fields.map((f, j) => (
                  <div className="mpp-field" key={j}>
                    <span className="fk">{f.label}</span>
                    <span className="fv">{f.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
