// The backend's state JSON as the browser uses it: the v6 pool datum (integers
// as BigInt, the set roots as hex, assets as objects) and the nullifier sets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseState } from "../lib/api.js";

const raw = {
  deployment: { network: "preprod" },
  pool: {
    utxo: { input: { txHash: "ab", outputIndex: 0 } },
    datum: {
      total_borrowed: "10000000", group_root: (2n ** 254n).toString(), loans: "8abe", withdrawn: "00".repeat(32),
      loan_asset: { policy_id: "", asset_name: "" },
      collateral_assets: [{ policy_id: "", asset_name: "", denomination: "20000000" }],
    },
  },
  leaves: { commitments: ["7"], repaid: [], lenders: ["8"], events: [] },
  sets: {
    loansRoot: "8abe", withdrawnRoot: "00", openLoans: ["5"], usedLoans: ["5", "9"], reclaimedLoans: ["9"], withdrawnNotes: ["4"],
  },
  deposits: ["cd#1"],
  collateral: { "7": "cd#1" },
  activity: [{ type: "reclaim" }],
  indexedAt: 1,
};

test("the v6 pool datum: integers as BigInt, roots as hex, assets as objects", () => {
  const { datum } = parseState(raw).pool;
  assert.equal(datum.total_borrowed, 10_000_000n);
  assert.equal(datum.group_root, 2n ** 254n);
  assert.equal(datum.loans, "8abe");
  assert.deepEqual(datum.loan_asset, { policy_id: "", asset_name: "" });
  assert.deepEqual(datum.collateral_assets, [{ policy_id: "", asset_name: "", denomination: 20_000_000n }]);
});

test("the nullifier sets and leaves as BigInt, deposits as a set", () => {
  const s = parseState(raw);
  assert.deepEqual(s.sets.openLoans, [5n]);
  assert.deepEqual(s.sets.usedLoans, [5n, 9n]);
  assert.deepEqual(s.sets.reclaimedLoans, [9n]);
  assert.deepEqual(s.sets.withdrawnNotes, [4n]);
  assert.deepEqual(s.leaves.commitments, [7n]);
  assert.ok(s.deposits.has("cd#1"));
  assert.equal(s.activity[0].type, "reclaim");
});

test("still-locked collateral by commitment, as BigInt keys", () => {
  assert.equal(parseState(raw).collateral.get(7n), "cd#1");
});
