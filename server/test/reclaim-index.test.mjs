// The chain index after a reclaim: the pool history holds a ReclaimCollateral
// spend, which puts N into the loans set as reclaimed. The index must rebuild
// that set (or every snapshot after a reclaim looks like index lag), and the
// feed shows the reclaim once, not also as an unlock at the collateral address.
// Fake Blockfrost and provider; data encoded with the protocol module.
import { test } from "node:test";
import assert from "node:assert/strict";
import { serializeData } from "@meshsdk/core";
import { computeCommitment, computeNullifier, merkleRoot, EXTERNAL_NULLIFIER } from "@zk-defi/protocol/crypto";
import { poolDatum, R_DepositCollateral, R_Reclaim, R_ReclaimDeposit } from "@zk-defi/protocol/plutus";
import { buildSets, EMPTY_ROOT } from "@zk-defi/protocol/mpf";
import { createChainService, IndexLagError } from "../src/chain-service.mjs";

const S = {
  POOL_ADDRESS: "addr_test1pool", COLLATERAL_ADDRESS: "addr_test1coll",
  POOL_NFT_UNIT: "ab".repeat(28) + "504f4f4c", POOL_HASH: "cd".repeat(28),
};
const secret = 424242n;
const commitment = computeCommitment(secret);
const N = computeNullifier(secret);
const proof = { piA: "aa".repeat(48), piB: "bb".repeat(96), piC: "cc".repeat(48) };

async function fixture() {
  const reclaim = await (await buildSets([])).reclaim(N);
  const datum = {
    total_deposited: 0n, total_borrowed: 0n, interest_rate: 500n,
    group_root: merkleRoot([commitment]), group_next_index: 1n, repaid_root: merkleRoot([]), next_index: 0n,
    external_nullifier: EXTERNAL_NULLIFIER, repay_external_nullifier: 8888n,
    loan_asset: { policy_id: "", asset_name: "" }, collateral_assets: [{ policy_id: "", asset_name: "", denomination: 20_000_000n }],
    loan_denomination: 10_000_000n, loans: reclaim.newRoot, last_updated: 0n,
    lender_root: merkleRoot([]), lender_next_index: 0n, total_shares: 0n, withdrawn: EMPTY_ROOT,
    lender_external_nullifier: 9999n, share_start_price: 10_000_000n, liquidity_reserve: 10_000_000n,
  };
  const redeemers = {
    dep: [{ purpose: "spend", script_hash: S.POOL_HASH, redeemer_data_hash: "h-dep" }],
    rec: [
      { purpose: "spend", script_hash: S.POOL_HASH, redeemer_data_hash: "h-rec" },
      { purpose: "spend", script_hash: "ef".repeat(28), redeemer_data_hash: "h-recdep" },
    ],
  };
  const cbor = {
    "h-dep": serializeData(R_DepositCollateral(commitment, 0n, proof), "JSON"),
    "h-rec": serializeData(R_Reclaim(proof, N, reclaim.proof), "JSON"),
    "h-recdep": serializeData(R_ReclaimDeposit, "JSON"),
  };
  const bf = async (p) => {
    if (p.startsWith(`/assets/${S.POOL_NFT_UNIT}/transactions`)) {
      return [{ tx_hash: "dep", block_height: 1, tx_index: 0, block_time: 100 }, { tx_hash: "rec", block_height: 2, tx_index: 0, block_time: 200 }];
    }
    if (p.startsWith(`/addresses/${S.COLLATERAL_ADDRESS}/transactions`)) {
      return [{ tx_hash: "rec", block_time: 200 }, { tx_hash: "dep", block_time: 100 }];
    }
    const m = p.match(/^\/txs\/(\w+)\/(redeemers|utxos)$/);
    if (m && m[2] === "redeemers") return redeemers[m[1]];
    if (m && m[2] === "utxos") {
      return m[1] === "rec"
        ? { inputs: [{ address: S.POOL_ADDRESS }, { address: S.COLLATERAL_ADDRESS }] }
        : { inputs: [{ address: "addr_test1payer" }] };
    }
    const d = p.match(/^\/scripts\/datum\/([\w-]+)\/cbor$/);
    if (d) return { cbor: cbor[d[1]] };
    throw new Error(`unexpected path ${p}`);
  };
  const poolUtxo = {
    input: { txHash: "rec", outputIndex: 0 },
    output: { amount: [{ unit: "lovelace", quantity: "10000000" }, { unit: S.POOL_NFT_UNIT, quantity: "1" }], plutusData: serializeData(poolDatum(datum), "JSON") },
  };
  const provider = { fetchAddressUTxOs: async (a) => (a === S.POOL_ADDRESS ? [poolUtxo] : []) };
  return { bf, provider };
}

