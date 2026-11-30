//// Validator-level adversarial tests for reclaiming collateral that never
//// backed a loan, using REAL on-chain proofs (reclaim_onchain_test,
//// semaphore_onchain_test). A reclaim spends the collateral UTxO and the pool
//// together: the pool verifies the reclaim proof against the commitment of the
//// one collateral input and inserts its loan nullifier N into the loans set,
//// which only works while N is absent (no loan was ever taken) and blocks every
//// later borrow with that secret; the collateral goes, whole and tagged, to its
//// own unlock_to, and only while the pool is spent under ReclaimCollateral.

use aiken/merkle_patricia_forestry as mpf
use ak_381/groth16.{Proof}
use cardano/address.{Address, from_script, from_verification_key}
use cardano/assets.{Value, from_asset, from_lovelace, merge}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Redeemer, Spend, Transaction,
  placeholder,
}
use reclaim_onchain_test.{
  commitment_other, loan_null_other, reclaim_proof, reclaim_proof_other,
  reclaim_vkey,
}
use semaphore_onchain_test.{
  commitment, ext, group_root, loan_amt, loan_null, old_repaid_root, proof,
  recipient_pkh, repay_ext, vkey,
}
use set_fixture.{empty_root, one}
use types_v5.{
  Asset, BorrowAnonymous, CollateralAsset, DepositDatumV5, PoolDatumV5,
  PoolRedeemerV5, ReclaimCollateral, ReclaimDeposit, loan_open, loan_reclaimed,
  loan_settled, nullifier_key, pool_nft_name,
}
use v5/collateral_v5
use v5/lending_pool_v5

