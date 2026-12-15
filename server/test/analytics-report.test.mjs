// The published analytics of the test round: the public daily counters of a
// period, summed per step and turned into the report in docs/m4/analytics/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, reportMarkdown } from "../scripts/analytics-report.mjs";

const days = {
  "2026-11-30": { counts: { "deposit.start": 9 }, proofMs: {} },
  "2026-12-02": {
    counts: {
      "deposit.start": 3, "deposit.confirmed": 2, "deposit.failed": 1, "deposit.failed.wallet_declined": 1, "deposit.retries.0": 2,
      "borrow.start": 2, "borrow.confirmed": 2, "borrow.retries.1": 1, "borrow.retries.0": 1,
      "wallet.connect": 4, "wallet.eternl": 3, "wallet.lace": 1, "note.download": 2,
    },
    proofMs: { append: { "1100": 1, "1400": 2 }, borrow: { "700": 2 } },
  },
  "2026-12-03": {
    counts: { "deposit.start": 1, "deposit.confirmed": 1, "reclaim.start": 1, "reclaim.confirmed": 1 },
    proofMs: { append: { "1300": 1 }, reclaim: { "200": 1 } },
  },
};

test("only the days of the period are summed", () => {
  const s = summarize(days, { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(s.days, ["2026-12-02", "2026-12-03"]);
  assert.equal(s.steps.deposit.start, 4);
  assert.equal(s.steps.deposit.confirmed, 3);
  assert.deepEqual(s.steps.deposit.failed, { wallet_declined: 1 });
  assert.deepEqual(s.steps.borrow.retries, { 0: 1, 1: 1 });
  assert.equal(s.steps.reclaim.confirmed, 1);
  assert.deepEqual(s.wallets, { eternl: 3, lace: 1 });
  assert.equal(s.other["note.download"], 2);
});

test("proof times: count, median and slowest bucket per kind", () => {
  const s = summarize(days, { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(s.proofs.append, { count: 4, medianMs: 1300, maxMs: 1400 });
  assert.deepEqual(s.proofs.reclaim, { count: 1, medianMs: 200, maxMs: 200 });
});

test("the report names the period, every step and the proof times, and no raw identifiers", () => {
  const md = reportMarkdown(summarize(days, { from: "2026-12-01", to: "2026-12-31" }), { source: "https://example.org/api/analytics" });
  assert.match(md, /Period: 2026-12-01 to 2026-12-31/);
  assert.match(md, /with data on 2 days: 2026-12-02, 2026-12-03/);
  assert.match(md, /\| Lock collateral \| 4 \| 3 \| 1 \|/);
  assert.match(md, /\| Reclaim \| 1 \| 1 \| 0 \|/);
  assert.match(md, /\| append \| 4 \| 1\.3 s \| 1\.4 s \|/);
  assert.match(md, /wallet_declined/);
  assert.doesNotMatch(md, /addr_|[0-9a-f]{56}/);
});
