// Client for the M4 backend. Everything it sends or receives is public chain
// data or a proof; notes and secrets never leave the browser.

// Pool datum fields that are not integers: the nullifier set roots (hex) and the assets.
const HEX = ["loans", "withdrawn"];
const SET_LISTS = ["openLoans", "usedLoans", "reclaimedLoans", "withdrawnNotes"];

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(method, path, body) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const res = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    // 503: the backend's index is catching up with the chain; ask again shortly.
    if (res.status === 503) {
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, json.error, json.message || `${path} failed (${res.status})`);
    return json;
  }
  throw new ApiError(503, "indexing", "The backend is still catching up with the chain.");
}

// The backend's state JSON with integers as BigInt: the pool datum, the three
// trees' leaves and the nullifier sets.
export function parseState(s) {
  const datum = Object.fromEntries(Object.entries(s.pool.datum).map(([k, v]) => {
    if (HEX.includes(k) || k === "loan_asset") return [k, v];
    if (k === "collateral_assets") return [k, v.map((c) => ({ ...c, denomination: BigInt(c.denomination) }))];
    return [k, BigInt(v)];
  }));
  return {
    deployment: s.deployment,
    pool: { utxo: s.pool.utxo, datum },
    leaves: {
      commitments: s.leaves.commitments.map(BigInt), repaid: s.leaves.repaid.map(BigInt), lenders: s.leaves.lenders.map(BigInt),
    },
    // open, used (borrowed or reclaimed) and reclaimed loan nullifiers; withdrawn shares
    sets: Object.fromEntries(SET_LISTS.map((k) => [k, s.sets[k].map(BigInt)])),
    // unspent deposits as "txHash#index"
    deposits: new Set(s.deposits),
    // still-locked collateral by commitment (for a note without its deposit reference)
    collateral: new Map(Object.entries(s.collateral ?? {}).map(([c, ref]) => [BigInt(c), ref])),
    // recent protocol transactions as the chain shows them (newest first)
    activity: s.activity || [],
    indexedAt: s.indexedAt,
  };
}
export const getState = async () => parseState(await call("GET", "/api/state"));

// The loans-set proof for a repay or a reclaim (the backend computes it).
export const loansProof = (kind, nullifier) => call("POST", "/api/loans-proof", { kind, nullifier: nullifier.toString() });

// What Mesh's transaction builder asks the chain for, answered by the backend.
export const fetcher = {
  fetchUTxOs: (txHash) => call("GET", `/api/utxos/${txHash}`),
  fetchCostModels: () => call("GET", "/api/cost-models"),
};
export const evaluator = {
  evaluateTx: async (tx) =>
    (await call("POST", "/api/evaluate", { tx })).redeemers.map((r) => ({
      ...r, budget: { mem: Number(r.budget.mem), steps: Number(r.budget.steps) },
    })),
};

export const submitTx = async (tx) => (await call("POST", "/api/submit", { tx })).txHash;
export const relayBorrow = (proof, publicSignals, recipient) =>
  call("POST", "/api/relay/borrow", { proof, publicSignals, recipient });
export const relayUnlock = (proof, publicSignals, deposit) =>
  call("POST", "/api/relay/unlock", { proof, publicSignals, deposit });
export const relayWithdraw = (proof, publicSignals, recipient) =>
  call("POST", "/api/relay/withdraw", { proof, publicSignals, recipient });