test("a reclaim in the pool history rebuilds the loans set, so the snapshot is consistent", async () => {
  const { bf, provider } = await fixture();
  const chain = createChainService({ provider, bf, S });
  const snap = await chain.state().catch((e) => {
    if (e instanceof IndexLagError) assert.fail("the reclaimed N is missing from the rebuilt loans set");
    throw e;
  });
  assert.deepEqual(snap.sets.reclaimedLoans, [N]);
  assert.deepEqual(snap.sets.openLoans, []);
});

test("the feed shows the reclaim once, not also as an unlock", async () => {
  const { bf, provider } = await fixture();
  const snap = await createChainService({ provider, bf, S }).state();
  assert.deepEqual(snap.activity.map((a) => a.type), ["reclaim", "deposit"]);
  assert.equal(snap.activity[0].nullifier, N);
});

// A note downloaded before its collateral was locked has no deposit reference.
// The snapshot maps each commitment to its still-locked collateral, but only
// the output of the transaction that put the commitment into the pool: anyone
// can pay an output with a copy of someone's datum to the collateral address.
test("still-locked collateral is found by its commitment, and a copied datum is not", async () => {
  const { depositDatum } = await import("@zk-defi/protocol/plutus");
  const UNLOCK_TO = "addr_test1qq7takgp3ld6fyxewja802gvtmnpx592rvvhgqepfax7suqdtluq35cwlhl6592mvgv4j0us7uvv5mye50dykeg9nz5sufh3n0";
  const other = computeCommitment(777n);
  const datumOf = (c) => serializeData(depositDatum(c, 1, UNLOCK_TO), "JSON");
  const utxo = (txHash, outputIndex, c) => ({
    input: { txHash, outputIndex }, output: { amount: [{ unit: "lovelace", quantity: "20000000" }], plutusData: datumOf(c) },
  });
  const { bf } = await fixture();
  const poolProvider = (await fixture()).provider;
  const lockedAt = [utxo("dep", 1, commitment), utxo("copy", 0, commitment), utxo("stray", 0, other)];
  const provider = { fetchAddressUTxOs: async (a) => (a === S.COLLATERAL_ADDRESS ? lockedAt : poolProvider.fetchAddressUTxOs(a)) };
  const snap = await createChainService({ provider, bf, S }).state();
  assert.deepEqual(snap.collateral, { [commitment.toString()]: "dep#1" });
  assert.deepEqual(snap.deposits.sort(), ["copy#0", "dep#1", "stray#0"]);
});

// The page polls the state; a snapshot a little older than maxAgeMs is still
// answered at once while a fresh one is built in the background. The relayer
// asks for a fresh one and waits for it.
test("a recent snapshot is answered at once and refreshed in the background; fresh waits", async () => {
  const { bf, provider: base } = await fixture();
  let reads = 0;
  const provider = { fetchAddressUTxOs: async (a) => { if (a === S.POOL_ADDRESS) reads++; return base.fetchAddressUTxOs(a); } };
  const chain = createChainService({ provider, bf, S, maxAgeMs: 0, staleMs: 60_000 });
  const first = await chain.state();
  assert.equal(reads, 1);
  const second = await chain.state();
  assert.equal(second, first, "answered from the last snapshot");
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(reads, 2, "while a refresh ran in the background");
  const fresh = await chain.state({ fresh: true });
  assert.notEqual(fresh, first);
  assert.equal(reads, 3);
});
