import type { AgentMove, Bounds } from "@/lib/types";
import { BUYER_PROFILE, VENDOR_PROFILE } from "@/lib/scenario";
import { price } from "@/lib/format";

const W = 640;
const H = 190;
const PAD = { l: 44, r: 16, t: 16, b: 26 };

/**
 * Price by round for each side. The dashed lines are the two private limits —
 * the audience can see the zone a deal has to land in; the agents cannot see
 * each other's line.
 */
export function ConvergenceChart({
  moves,
  buyerBounds,
  vendorBounds,
  agreed,
}: {
  moves: AgentMove[];
  buyerBounds: Bounds;
  vendorBounds: Bounds;
  agreed: boolean;
}) {
  const offers = moves.filter((m) => m.action !== "walk");
  const ceiling = buyerBounds.pricePerMillionTokens?.max;
  const floor = vendorBounds.pricePerMillionTokens?.min;
  const prices = offers.map((m) => m.terms.pricePerMillionTokens);
  const all = [...prices, ...(ceiling ? [ceiling] : []), ...(floor ? [floor] : [])];
  const lo = Math.floor(Math.min(...all) - 1);
  const hi = Math.ceil(Math.max(...all) + 1);
  const rounds = Math.max(6, offers.length);

  const x = (round: number) =>
    PAD.l + ((round - 1) / (rounds - 1)) * (W - PAD.l - PAD.r);
  const y = (price: number) =>
    PAD.t + (1 - (price - lo) / (hi - lo)) * (H - PAD.t - PAD.b);

  const series = (party: "buyer" | "vendor") =>
    offers.filter((m) => m.party === party && m.action !== "accept");
  const path = (pts: AgentMove[]) =>
    pts
      .map((m, i) => `${i ? "L" : "M"}${x(m.round)},${y(m.terms.pricePerMillionTokens)}`)
      .join(" ");

  const last = offers[offers.length - 1];
  const ticks = [lo, (lo + hi) / 2, hi];
  const overlap = ceiling !== undefined && floor !== undefined && ceiling >= floor;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Price offered by each agent, by round">
        {overlap && (
          <rect
            x={PAD.l}
            y={y(ceiling!)}
            width={W - PAD.l - PAD.r}
            height={Math.max(0, y(floor!) - y(ceiling!))}
            className="chart-zone"
          />
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={PAD.l - 8} y={y(t) + 3.5} textAnchor="end" className="chart-tick">
              ${t % 1 ? t.toFixed(1) : t}
            </text>
          </g>
        ))}
        {Array.from({ length: rounds }, (_, i) => (
          <text key={i} x={x(i + 1)} y={H - 7} textAnchor="middle" className="chart-tick">
            R{i + 1}
          </text>
        ))}
        {ceiling !== undefined && (
          <g>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(ceiling)} y2={y(ceiling)} className="chart-limit buyer" />
            <text x={PAD.l + 6} y={y(ceiling) - 5} className="chart-limit-label buyer">
              {BUYER_PROFILE.agentName} will not pay more than {price(ceiling)}
            </text>
          </g>
        )}
        {floor !== undefined && (
          <g>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(floor)} y2={y(floor)} className="chart-limit vendor" />
            <text x={PAD.l + 6} y={y(floor) + 12} className="chart-limit-label vendor">
              {VENDOR_PROFILE.agentName} will not go below {price(floor)}
            </text>
          </g>
        )}
        <path d={path(series("vendor"))} className="chart-line vendor" />
        <path d={path(series("buyer"))} className="chart-line buyer" />
        {offers
          .filter((m) => m.action !== "accept")
          .map((m) => (
            <circle
              key={m.round}
              cx={x(m.round)}
              cy={y(m.terms.pricePerMillionTokens)}
              r={4}
              className={`chart-dot ${m.party}`}
            >
              <title>
                Round {m.round}: {price(m.terms.pricePerMillionTokens)} per 1M tokens
              </title>
            </circle>
          ))}
        {agreed && last && (
          <g>
            <circle cx={x(last.round)} cy={y(last.terms.pricePerMillionTokens)} r={7} className="chart-agreed" />
            <text
              x={last.round === rounds ? x(last.round) + 8 : x(last.round)}
              y={y(last.terms.pricePerMillionTokens) - 13}
              textAnchor={last.round === rounds ? "end" : "middle"}
              className="chart-agreed-label"
            >
              Agreed at {price(last.terms.pricePerMillionTokens)}
            </text>
          </g>
        )}
      </svg>
      <div className="chart-legend">
        <span className="lg vendor">{VENDOR_PROFILE.agentName} asking price</span>
        <span className="lg buyer">{BUYER_PROFILE.agentName} offer</span>
        <span className="lg zone">
          {overlap ? "Prices both sides can accept" : "No price both sides can accept"}
        </span>
      </div>
    </div>
  );
}
