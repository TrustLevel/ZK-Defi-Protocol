import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.mjs";
import { IndexLagError } from "../src/chain-service.mjs";
import { buildSets } from "@zk-defi/protocol/mpf";

const deployment = { network: "preprod", policyId: "aa", poolAddress: "addr_pool", collateralAddress: "addr_coll" };
const snapshot = {
  at: 1,
  pool: { utxo: { input: { txHash: "ab", outputIndex: 0 } }, datum: { group_root: 2n ** 254n, open_loans: [5n] } },
  leaves: { commitments: [7n], repaid: [], lenders: [8n] },
  deposits: [`${"cd".repeat(32)}#1`],
  // loan 5 open, loan 6 repaid, 9 reclaimed, share 4 withdrawn
  sets: await buildSets([
    { type: "borrow", nullifier: 5n }, { type: "borrow", nullifier: 6n }, { type: "repay", nullifier: 6n },
    { type: "reclaim", nullifier: 9n }, { type: "withdraw", nullifier: 4n },
  ]),
};
const okChain = { state: async () => snapshot };
const txService = { evaluate: async () => [{ index: 0, budget: { mem: 1n, steps: 2n } }], submit: async () => "cafe" };

test("GET /api/state returns pool and leaves with integers as strings", async () => {
  const app = await buildApp({ chain: okChain, txService, deployment });
  const res = await app.inject({ method: "GET", url: "/api/state" });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.pool.datum.group_root, (2n ** 254n).toString());
  assert.deepEqual(body.pool.datum.open_loans, ["5"]);
  assert.deepEqual(body.leaves.commitments, ["7"]);
  assert.deepEqual(body.leaves.lenders, ["8"]);
  assert.deepEqual(body.deposits, [`${"cd".repeat(32)}#1`]);
  assert.equal(body.deployment.poolAddress, "addr_pool");
});

test("GET /api/state answers 503 while the index lags the pool", async () => {
  const app = await buildApp({ chain: { state: async () => { throw new IndexLagError(); } }, txService, deployment });
  const res = await app.inject({ method: "GET", url: "/api/state" });
  assert.equal(res.statusCode, 503);
  assert.equal(res.headers["retry-after"], "5");
});

test("evaluate and submit accept only hex transactions", async () => {
  const app = await buildApp({ chain: okChain, txService, deployment });
  assert.equal((await app.inject({ method: "POST", url: "/api/submit", payload: { tx: "not-hex" } })).statusCode, 400);
  const sub = await app.inject({ method: "POST", url: "/api/submit", payload: { tx: "84a4" } });
  assert.deepEqual(sub.json(), { txHash: "cafe" });
  const ev = await app.inject({ method: "POST", url: "/api/evaluate", payload: { tx: "84a4" } });
  assert.equal(ev.json().redeemers[0].budget.mem, "1");
});

test("GET /api/utxos/:txHash serves a transaction's outputs and validates the hash", async () => {
  const outputs = [{ input: { txHash: "ab".repeat(32), outputIndex: 0 }, output: { amount: [{ unit: "lovelace", quantity: "2000000" }] } }];
  const app = await buildApp({ chain: okChain, txService: { ...txService, utxos: async () => outputs }, deployment });
  assert.equal((await app.inject({ method: "GET", url: "/api/utxos/xyz" })).statusCode, 400);
  const res = await app.inject({ method: "GET", url: `/api/utxos/${"ab".repeat(32)}` });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), outputs);
});

test("GET /api/cost-models passes the network's cost models through", async () => {
  const models = [[1, 2], [3], [4, 5, 6]];
  const app = await buildApp({ chain: okChain, txService: { ...txService, costModels: async () => models }, deployment });
  assert.deepEqual((await app.inject({ method: "GET", url: "/api/cost-models" })).json(), models);
});

test("relay routes exist only with a relayer", async () => {
  const without = await buildApp({ chain: okChain, txService, deployment });
  assert.equal((await without.inject({ method: "POST", url: "/api/relay/borrow", payload: {} })).statusCode, 404);
  const relayer = { borrow: async () => ({ txHash: "b0" }), unlock: async () => ({ txHash: "u0" }), withdraw: async () => ({ txHash: "w0" }) };
  const withRelayer = await buildApp({ chain: okChain, txService, relayer, deployment });
  assert.deepEqual((await withRelayer.inject({ method: "POST", url: "/api/relay/unlock", payload: {} })).json(), { txHash: "u0" });
  assert.deepEqual((await withRelayer.inject({ method: "POST", url: "/api/relay/withdraw", payload: {} })).json(), { txHash: "w0" });
  assert.equal((await without.inject({ method: "POST", url: "/api/relay/withdraw", payload: {} })).statusCode, 404);
});