const ada: Asset = Asset { policy_id: #"", asset_name: #"" }

const ada_collateral: CollateralAsset =
  CollateralAsset { policy_id: #"", asset_name: #"", denomination: 20_000_000 }

const pool_hash: ByteArray =
  #"a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0"

const nft_policy: ByteArray =
  #"d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0"

const coll_hash: ByteArray =
  #"c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0"

const pool_oref: OutputReference =
  OutputReference { transaction_id: #"b0", output_index: 0 }

const vk_oref: OutputReference =
  OutputReference { transaction_id: #"b1", output_index: 0 }

const svk_oref: OutputReference =
  OutputReference { transaction_id: #"b2", output_index: 0 }

const coll_oref: OutputReference =
  OutputReference { transaction_id: #"b3", output_index: 0 }

const avk_oref: OutputReference =
  OutputReference { transaction_id: #"b4", output_index: 0 }

const rvk_oref: OutputReference =
  OutputReference { transaction_id: #"b5", output_index: 0 }

const lwvk_oref: OutputReference =
  OutputReference { transaction_id: #"b6", output_index: 0 }

const rclvk_oref: OutputReference =
  OutputReference { transaction_id: #"b7", output_index: 0 }

const coll_oref_2: OutputReference =
  OutputReference { transaction_id: #"b8", output_index: 0 }

const pool_lovelace: Int = 100_000_000

fn pool_value(lovelace: Int) -> Value {
  merge(from_lovelace(lovelace), from_asset(nft_policy, pool_nft_name, 1))
}

/// The borrow fixture's pool (its commitment is in group_root) with `loans`.
fn pool(loans: ByteArray, total_borrowed: Int) -> PoolDatumV5 {
  PoolDatumV5 {
    total_deposited: 100_000_000,
    total_borrowed,
    interest_rate: 500,
    group_root,
    group_next_index: 1,
    repaid_root: old_repaid_root,
    next_index: 0,
    external_nullifier: ext,
    repay_external_nullifier: repay_ext,
    loan_asset: ada,
    collateral_assets: [ada_collateral],
    loan_denomination: loan_amt,
    loans,
    last_updated: 0,
    lender_root: old_repaid_root,
    lender_next_index: 0,
    total_shares: 10,
    withdrawn: empty_root,
    lender_external_nullifier: 9999,
    share_start_price: 10_000_000,
    liquidity_reserve: 0,
  }
}

/// No loan ever taken: N is absent.
fn fresh_pool() -> PoolDatumV5 {
  pool(empty_root, 0)
}

/// After the reclaim: N is in the loans set as reclaimed.
fn reclaimed_pool() -> PoolDatumV5 {
  pool(one(loan_null, loan_reclaimed), 0)
}

fn owner_addr() -> Address {
  from_verification_key(
    #"0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e",
  )
}

fn deposit_datum(cmt: Int) -> DepositDatumV5 {
  DepositDatumV5 { commitment: cmt, timestamp: 100, unlock_to: owner_addr() }
}

fn coll_input_at(oref: OutputReference, cmt: Int) -> Input {
  Input {
    output_reference: oref,
    output: Output {
      address: from_script(coll_hash),
      value: from_lovelace(20_000_000),
      datum: InlineDatum(deposit_datum(cmt)),
      reference_script: None,
    },
  }
}

fn coll_input(cmt: Int) -> Input {
  coll_input_at(coll_oref, cmt)
}

fn pool_input(pd: PoolDatumV5, lovelace: Int) -> Input {
  Input {
    output_reference: pool_oref,
    output: Output {
      address: from_script(pool_hash),
      value: pool_value(lovelace),
      datum: InlineDatum(pd),
      reference_script: None,
    },
  }
}

fn pool_out(pd: PoolDatumV5, lovelace: Int) -> Output {
  Output {
    address: from_script(pool_hash),
    value: pool_value(lovelace),
    datum: InlineDatum(pd),
    reference_script: None,
  }
}

fn ref_input(oref: OutputReference, data: Data) -> Input {
  Input {
    output_reference: oref,
    output: Output {
      address: from_script(#"deadbeef"),
      value: from_lovelace(2_000_000),
      datum: InlineDatum(data),
      reference_script: None,
    },
  }
}

/// The reclaim payout: the full collateral, tagged with its deposit.
fn payout(to: Address, lovelace: Int, tag: OutputReference) -> Output {
  Output {
    address: to,
    value: from_lovelace(lovelace),
    datum: InlineDatum(tag),
    reference_script: None,
  }
}

fn reclaim_redeemer(n: Int, p: Proof) -> PoolRedeemerV5 {
  ReclaimCollateral { proof: p, loan_nullifier: n, loans_proof: [] }
}

fn as_data(r: PoolRedeemerV5) -> Redeemer {
  let d: Data = r
  d
}

/// The whole reclaim tx: collateral + pool in, pool + payout out, the pool
/// spent under `pool_r`.
fn reclaim_tx(
  colls: List<Input>,
  pd: PoolDatumV5,
  out: PoolDatumV5,
  out_lovelace: Int,
  outputs: List<Output>,
  pool_r: PoolRedeemerV5,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [pool_input(pd, pool_lovelace), ..colls],
    reference_inputs: [ref_input(rclvk_oref, reclaim_vkey())],
    outputs: [pool_out(out, out_lovelace), ..outputs],
    redeemers: [Pair(Spend(pool_oref), as_data(pool_r))],
  }
}

fn honest_tx() -> Transaction {
  reclaim_tx(
    [coll_input(commitment)],
    fresh_pool(),
    reclaimed_pool(),
    pool_lovelace,
    [payout(owner_addr(), 20_000_000, coll_oref)],
    reclaim_redeemer(loan_null, reclaim_proof()),
  )
}

fn run_pool(pd: PoolDatumV5, r: PoolRedeemerV5, tx: Transaction) -> Bool {
  lending_pool_v5.lending_pool_v5.spend(
    nft_policy,
    coll_hash,
    vk_oref,
    rvk_oref,
    avk_oref,
    lwvk_oref,
    rclvk_oref,
    Some(pd),
    r,
    pool_oref,
    tx,
  )
}

fn run_coll(cmt: Int, tx: Transaction) -> Bool {
  collateral_v5.collateral_v5.spend(
    nft_policy,
    svk_oref,
    Some(deposit_datum(cmt)),
    ReclaimDeposit,
    coll_oref,
    tx,
  )
}

// ---- the pool side ----------------------------------------------------------

test reclaim_never_borrowed_succeeds() {
  // Both validators accept the same honest tx.
  and {
    run_pool(
      fresh_pool(),
      reclaim_redeemer(loan_null, reclaim_proof()),
      honest_tx(),
    ),
    run_coll(commitment, honest_tx()),
  }
}

test reclaim_after_borrow_fails() fail {
  // N is open: the insert finds it, the spend errors.
  let pd = pool(one(loan_null, loan_open), loan_amt)
  let out = pool(one(loan_null, loan_reclaimed), loan_amt)
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  run_pool(
    pd,
    r,
    reclaim_tx(
      [coll_input(commitment)],
      pd,
      out,
      pool_lovelace,
      [payout(owner_addr(), 20_000_000, coll_oref)],
      r,
    ),
  )
}

test reclaim_after_repay_fails() fail {
  // A repaid deposit unlocks through settlement; N is already in the set.
  let pd = pool(one(loan_null, loan_settled), 0)
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  run_pool(
    pd,
    r,
    reclaim_tx(
      [coll_input(commitment)],
      pd,
      reclaimed_pool(),
      pool_lovelace,
      [payout(owner_addr(), 20_000_000, coll_oref)],
      r,
    ),
  )
}

test borrow_after_reclaim_fails() fail {
  // The commitment is still in group_root and the borrow proof still verifies,
  // but N is in the loans set: no loan without collateral.
  let pd = reclaimed_pool()
  let out = pool(one(loan_null, loan_open), loan_amt)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [pool_input(pd, pool_lovelace)],
      reference_inputs: [ref_input(vk_oref, vkey())],
      outputs: [
        pool_out(out, pool_lovelace - loan_amt),
        Output {
          address: from_verification_key(recipient_pkh),
          value: from_lovelace(loan_amt),
          datum: InlineDatum(loan_null),
          reference_script: None,
        },
      ],
    }
  run_pool(
    pd,
    BorrowAnonymous {
      proof: proof(),
      loan_nullifier: loan_null,
      recipient: recipient_pkh,
      loans_proof: [],
    },
    tx,
  )
}

test reclaim_with_another_deposits_proof_fails() {
  // The other deposit's (valid) proof does not open this commitment.
  let r = reclaim_redeemer(loan_null_other, reclaim_proof_other())
  let out = pool(one(loan_null_other, loan_reclaimed), 0)
  !run_pool(
    fresh_pool(),
    r,
    reclaim_tx(
      [coll_input(commitment)],
      fresh_pool(),
      out,
      pool_lovelace,
      [payout(owner_addr(), 20_000_000, coll_oref)],
      r,
    ),
  )
}

test reclaim_retiring_a_foreign_nullifier_fails() {
  // Griefing: an attacker spends their own collateral but names a victim's N
  // (seen in a mempool borrow) to block it. The proof binds N to the spent
  // commitment, so it does not verify.
  let r = reclaim_redeemer(loan_null, reclaim_proof_other())
  !run_pool(
    fresh_pool(),
    r,
    reclaim_tx(
      [coll_input(commitment_other)],
      fresh_pool(),
      reclaimed_pool(),
      pool_lovelace,
      [payout(owner_addr(), 20_000_000, coll_oref)],
      r,
    ),
  )
}

test reclaim_without_collateral_input_fails() fail {
  // Retiring N needs the collateral it belongs to in the same tx.
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  run_pool(
    fresh_pool(),
    r,
    reclaim_tx([], fresh_pool(), reclaimed_pool(), pool_lovelace, [], r),
  )
}

test reclaim_with_two_collateral_inputs_fails() fail {
  // One proof, one collateral: a second one cannot ride along.
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  run_pool(
    fresh_pool(),
    r,
    reclaim_tx(
      [coll_input(commitment), coll_input_at(coll_oref_2, commitment_other)],
      fresh_pool(),
      reclaimed_pool(),
      pool_lovelace,
      [
        payout(owner_addr(), 20_000_000, coll_oref),
        payout(owner_addr(), 20_000_000, coll_oref_2),
      ],
      r,
    ),
  )
}

test reclaim_taking_pool_funds_fails() {
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  !run_pool(
    fresh_pool(),
    r,
    reclaim_tx(
      [coll_input(commitment)],
      fresh_pool(),
      reclaimed_pool(),
      pool_lovelace - 1_000_000,
      [payout(owner_addr(), 21_000_000, coll_oref)],
      r,
    ),
  )
}

test reclaim_marking_n_settled_fails() {
  // N must enter as reclaimed: any other root is not the insert's root.
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  !run_pool(
    fresh_pool(),
    r,
    reclaim_tx(
      [coll_input(commitment)],
      fresh_pool(),
      pool(one(loan_null, loan_settled), 0),
      pool_lovelace,
      [payout(owner_addr(), 20_000_000, coll_oref)],
      r,
    ),
  )
}

test reclaim_leaving_loans_unchanged_fails() {
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  !run_pool(
    fresh_pool(),
    r,
    reclaim_tx(
      [coll_input(commitment)],
      fresh_pool(),
      fresh_pool(),
      pool_lovelace,
      [payout(owner_addr(), 20_000_000, coll_oref)],
      r,
    ),
  )
}

test reclaim_tampering_the_pool_datum_fails() {
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  let tampered =
    [
      PoolDatumV5 { ..reclaimed_pool(), total_borrowed: 1 },
      PoolDatumV5 { ..reclaimed_pool(), total_deposited: 1 },
      PoolDatumV5 { ..reclaimed_pool(), group_root: 1 },
      PoolDatumV5 { ..reclaimed_pool(), repaid_root: 1 },
      PoolDatumV5 { ..reclaimed_pool(), total_shares: 11 },
      PoolDatumV5 { ..reclaimed_pool(), external_nullifier: 1 },
      PoolDatumV5 { ..reclaimed_pool(), interest_rate: 1 },
    ]
  tampered
    |> list_none(
        fn(out) {
          run_pool(
            fresh_pool(),
            r,
            reclaim_tx(
              [coll_input(commitment)],
              fresh_pool(),
              out,
              pool_lovelace,
              [payout(owner_addr(), 20_000_000, coll_oref)],
              r,
            ),
          )
        },
      )
}

test reclaim_with_vkey_at_other_ref_fails() fail {
  let r = reclaim_redeemer(loan_null, reclaim_proof())
  let tx =
    Transaction {
      ..honest_tx(),
      reference_inputs: [ref_input(svk_oref, reclaim_vkey())],
    }
  run_pool(fresh_pool(), r, tx)
}

// ---- the collateral side ----------------------------------------------------

test collateral_reclaim_with_pool_under_another_redeemer_fails() {
  // The collateral leaves only while the pool runs the reclaim checks.
  let borrow =
    BorrowAnonymous {
      proof: proof(),
      loan_nullifier: loan_null,
      recipient: recipient_pkh,
      loans_proof: [],
    }
  let tx =
    Transaction {
      ..honest_tx(),
      redeemers: [Pair(Spend(pool_oref), as_data(borrow))],
    }
  !run_coll(commitment, tx)
}

test collateral_reclaim_without_spending_the_pool_fails() fail {
  // The pool only as a reference input: nothing records N.
  let tx =
    Transaction {
      ..honest_tx(),
      inputs: [coll_input(commitment)],
      reference_inputs: [pool_input(fresh_pool(), pool_lovelace)],
      redeemers: [],
    }
  run_coll(commitment, tx)
}

test collateral_reclaim_to_other_address_fails() {
  let thief = from_verification_key(recipient_pkh)
  let tx =
    Transaction {
      ..honest_tx(),
      outputs: [
        pool_out(reclaimed_pool(), pool_lovelace),
        payout(thief, 20_000_000, coll_oref),
      ],
    }
  !run_coll(commitment, tx)
}

test collateral_reclaim_underpaid_fails() {
  let tx =
    Transaction {
      ..honest_tx(),
      outputs: [
        pool_out(reclaimed_pool(), pool_lovelace),
        payout(owner_addr(), 19_999_999, coll_oref),
      ],
    }
  !run_coll(commitment, tx)
}

test collateral_reclaim_payout_tagged_for_other_deposit_fails() {
  // One output cannot settle two deposits.
  let tx =
    Transaction {
      ..honest_tx(),
      outputs: [
        pool_out(reclaimed_pool(), pool_lovelace),
        payout(owner_addr(), 20_000_000, coll_oref_2),
      ],
    }
  !run_coll(commitment, tx)
}

test loan_reclaimed_is_a_distinct_set_value() {
  and {
    loan_reclaimed != loan_open,
    loan_reclaimed != loan_settled,
    mpf.root(
      mpf.insert(mpf.empty, nullifier_key(loan_null), loan_reclaimed, []),
    ) == one(loan_null, loan_reclaimed),
  }
}

fn list_none(xs: List<a>, predicate: fn(a) -> Bool) -> Bool {
  when xs is {
    [] -> True
    [x, ..rest] -> !predicate(x) && list_none(rest, predicate)
  }
}
