pragma circom 2.0.0;

include "circomlib/circuits/bitify.circom";
include "./lib/poseidon255.circom";

/**
 * ReclaimProof Circuit  (BLS12-381) — reclaim collateral that never backed a loan
 *
 * Authorizes spending a SPECIFIC collateral UTxO whose deposit never borrowed.
 * The proof attests, in zero knowledge:
 *   1. knowledge of the secret behind the spent deposit:
 *      commitment == Poseidon255(COLLATERAL_LEAF_TAG, secret). The commitment is
 *      public because it is in the spent datum anyway; binding to it prevents
 *      reclaiming someone else's collateral;
 *   2. the loan nullifier N = Poseidon255(secret, external_nullifier) of that
 *      deposit, the same N a borrow with this secret would reveal.
 *
 * That no loan was taken is not part of the proof. It is enforced on-chain: the
 * pool inserts N into its loans set in the same transaction, and that insert
 * only succeeds while N is absent, so it shows that N never borrowed and stops
 * every later borrow with this secret (its leaf stays in group_root).
 *
 * N was never public before (no borrow) and can never appear later (it is now
 * used), so it links to no loan. The payout goes to the deposit's own unlock_to,
 * fixed in the datum, so the proof needs no recipient.
 *
 * BLS12-381 / Poseidon255 (poseidon-bls12381). Compile with:
 *   circom reclaim_proof.circom --r1cs --wasm --prime bls12381 -l . -l node_modules
 *
 * Public signals (order is load-bearing — mirrored in contracts/lib/zk.ak and
 * packages/protocol/src/crypto.mjs):
 *   [ commitment, loan_nullifier, external_nullifier ]
 * Private witness:
 *   secret
 */
template ReclaimProof() {
    // Must match COLLATERAL_LEAF_TAG in packages/protocol/src/crypto.mjs.
    var COLLATERAL_LEAF_TAG = 5555;

    // ---- public ----
    signal input commitment;
    signal input loan_nullifier;
    signal input external_nullifier;

    // ---- private witness ----
    signal input secret;

    // 1. commitment == Poseidon255(COLLATERAL_LEAF_TAG, secret)
    //    (binds the proof to the exact deposit UTxO being spent).
    component c = Poseidon255(2);
    c.in[0] <== COLLATERAL_LEAF_TAG;
    c.in[1] <== secret;
    c.out === commitment;

    // 2. Loan nullifier N = Poseidon255(secret, external_nullifier).
    component nH = Poseidon255(2);
    nH.in[0] <== secret;
    nH.in[1] <== external_nullifier;
    nH.out === loan_nullifier;

    // 3. Range check (anti field-overflow), as in the other circuits.
    component rc_secret = Num2Bits(254);
    rc_secret.in <== secret;
}

component main {
    public [commitment, loan_nullifier, external_nullifier]
} = ReclaimProof();
