// Server-only: renders the full execution record as a PDF using pdfkit.
// Covers the contract, both Ed25519 signatures, the negotiation transcript,
// and the MPP settlement — a complete, auditable artifact of the deal.

import PDFDocument from "pdfkit";
import type { DealRecord, DealTerms } from "./types";
import { usd0, num } from "./format";
import { profileFor } from "./scenario";

const INK = "#1b1e27";
const DIM = "#565b68";
const FAINT = "#9aa0ad";
const LINE = "#dcdad2";
const BUYER = "#1c7fa0";
const VENDOR = "#bf7d28";
const GOOD = "#2f9e63";

/** Strip characters the standard PDF fonts can't encode. */
function clean(s: string): string {
  return String(s ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, "");
}

const termsLine = (t: DealTerms): string =>
  `$${num(t.pricePerMillionTokens)}/1M  |  ${num(t.monthlyVolumeMTokens)}M tok/mo  |  ` +
  `${num(t.latencySLAms)}ms p99  |  ${num(t.uptimeSLApct)}% uptime  |  ${num(t.termMonths)} mo`;

export function buildExecutionPdf(rec: DealRecord): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 62, bottom: 58, left: 64, right: 64 },
      bufferPages: true,
      info: {
        Title: `Execution Record - ${rec.contract.id}`,
        Author: "SmartSign",
        Subject: clean(rec.contract.title),
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const W = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const pageBottom = () => doc.page.height - doc.page.margins.bottom;

    const gap = (h: number) => {
      doc.y += h;
    };
    const need = (h: number) => {
      if (doc.y + h > pageBottom()) doc.addPage();
    };
    const rule = (color = LINE, w = 0.75) => {
      doc
        .moveTo(left, doc.y)
        .lineTo(left + W, doc.y)
        .lineWidth(w)
        .strokeColor(color)
        .stroke();
    };

    function section(title: string) {
      need(58);
      gap(15);
      const y = doc.y;
      doc.rect(left, y + 1, 3.5, 12).fill(INK);
      doc
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .fillColor(INK)
        .text(title.toUpperCase(), left + 11, y, { characterSpacing: 1.3, width: W - 11 });
      doc.y = y + 17;
      rule(INK, 1);
      gap(11);
    }

    function para(text: string, color = DIM, fs = 9.2) {
      doc
        .font("Helvetica")
        .fontSize(fs)
        .fillColor(color)
        .text(clean(text), left, doc.y, { width: W, lineGap: 2.3 });
    }

    function kv(k: string, v: string, vColor = INK) {
      need(26);
      doc
        .font("Helvetica-Bold")
        .fontSize(6.8)
        .fillColor(FAINT)
        .text(k.toUpperCase(), left, doc.y, { characterSpacing: 0.7, width: W });
      gap(1.5);
      doc
        .font("Courier")
        .fontSize(8)
        .fillColor(vColor)
        .text(clean(v), left, doc.y, { width: W, lineGap: 1.5 });
      gap(7);
    }

    function cells(items: { k: string; v: string; color?: string }[]) {
      need(44);
      const cw = W / items.length;
      const y0 = doc.y;
      let maxH = 0;
      items.forEach((it, i) => {
        const x = left + i * cw;
        const w = cw - 10;
        doc
          .font("Helvetica-Bold")
          .fontSize(6.8)
          .fillColor(FAINT)
          .text(it.k.toUpperCase(), x, y0, { width: w, characterSpacing: 0.6 });
        const vy = doc.y + 2.5;
        doc
          .font("Helvetica-Bold")
          .fontSize(11.5)
          .fillColor(it.color || INK)
          .text(clean(it.v), x, vy, { width: w });
        maxH = Math.max(maxH, doc.y - y0);
      });
      doc.y = y0 + Math.max(maxH, 28) + 3;
    }

    // ---- masthead ----------------------------------------------------------
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(FAINT)
      .text("SMARTSIGN  ·  AUTONOMOUS AGREEMENT & SETTLEMENT", left, doc.y, {
        characterSpacing: 1.6,
      });
    gap(12);
    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor(GOOD)
      .text("EXECUTION RECORD", left, doc.y, { characterSpacing: 1.4 });
    gap(6);
    doc
      .font("Helvetica-Bold")
      .fontSize(21)
      .fillColor(INK)
      .text(clean(rec.contract.title), left, doc.y, { width: W });
    gap(5);
    doc
      .font("Helvetica")
      .fontSize(8.6)
      .fillColor(DIM)
      .text(
        `Generated ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC  ·  ` +
          clean(rec.contract.protocol),
        left,
        doc.y,
        { width: W }
      );
    gap(10);
    rule(INK, 1.4);
    gap(13);
    cells([
      { k: "Agreement", v: rec.contract.id },
      { k: "Status", v: rec.receipt.status, color: GOOD },
      { k: "Total contract value", v: usd0(rec.agreement.tcv) },
    ]);

    // ---- parties -----------------------------------------------------------
    section("Parties");
    {
      const colW = W / 2 - 8;
      const drawParty = (
        x: number,
        y: number,
        role: string,
        color: string,
        p: { org: string; agentName: string; role: string; walletId: string }
      ): number => {
        doc
          .font("Helvetica-Bold")
          .fontSize(7)
          .fillColor(color)
          .text(role, x, y, { width: colW, characterSpacing: 0.9 });
        doc
          .font("Helvetica-Bold")
          .fontSize(12.5)
          .fillColor(INK)
          .text(clean(p.org), x, doc.y + 2.5, { width: colW });
        doc
          .font("Helvetica")
          .fontSize(8.6)
          .fillColor(DIM)
          .text(`Agent ${clean(p.agentName)} - ${clean(p.role)}`, x, doc.y + 1, {
            width: colW,
          });
        doc
          .font("Courier")
          .fontSize(7.6)
          .fillColor(FAINT)
          .text(`MPP wallet ${clean(p.walletId)}`, x, doc.y + 2, { width: colW });
        return doc.y;
      };
      const y0 = doc.y;
      const e1 = drawParty(left, y0, "BUYER", BUYER, rec.contract.buyer);
      const e2 = drawParty(left + W / 2 + 8, y0, "VENDOR", VENDOR, rec.contract.vendor);
      doc.y = Math.max(e1, e2) + 4;
    }

    // ---- agreed terms ------------------------------------------------------
    section("Agreed terms");
    {
      const t = rec.agreement.terms;
      cells([
        { k: "Price / 1M tokens", v: `$${num(t.pricePerMillionTokens)}` },
        { k: "Monthly volume", v: `${num(t.monthlyVolumeMTokens)}M tokens` },
        { k: "p99 latency SLA", v: `${num(t.latencySLAms)} ms` },
      ]);
      cells([
        { k: "Uptime SLA", v: `${num(t.uptimeSLApct)}%` },
        { k: "Contract term", v: `${num(t.termMonths)} months` },
        { k: "Monthly value", v: usd0(rec.contract.economics.monthlyValue) },
      ]);
    }

    // ---- the agreement -----------------------------------------------------
    section("The agreement");
    para(rec.contract.recital, DIM, 9);
    gap(9);
    for (const c of rec.contract.clauses) {
      need(54);
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor(INK)
        .text(`${String(c.n).padStart(2, "0")}    ${clean(c.heading)}`, left, doc.y, {
          width: W,
        });
      gap(2.5);
      para(c.body, DIM, 9);
      gap(8);
    }

    // ---- cryptographic execution -------------------------------------------
    section("Cryptographic execution");
    kv("Contract hash · SHA-256", rec.receipt.contractHash);
    gap(5);
    for (const s of rec.signatures) {
      need(104);
      const col = s.party === "buyer" ? BUYER : VENDOR;
      doc
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .fillColor(col)
        .text(clean(s.signerAgent), left, doc.y, { continued: true })
        .font("Helvetica")
        .fontSize(9)
        .fillColor(DIM)
        .text(`    signing for ${clean(s.signerOrg)}`);
      gap(3);
      doc
        .font("Helvetica-Bold")
        .fontSize(7.4)
        .fillColor(s.verified ? GOOD : "#c0392b")
        .text(
          s.verified ? "SIGNATURE VERIFIED" : "VERIFICATION FAILED",
          left,
          doc.y,
          { characterSpacing: 0.8 }
        );
      gap(7);
      kv("Scheme", s.algorithm);
      kv("Public key fingerprint", s.publicKeyFingerprint);
      kv("Signature", s.signature);
      kv(
        "Signed at",
        new Date(s.signedAt).toISOString().replace("T", " ").slice(0, 19) + " UTC"
      );
      gap(5);
    }

    // ---- negotiation transcript --------------------------------------------
    section("Negotiation transcript");
    doc
      .font("Helvetica")
      .fontSize(8.6)
      .fillColor(DIM)
      .text(
        `${rec.moves.length} moves over ${rec.agreement.rounds} rounds — the public messages and each agent's private reasoning.`,
        left,
        doc.y,
        { width: W, lineGap: 2 }
      );
    gap(10);
    rec.moves.forEach((m, idx) => {
      need(86);
      const col = m.party === "buyer" ? BUYER : VENDOR;
      const who = profileFor(m.party).agentName;
      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor(col)
        .text(`ROUND ${m.round}  ·  ${who}`, left, doc.y, {
          continued: true,
          characterSpacing: 0.4,
        })
        .font("Helvetica-Bold")
        .fillColor(FAINT)
        .text(`    ${m.action.toUpperCase()}`);
      gap(3);
      doc
        .font("Helvetica-Oblique")
        .fontSize(8.8)
        .fillColor(INK)
        .text(`"${clean(m.message)}"`, left, doc.y, { width: W, lineGap: 2 });
      gap(3);
      doc
        .font("Courier")
        .fontSize(7.2)
        .fillColor(DIM)
        .text(termsLine(m.terms), left, doc.y, { width: W });
      gap(3.5);
      doc
        .font("Helvetica")
        .fontSize(7.8)
        .fillColor(FAINT)
        .text(`Private reasoning — ${clean(m.reasoning)}`, left, doc.y, {
          width: W,
          lineGap: 1.6,
        });
      gap(9);
      if (idx < rec.moves.length - 1) {
        rule(LINE, 0.5);
        gap(8);
      }
    });

    // ---- mpp settlement ----------------------------------------------------
    section("MPP settlement");
    para(
      `Settled agent-to-agent over the Machine Payments Protocol across ${rec.mppSteps.length} steps.`,
      DIM,
      9
    );
    gap(9);
    rec.mppSteps.forEach((s, i) => {
      need(66);
      doc
        .font("Helvetica-Bold")
        .fontSize(9.4)
        .fillColor(INK)
        .text(`${i + 1}.   ${clean(s.title)}`, left, doc.y, { width: W });
      gap(2.5);
      doc
        .font("Courier")
        .fontSize(7)
        .fillColor(GOOD)
        .text(clean(s.code), left + 18, doc.y, { width: W - 18 });
      gap(3);
      for (const f of s.fields) {
        need(12);
        doc
          .font("Courier")
          .fontSize(7.5)
          .fillColor(DIM)
          .text(`${clean(f.label)}:  ${clean(f.value)}`, left + 18, doc.y, {
            width: W - 18,
            lineGap: 1,
          });
      }
      gap(9);
    });

    const finalWallets = rec.mppSteps[rec.mppSteps.length - 1]?.wallets;
    if (finalWallets) {
      cells([
        { k: "Buyer · final balance", v: usd0(finalWallets.buyer) },
        { k: "Vendor · final balance", v: usd0(finalWallets.vendor), color: GOOD },
      ]);
    }

    // ---- execution ---------------------------------------------------------
    section("Execution");
    cells([
      { k: "Settlement transaction", v: rec.receipt.settlementTxId },
      { k: "Signatures", v: `${rec.receipt.signatures} / 2 verified` },
      {
        k: "Executed at",
        v:
          new Date(rec.receipt.executedAt)
            .toISOString()
            .replace("T", " ")
            .slice(0, 19) + " UTC",
      },
    ]);
    gap(6);
    doc
      .font("Helvetica-Oblique")
      .fontSize(8)
      .fillColor(FAINT)
      .text(
        "This agreement was negotiated, drafted, signed, and settled autonomously by software agents. This document is the canonical execution record.",
        left,
        doc.y,
        { width: W, lineGap: 2 }
      );

    // ---- footers -----------------------------------------------------------
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      // Drop the bottom margin so drawing the footer below it does not make
      // pdfkit think the page overflowed and insert a blank page.
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - 38;
      doc.font("Helvetica").fontSize(7).fillColor(FAINT);
      doc.text(`SmartSign  ·  Execution Record  ·  ${rec.contract.id}`, left, fy, {
        width: W * 0.7,
        lineBreak: false,
      });
      doc.text(`${i + 1} / ${range.count}`, left + W * 0.7, fy, {
        width: W * 0.3,
        align: "right",
        lineBreak: false,
      });
    }

    doc.end();
  });
}
