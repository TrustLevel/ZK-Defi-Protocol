// Reclaiming collateral that never backed a loan, in the protocol module: the
// redeemer encodings the validators read, the loans set (N enters as reclaimed,
// after which it can neither borrow nor repay), the history events that rebuild
// it, and the script parameter chain with the reclaim key. The reclaimed root
// for the fixture nullifier is pinned against the Aiken library in
// contracts/lib/set_fixture.ak (offchain_roots_match_onchain).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serializeData } from "@meshsdk/core";
import {
  R_Reclaim, R_ReclaimDeposit, R_Unlock, decodePoolRedeemer, decodeCollateralRedeemer,
} from "../src/plutus.mjs";
import { buildSets, LOAN_RECLAIMED, LOAN_OPEN, LOAN_SETTLED } from "../src/mpf.mjs";
import { deriveScripts } from "../src/scripts.mjs";

const json = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const blueprint = json("../../../contracts/plutus.json");
const m3Blueprint = json("../../../contracts/blueprints/m3-poa-v6.json");
const m3 = json("../deployments/preprod-m3-ada.json");

const N = 13363567938272564440676172658199675024663324988111273564368569843933911498447n;
const proof = { piA: "aa".repeat(48), piB: "bb".repeat(96), piC: "cc".repeat(48) };
const cbor = (d) => serializeData(d, "JSON");

test("ReclaimCollateral is pool redeemer 5 [proof, N, loans proof] and decodes back", async () => {
  const { proof: loansProof } = await (await buildSets([])).reclaim(N);
  const r = R_Reclaim(proof, N, loansProof);
  assert.equal(r.constructor, 5);
  assert.equal(r.fields.length, 3);
  const back = decodePoolRedeemer(cbor(r));
  assert.equal(back.type, "ReclaimCollateral");
  assert.equal(back.loanNullifier, N);
  assert.deepEqual(back.proof, proof);
  assert.equal(cbor(R_Reclaim(back.proof, back.loanNullifier, back.loansProof)), cbor(r));
});

test("ReclaimDeposit is collateral redeemer 1 with no fields; unlock stays 0", () => {
  assert.equal(R_ReclaimDeposit.constructor, 1);
  assert.deepEqual(R_ReclaimDeposit.fields, []);
  assert.deepEqual(decodeCollateralRedeemer(cbor(R_ReclaimDeposit)), { type: "ReclaimDeposit" });
  const u = decodeCollateralRedeemer(cbor(R_Unlock(proof, "ab".repeat(32), 1)));
  assert.equal(u.type, "UnlockDeposit");
  assert.deepEqual(u.poolRef, { txHash: "ab".repeat(32), index: 1 });
});

test("N enters the loans set as reclaimed, at the root the Aiken test pins", async () => {
  assert.equal(LOAN_RECLAIMED, "02");
  assert.notEqual(LOAN_RECLAIMED, LOAN_OPEN);
  assert.notEqual(LOAN_RECLAIMED, LOAN_SETTLED);
  const r = await (await buildSets([])).reclaim(N);
  assert.deepEqual(r.proof, { list: [] });
  assert.equal(r.newRoot, (await buildSets([{ type: "reclaim", nullifier: N }])).loansRoot);
  assert.equal(r.newRoot, "8abed62a02c110c639faae8cffe686101158705935822962b78492e520e09a57");
});

test("a reclaimed N can neither borrow, repay nor be reclaimed again", async () => {
  const s = await buildSets([{ type: "reclaim", nullifier: N }]);
  await assert.rejects(s.borrow(N), /already borrowed/);
  await assert.rejects(s.repay(N), /no open loan/);
  await assert.rejects(s.reclaim(N), /already/);
  assert.deepEqual(s.reclaimedLoans, [N]);
  assert.deepEqual(s.openLoans, []);
});

test("an N that borrowed, open or repaid, cannot be reclaimed", async () => {
  await assert.rejects((await buildSets([{ type: "borrow", nullifier: N }])).reclaim(N), /already/);
  await assert.rejects(
    (await buildSets([{ type: "borrow", nullifier: N }, { type: "repay", nullifier: N }])).reclaim(N), /already/);
});

test("the pool takes the reclaim key as its seventh parameter", () => {
  const vkeys = { ...m3.vkeys, reclaim: { txHash: m3.vkeys.txHash, index: 5 } };
  const S = deriveScripts(blueprint, m3.seed, vkeys);
  assert.equal(S.POLICY_ID, m3.policyId, "the NFT policy depends on the seed only");
  assert.notEqual(S.POOL_HASH, m3.poolHash);
  assert.notEqual(S.COLLATERAL_HASH, m3.collateralHash);
  const other = deriveScripts(blueprint, m3.seed, { ...vkeys, reclaim: { txHash: m3.vkeys.txHash, index: 6 } });
  assert.notEqual(other.POOL_HASH, S.POOL_HASH, "the key reference is part of the pool script");
});

test("the parameter chain refuses a key set that does not fit the blueprint", () => {
  assert.throws(() => deriveScripts(blueprint, m3.seed, m3.vkeys), /reclaim key/);
  const withReclaim = { ...m3.vkeys, reclaim: { txHash: m3.vkeys.txHash, index: 5 } };
  assert.throws(() => deriveScripts(m3Blueprint, m3.seed, withReclaim), /reclaim key/);
});

test("the M3 blueprint still derives the deployed M3 pool", () => {
  const S = deriveScripts(m3Blueprint, m3.seed, m3.vkeys);
  assert.equal(S.POOL_HASH, m3.poolHash);
  assert.equal(S.COLLATERAL_HASH, m3.collateralHash);
  assert.equal(S.POOL_ADDRESS, m3.poolAddress);
});