// Behind Caddy every request comes from the proxy; the rate limit must count
// per client (X-Forwarded-For), or one busy user locks everyone out.
test("behind a trusted proxy the rate limit is per client", async () => {
  const relayer = { borrow: async () => ({ txHash: "b0" }), unlock: async () => ({ txHash: "u0" }) };
  const app = await buildApp({ chain: okChain, txService, relayer, deployment, trustProxy: true });
  const relay = (ip) => app.inject({ method: "POST", url: "/api/relay/borrow", payload: {}, remoteAddress: "10.0.0.2", headers: { "x-forwarded-for": ip } });
  for (let i = 0; i < 10; i++) assert.equal((await relay("1.1.1.1")).statusCode, 200);
  assert.equal((await relay("1.1.1.1")).statusCode, 429);
  assert.equal((await relay("2.2.2.2")).statusCode, 200);
});

test("GET /api/state carries the nullifier sets, so the browser derives every status itself", async () => {
  const app = await buildApp({ chain: okChain, txService, deployment });
  const { sets } = (await app.inject({ method: "GET", url: "/api/state" })).json();
  assert.deepEqual(sets, {
    loansRoot: snapshot.sets.loansRoot, withdrawnRoot: snapshot.sets.withdrawnRoot,
    openLoans: ["5"], usedLoans: ["5", "6", "9"], reclaimedLoans: ["9"], withdrawnNotes: ["4"],
  });
});

test("POST /api/loans-proof serves the MPF proof and new root for a repay and a reclaim", async () => {
  const app = await buildApp({ chain: okChain, txService, deployment });
  const post = (payload) => app.inject({ method: "POST", url: "/api/loans-proof", payload });
  const repay = await post({ kind: "repay", nullifier: "5" });
  assert.equal(repay.statusCode, 200);
  assert.deepEqual(repay.json(), JSON.parse(JSON.stringify(await snapshot.sets.repay(5n))));
  const reclaim = await post({ kind: "reclaim", nullifier: "77" });
  assert.equal(reclaim.statusCode, 200);
  assert.equal(reclaim.json().newRoot, (await snapshot.sets.reclaim(77n)).newRoot);
});

test("POST /api/loans-proof refuses what the pool would refuse, and malformed requests", async () => {
  const app = await buildApp({ chain: okChain, txService, deployment });
  const post = (payload) => app.inject({ method: "POST", url: "/api/loans-proof", payload });
  for (const [payload, code] of [
    [{ kind: "repay", nullifier: "6" }, 409], // already repaid
    [{ kind: "repay", nullifier: "77" }, 409], // never borrowed
    [{ kind: "reclaim", nullifier: "5" }, 409], // borrowed
    [{ kind: "reclaim", nullifier: "9" }, 409], // reclaimed already
    [{ kind: "borrow", nullifier: "1" }, 400],
    [{ kind: "repay", nullifier: "0x5" }, 400],
    [{ kind: "repay", nullifier: "5", extra: 1 }, 400],
  ]) {
    assert.equal((await post(payload)).statusCode, code, JSON.stringify(payload));
  }
});

test("POST /api/evaluate answers 503 while the evaluator lags the chain, so the client asks again", async () => {
  const lagging = { ...txService, evaluate: async () => { throw new Error('Tx evaluation failed: {"EvaluationFailure":{"ScriptFailures":{}}}'); } };
  const app = await buildApp({ chain: okChain, txService: lagging, deployment });
  const res = await app.inject({ method: "POST", url: "/api/evaluate", payload: { tx: "84a4" } });
  assert.equal(res.statusCode, 503);
  assert.equal(res.headers["retry-after"], "5");
  const refusing = { ...txService, evaluate: async () => { throw new Error('{"ScriptFailures":{"spend:0":[]}}'); } };
  const app2 = await buildApp({ chain: okChain, txService: refusing, deployment });
  assert.notEqual((await app2.inject({ method: "POST", url: "/api/evaluate", payload: { tx: "84a4" } })).statusCode, 503);
});
