/**
 * Publish the usage analytics of the test round: fetch the public daily counters
 * (GET /api/analytics), keep the days of the period, and write the raw data and a
 * report to docs/m4/analytics/. The counters carry no address, transaction,
 * commitment, nullifier or note (server/src/analytics.mjs), so neither does the
 * report.
 *
 *   node scripts/analytics-report.mjs https://lending.trustlevel.io 2026-12-02 2026-12-15
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const STEPS = [
  ["deposit", "Lock collateral"], ["borrow", "Borrow"], ["repay", "Repay"], ["unlock", "Unlock"],
  ["reclaim", "Reclaim"], ["liquidity", "Buy a share"], ["withdraw", "Withdraw a share"],
  ["collateral", "Script collateral"],
];
const STEP_IDS = STEPS.map(([id]) => id);

// Sum the days in [from, to] (YYYY-MM-DD, inclusive).
export function summarize(days, { from, to }) {
  const inPeriod = Object.keys(days).filter((d) => d >= from && d <= to).sort();
  const steps = {};
  const wallets = {};
  const other = {};
  const buckets = {};
  for (const day of inPeriod) {
    for (const [key, n] of Object.entries(days[day].counts ?? {})) {
      const [step, event, detail] = key.split(".");
      if (step === "wallet" && event !== "connect") { wallets[event] = (wallets[event] ?? 0) + n; continue; }
      if (!STEP_IDS.includes(step)) { other[key] = (other[key] ?? 0) + n; continue; }
      const s = (steps[step] ??= { start: 0, sign: 0, submitted: 0, confirmed: 0, failed: {}, retries: {} });
      if (event === "failed" && detail) s.failed[detail] = (s.failed[detail] ?? 0) + n;
      else if (event === "retries") s.retries[detail] = (s.retries[detail] ?? 0) + n;
      else if (event !== "failed" && event in s) s[event] += n;
    }
    for (const [kind, hist] of Object.entries(days[day].proofMs ?? {})) {
      for (const [ms, n] of Object.entries(hist)) (buckets[kind] ??= []).push(...Array(n).fill(Number(ms)));
    }
  }
  const proofs = Object.fromEntries(Object.entries(buckets).map(([kind, list]) => {
    const sorted = list.sort((a, b) => a - b);
    return [kind, { count: sorted.length, medianMs: sorted[Math.floor((sorted.length - 1) / 2)], maxMs: sorted[sorted.length - 1] }];
  }));
  return { from, to, days: inPeriod, steps, proofs, wallets, other };
}

const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

export function reportMarkdown(s, { source }) {
  const period = s.days.length ? `${s.days[0]} to ${s.days[s.days.length - 1]}` : `${s.from} to ${s.to} (no data)`;
  const stepRows = STEPS.filter(([id]) => s.steps[id]).map(([id, label]) => {
    const x = s.steps[id];
    const failed = Object.entries(x.failed).map(([k, n]) => `${k} ${n}`).join(", ") || "–";
    const retried = Object.entries(x.retries).filter(([k]) => k !== "0").reduce((a, [, n]) => a + n, 0);
    return `| ${label} | ${x.start} | ${x.confirmed} | ${sum(x.failed)} | ${failed} | ${retried} |`;
  });
  const proofRows = Object.entries(s.proofs).map(([k, p]) => `| ${k} | ${p.count} | ${sec(p.medianMs)} | ${sec(p.maxMs)} |`);
  const walletRows = Object.entries(s.wallets).map(([w, n]) => `| ${w} | ${n} |`);
  return `# M4 test round: usage analytics

Period: ${period} (days with data: ${s.days.length}). Source: the public daily counters
of the hosted preview (\`${source}\`), raw data in \`analytics-${s.from}_${s.to}.json\`
next to this report. What is counted, and what never is, is described in
[\`MILESTONE4.md\`](../../MILESTONE4.md) §6: no address, transaction, commitment,
nullifier or note, and nothing that links two steps.

## Steps

| Step | Started | Confirmed | Failed | Failure classes | Confirmed after a retry |
|---|---|---|---|---|---|
${stepRows.join("\n")}

A step is started when its button is pressed and confirmed when it shows on-chain.
Retries are proofs made again because another transaction used the pool first.

## Proof times in the browser

Witness + proving + local verification, in 100 ms buckets.

| Proof | Count | Median | Slowest |
|---|---|---|---|
${proofRows.join("\n")}

## Wallets

| Wallet | Connections |
|---|---|
${walletRows.join("\n") || "| – | – |"}

## Observations

<!-- Written after the test round: what the numbers show, read together with the tester reports. -->
`;
}

// ── command line ─────────────────────────────────────────────────────────────
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base, from, to] = process.argv.slice(2);
  if (!base || !/^\d{4}-\d{2}-\d{2}$/.test(from ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? "")) {
    console.error("usage: node scripts/analytics-report.mjs <app url> <from YYYY-MM-DD> <to YYYY-MM-DD>");
    process.exit(1);
  }
  const source = `${base.replace(/\/$/, "")}/api/analytics`;
  const res = await fetch(source);
  if (!res.ok) throw new Error(`${source}: ${res.status}`);
  const days = await res.json();
  const s = summarize(days, { from, to });
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/m4/analytics");
  fs.mkdirSync(out, { recursive: true });
  const raw = Object.fromEntries(s.days.map((d) => [d, days[d]]));
  fs.writeFileSync(path.join(out, `analytics-${from}_${to}.json`), JSON.stringify(raw, null, 1) + "\n");
  fs.writeFileSync(path.join(out, "README.md"), reportMarkdown(s, { source }));
  console.log(`written to ${path.relative(process.cwd(), out)}: ${s.days.length} days`);
}
