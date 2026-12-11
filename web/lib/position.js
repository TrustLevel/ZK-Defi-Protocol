// The state of a note, derived in this browser from public chain data: the
// backend serves all commitments and nullifiers and never learns which one is
// the user's.
import { computeNullifier, computeRepayNullifier, computeLenderNullifier } from "@zk-defi/protocol/crypto";
import { roleOf } from "./notes.js";

export const STEPS = ["deposited", "borrowed", "repaid", "unlocked"];

// state: getState() result; depositSpent: whether the deposit UTxO is gone.
// A deposit that never backed a loan can leave as "reclaimed" instead.
export function positionOf(note, state, { depositSpent }) {
  const deposited = state.leaves.commitments.includes(note.commitment);
  if (!deposited) return note.deposit ? "pending" : "new";
  const N = computeNullifier(note.secret);
  if (state.sets.reclaimedLoans.includes(N)) return "reclaimed";
  if (state.leaves.repaid.includes(computeRepayNullifier(note.secret))) return depositSpent ? "unlocked" : "repaid";
  if (state.sets.usedLoans.includes(N)) return "borrowed";
  return "deposited";
}

// The note's collateral as { txHash, outputIndex }: the reference it carries, or,
// for a note downloaded before the lock, the still-locked collateral of its
// commitment. null when there is none (not locked yet, or already spent).
export function depositRefOf(note, state) {
  if (note.deposit) return note.deposit;
  const ref = state.collateral?.get(note.commitment);
  if (!ref) return null;
  const [txHash, outputIndex] = ref.split("#");
  return { txHash, outputIndex: Number(outputIndex) };
}

// The card's state: "loading" until the chain state is there, so no step is
// offered on a guess (a note shown as new could be deposited a second time).
export function statusOf(note, state) {
  if (!state) return "loading";
  const depositSpent = note.deposit
    ? !state.deposits.has(`${note.deposit.txHash}#${note.deposit.outputIndex}`)
    : !state.collateral?.has(note.commitment);
  return positionOf(note, state, { depositSpent });
}

// What a step would reveal on-chain if done from this account. keyHashes: the
// payment key hashes of the connected account (or of the loan recipient).
export function linkageWarnings(note, { step, keyHashes }) {
  const fromDepositAccount = keyHashes.some((k) => (note.depositKeyHashes ?? []).includes(k));
  // A reclaim is tied to its collateral anyway; only another account adds a link.
  if (step === "reclaim") {
    return fromDepositAccount ? [] : [{
      code: "reclaim-from-other-account",
      text: "This account did not lock the collateral. It pays the fee of the reclaim, which links it to this collateral on-chain. Connect account A instead.",
    }];
  }
  if (!fromDepositAccount) return [];
  if (step === "repay") {
    return [{
      code: "repay-from-deposit-account",
      text: "This account locked the collateral. The repayment reveals the loan, so repaying from here links your collateral to your loan on-chain.",
    }];
  }
  if (step === "borrow") {
    return [{
      code: "loan-to-deposit-account",
      text: "This account locked the collateral. Paying the loan to it links your collateral to your loan on-chain.",
    }];
  }
  return [];
}

// ── lender notes (one pool share each) ───────────────────────────────────────
// Below this many shares still in the pool, a withdrawal hides among few others.
export const SMALL_LENDER_SET = 5;

// "loading" until the chain state is there (no step is offered on a guess);
// then new → pending (added, not yet indexed) → held → withdrawn.
export function lenderStatusOf(note, state) {
  if (!state) return "loading";
  if (state.sets.withdrawnNotes.includes(computeLenderNullifier(note.secret))) return "withdrawn";
  if (state.leaves.lenders.includes(note.commitment)) return "held";
  return note.added ? "pending" : "new";
}

// Shares still in the pool: the notes a withdrawal hides among.
export const sharesInPool = (state) => state.leaves.lenders.length - state.sets.withdrawnNotes.length;

// What a withdrawal would reveal. keyHashes: payment key hashes of the payout account.
export function withdrawWarnings(note, state, { keyHashes }) {
  const out = [];
  if (keyHashes.some((k) => (note.addKeyHashes ?? []).includes(k))) {
    out.push({
      code: "payout-to-adding-account",
      text: "This account added the share. Paying the withdrawal to it links your withdrawal to your liquidity on-chain.",
    });
  }
  const set = sharesInPool(state);
  if (set < SMALL_LENDER_SET) {
    out.push({
      code: "small-anonymity-set",
      text: `Only ${set} share${set === 1 ? " is" : "s are"} in the pool. Your withdrawal hides among these few; waiting for more lenders hides it better.`,
    });
  }
  return out;
}

// ── address separation and timing ────────────────────────────────────────────
// What a step would link beyond this position, from the notes in this browser:
// an account that already has a role in another position or share ties both
// together on-chain. keyHashes: the account that signs or receives the step.
export function crossPositionWarnings(note, notes, { keyHashes }) {
  if (!keyHashes?.length) return [];
  const out = [];
  for (const other of notes) {
    if (other.id === note.id) continue;
    const role = roleOf(other, keyHashes);
    if (!role) continue;
    const what = other.kind === "lender" ? `share ${other.id}` : `position ${other.id}`;
    out.push({
      code: "account-used-elsewhere",
      text: `This account is account ${role} of your ${what}. Using it here links both on-chain. Use a fresh account for each group of actions.`,
    });
  }
  return out;
}

// Below this many later steps of the same kind, a step right after your own can
// be paired with it by time (MILESTONE3 §5, privacy boundary item 2).
export const QUIET_AFTER = 3;

// Steps of the same kind on-chain since the one this step follows from, and a
// hint when there are few: unlock after your repayment, borrow after your
// collateral, withdraw after your share purchase. Public leaves only.
export function timingHints(note, state, step) {
  const pick = {
    unlock: [state.leaves.repaid, computeRepayNullifier(note.secret), "repayments", "An unlock", "repayment"],
    borrow: [state.leaves.commitments, note.commitment, "collateral locked", "A borrow", "collateral"],
    withdraw: [state.leaves.lenders, note.commitment, "shares bought", "A withdrawal", "share purchase"],
  }[step];
  if (!pick) return [];
  const [leaves, leaf, since, action, own] = pick;
  const index = leaves.indexOf(leaf);
  if (index < 0) return [];
  const after = leaves.length - 1 - index;
  if (after >= QUIET_AFTER) return [];
  return [{
    code: "recent-step",
    text: `Only ${after} other ${since} since yours. ${action} now can be paired with your ${own} by its time. Waiting until more have happened hides it better.`,
  }];
}

// How many others a step hides among, as an observer can count them: a borrow
// among the collateral still locked (collateral that was unlocked or reclaimed
// is out), an unlock among the repayments whose collateral is not unlocked yet.
export function anonymitySets(state) {
  const locked = state.collateral?.size ?? 0;
  const left = state.leaves.commitments.length - locked;
  const unlocked = Math.max(0, left - (state.sets?.reclaimedLoans.length ?? 0));
  return { collateral: locked, repayments: Math.max(0, state.leaves.repaid.length - unlocked) };
}

// Per leaf of the commitment tree, in order: "locked" while its collateral is
// still in the contract, "left" once it was unlocked or reclaimed.
export function leafStates(state) {
  return state.leaves.commitments.map((c) => (state.collateral?.has(c) ? "locked" : "left"));
}
