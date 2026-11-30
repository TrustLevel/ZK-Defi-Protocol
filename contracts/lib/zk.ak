//// ============================================
//// ZK — on-chain Groth16 verification helpers
//// ============================================
//// Wraps the generic modulo-p/ak-381 Groth16 verifier for the six circuits
//// (borrow, repay, settlement, append, lender withdraw, reclaim). The public-signal order
//// of each wrapper mirrors its circuit.

use aiken/collection/list
use ak_381/groth16.{Proof, SnarkVerificationKey, groth_verify}
use cardano/transaction.{InlineDatum, OutputReference, Transaction}

/// Verify a borrow proof: membership of the collateral leaf + loan nullifier,
/// bound to the payout key. Public-signal order MUST match
/// `circuits/collateral_semaphore.circom`:
///   [group_merkle_root, loan_nullifier, external_nullifier, recipient]
/// group_merkle_root / external_nullifier are bound to trusted pool state;
/// loan_nullifier to the redeemer, checked against the nullifier sets; recipient
/// to the payout key the validator requires the loan to be paid to. The proof
/// carries no amount: the loan is the pool's fixed denomination.
pub fn verify_borrow_proof(
  vkey: SnarkVerificationKey,
  proof: Proof,
  group_merkle_root: Int,
  loan_nullifier: Int,
  external_nullifier: Int,
  recipient: Int,
) -> Bool {
  groth_verify(
    vkey,
    proof,
    [group_merkle_root, loan_nullifier, external_nullifier, recipient],
  )
}

/// Verify a repay proof: membership + the loan nullifier N AND the repayment
/// nullifier R, both from the SAME secret. Public-signal order MUST match
/// `circuits/repay_proof.circom`:
///   [group_merkle_root, loan_nullifier, repay_nullifier, external_nullifier,
///    repay_external_nullifier]
/// Binds the R a repay appends to the loan it settles. It has its own
/// verification key, so a borrow proof is never a valid repay proof.
pub fn verify_repay_proof(
  vkey: SnarkVerificationKey,
  proof: Proof,
  group_merkle_root: Int,
  loan_nullifier: Int,
  repay_nullifier: Int,
  external_nullifier: Int,
  repay_external_nullifier: Int,
) -> Bool {
  groth_verify(
    vkey,
    proof,
    [
      group_merkle_root, loan_nullifier, repay_nullifier, external_nullifier,
      repay_external_nullifier,
    ],
  )
}

/// Verify a settlement proof, bound to the SPECIFIC collateral UTxO being spent.
/// Public-signal order MUST match `circuits/settlement_proof.circom`:
///   [commitment, repaid_root, repay_external_nullifier]
/// commitment is bound to the spent deposit datum; repaid_root / repay_external_nullifier
/// are bound to trusted pool state. The proof attests, in zero knowledge, that a
/// private repayment nullifier R = Poseidon255(secret, repay_external_nullifier) is a
/// member of `repaid_root` — i.e. the loan was settled — WITHOUT revealing any value
/// shared with the borrow, so borrow<->unlock cannot be linked.
pub fn verify_settlement_proof(
  vkey: SnarkVerificationKey,
  proof: Proof,
  commitment: Int,
  repaid_root: Int,
  repay_external_nullifier: Int,
) -> Bool {
  groth_verify(vkey, proof, [commitment, repaid_root, repay_external_nullifier])
}

/// Verify an append proof: R was correctly appended at `index` (an empty slot),
/// taking the repaid-set root from `old_root` to `new_root`. Public-signal order
/// MUST match `circuits/append_proof.circom`:
///   [old_root, new_root, leaf, index]
/// The validator binds old_root to the pool's current repaid_root, new_root to the
/// continuing datum's repaid_root, leaf to the repay redeemer's R, and index to
/// next_index — so a borrower can grow repaid_root themselves, permissionlessly.
pub fn verify_append_proof(
  vkey: SnarkVerificationKey,
  proof: Proof,
  old_root: Int,
  new_root: Int,
  leaf: Int,
  index: Int,
) -> Bool {
  groth_verify(vkey, proof, [old_root, new_root, leaf, index])
}

/// Verify a lender withdraw proof: the lender note is a member of `lender_root`
/// and `withdraw_nullifier` comes from the same secret, bound to the payout key.
/// Public-signal order MUST match `circuits/lender_withdraw.circom`:
///   [lender_root, withdraw_nullifier, lender_external_nullifier, recipient]
/// lender_root / lender_external_nullifier are bound to trusted pool state;
/// withdraw_nullifier to the redeemer, checked against the spent set; recipient
/// to the key the validator requires the share to be paid to.
pub fn verify_lender_withdraw_proof(
  vkey: SnarkVerificationKey,
  proof: Proof,
  lender_root: Int,
  withdraw_nullifier: Int,
  lender_external_nullifier: Int,
  recipient: Int,
) -> Bool {
  groth_verify(
    vkey,
    proof,
    [lender_root, withdraw_nullifier, lender_external_nullifier, recipient],
  )
}

/// Verify a reclaim proof: the secret behind `commitment` also yields
/// `loan_nullifier`. Public-signal order MUST match `circuits/reclaim_proof.circom`:
///   [commitment, loan_nullifier, external_nullifier]
/// commitment is bound to the spent deposit datum, external_nullifier to trusted
/// pool state, loan_nullifier to the redeemer, which the pool inserts into its
/// loans set (only possible while it is absent).
pub fn verify_reclaim_proof(
  vkey: SnarkVerificationKey,
  proof: Proof,
  commitment: Int,
  loan_nullifier: Int,
  external_nullifier: Int,
) -> Bool {
  groth_verify(vkey, proof, [commitment, loan_nullifier, external_nullifier])
}

/// Resolve the verification key from the reference input at `vkey_ref`. The key
/// UTxO is parked at an always-false address (it can never move), and `vkey_ref`
/// is a script parameter, so no datum or redeemer can point at another key.
pub fn get_vkey(
  tx: Transaction,
  vkey_ref: OutputReference,
) -> SnarkVerificationKey {
  expect Some(ref_input) =
    list.find(tx.reference_inputs, fn(i) { i.output_reference == vkey_ref })
  expect InlineDatum(vkey_data) = ref_input.output.datum
  expect vkey: SnarkVerificationKey = vkey_data
  vkey
}
