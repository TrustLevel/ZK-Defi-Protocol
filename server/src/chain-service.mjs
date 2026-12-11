/**
 * Cached view of the protocol state: the live pool and the leaves of its three
 * trees (collateral commitments, repayment nullifiers, lender notes).
 * Leaves are indexed incrementally from the pool NFT's history; a snapshot is
 * served only when the leaves rebuild the roots in the live pool datum, so the
 * web app never builds a proof against a stale tree.
 */
import { fetchPool, poolHistory, poolRedeemerOf, checkLeaves } from "@zk-defi/protocol/chain";
import { buildSets } from "@zk-defi/protocol/mpf";
import { decodeDepositDatum } from "@zk-defi/protocol/plutus";

export class IndexLagError extends Error {
  constructor() {
    super("the index has not caught up with the pool yet");
  }
}

// What each protocol transaction shows publicly, for the activity feed.
function activityOf(t, r) {
  const base = { txHash: t.tx_hash, time: t.block_time };
  switch (r?.type) {
    case "DepositCollateral": return { ...base, type: "deposit", commitment: r.commitment };
    case "BorrowAnonymous": return { ...base, type: "borrow", nullifier: r.loanNullifier };
    case "RepayAnonymous": return { ...base, type: "repay", nullifier: r.loanNullifier, marker: r.repayNullifier };
    case "AddLiquidity": return { ...base, type: "liquidity", commitment: r.commitment };
    case "WithdrawLiquidity": return { ...base, type: "withdraw", nullifier: r.withdrawNullifier };
    case "ReclaimCollateral": return { ...base, type: "reclaim", nullifier: r.loanNullifier };
    default: return null;
  }
}

// maxAgeMs: a snapshot this young is served as it is. staleMs: one younger than
// this is still served at once while a new one is built in the background (the
// page polls; a step built on it retries if the pool moved meanwhile). Older,
// or with fresh (the relayer), the caller waits for a new snapshot.
export function createChainService({ provider, bf, S, maxAgeMs = 10_000, staleMs = 60_000, feedSize = 30 }) {
  const seen = new Set(); // pool transactions (they define the leaves)
  const seenAtCollateral = new Set(); // transactions at the collateral address
  let leaves = { commitments: [], repaid: [], lenders: [], events: [] };
  let activity = [];
  // commitment -> the transaction that put it into the pool (DepositCollateral);
  // only that transaction's output at the collateral script is its collateral.
  const depositTx = new Map();
  let snapshot = null;
  let inflight = null;

  async function index() {
    for (const t of await poolHistory(bf, S)) {
      if (seen.has(t.tx_hash)) continue;
      const r = await poolRedeemerOf(bf, S, t.tx_hash);
      if (r?.type === "DepositCollateral") {
        leaves.commitments.push(r.commitment);
        depositTx.set(r.commitment.toString(), t.tx_hash);
      }
      if (r?.type === "RepayAnonymous") {
        leaves.repaid.push(r.repayNullifier);
        leaves.events.push({ type: "repay", nullifier: r.loanNullifier });
      }
      if (r?.type === "AddLiquidity") leaves.lenders.push(r.commitment);
      if (r?.type === "BorrowAnonymous") leaves.events.push({ type: "borrow", nullifier: r.loanNullifier });
      if (r?.type === "WithdrawLiquidity") leaves.events.push({ type: "withdraw", nullifier: r.withdrawNullifier });
      if (r?.type === "ReclaimCollateral") leaves.events.push({ type: "reclaim", nullifier: r.loanNullifier });
      const a = activityOf(t, r);
      if (a) activity.push(a);
      seen.add(t.tx_hash);
    }
    // Unlocks spend a deposit and only read the pool, so they show up at the
    // collateral address, not in the pool NFT's history.
    // A transaction there is an unlock if it spends a deposit (deposits only add
    // one) and is not a pool transaction (a reclaim spends a deposit and the
    // pool, and is already in the feed). Kept apart from the pool's set, so the
    // leaves never depend on it.
    for (const t of await bf(`/addresses/${S.COLLATERAL_ADDRESS}/transactions?order=desc&count=50`)) {
      if (seenAtCollateral.has(t.tx_hash) || seen.has(t.tx_hash)) continue;
      const { inputs } = await bf(`/txs/${t.tx_hash}/utxos`);
      if (inputs.some((i) => i.address === S.COLLATERAL_ADDRESS && !i.reference)) {
        activity.push({ txHash: t.tx_hash, time: t.block_time, type: "unlock" });
      }
      seenAtCollateral.add(t.tx_hash);
    }
    activity = activity.sort((a, b) => b.time - a.time).slice(0, feedSize);
  }

  async function refresh() {
    const pool = await fetchPool(provider, S).catch((e) => {
      // While a transaction spends the pool, Blockfrost can briefly list none.
      throw /found 0$/.test(e.message) ? new IndexLagError() : e;
    });
    const ref = `${pool.utxo.input.txHash}#${pool.utxo.input.outputIndex}`;
    // Deposits still locked at the collateral script (a note whose deposit is
    // gone from here, after its repayment, has been unlocked).
    const locked = await provider.fetchAddressUTxOs(S.COLLATERAL_ADDRESS);
    const deposits = locked.map((u) => `${u.input.txHash}#${u.input.outputIndex}`);
    // An unlock leaves the pool where it is, so a changed deposit set also
    // means new activity.
    if (snapshot?.ref !== ref || snapshot.deposits.join() !== deposits.join()) await index();
    const sets = await buildSets(leaves.events);
    try {
      checkLeaves(pool.datum, leaves);
      if (pool.datum.loans !== sets.loansRoot || pool.datum.withdrawn !== sets.withdrawnRoot) throw new Error();
    } catch {
      // The pool moved further than the history Blockfrost has indexed.
      throw new IndexLagError();
    }
    // Still-locked collateral by commitment, for a note that does not carry its
    // deposit reference (downloaded before the lock). Outputs that merely copy a
    // deposit datum are left out: they were not created by the deposit itself.
    const collateral = {};
    for (const u of locked) {
      let commitment;
      try { commitment = decodeDepositDatum(u.output.plutusData).commitment.toString(); } catch { continue; }
      if (depositTx.get(commitment) === u.input.txHash) collateral[commitment] = `${u.input.txHash}#${u.input.outputIndex}`;
    }
    snapshot = {
      ref, pool, deposits, collateral, activity: [...activity], at: Date.now(), sets,
      leaves: {
        commitments: [...leaves.commitments], repaid: [...leaves.repaid], lenders: [...leaves.lenders],
        events: [...leaves.events],
      },
    };
    return snapshot;
  }

  return {
    // A consistent snapshot: served at once while younger than staleMs (refreshed in
    // the background after maxAgeMs), awaited when older or fresh (one refresh at a time).
    async state({ fresh = false } = {}) {
      const age = snapshot ? Date.now() - snapshot.at : Infinity;
      if (!fresh && age < maxAgeMs) return snapshot;
      inflight ??= refresh().finally(() => { inflight = null; });
      if (!fresh && age < staleMs) {
        inflight.catch(() => {}); // a failed background refresh is retried on the next call
        return snapshot;
      }
      return inflight;
    },
  };
}
