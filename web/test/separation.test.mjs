// Address separation and timing (the M3 reviewer's note for M4: the UI warns and
// guides on address separation). Both come from data the browser already has:
// the notes with their history, and the public leaves. Nothing is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeRepayNullifier } from "@zk-defi/protocol/crypto";
import { createNote, createLenderNote, recordStep } from "../lib/notes.js";
import { crossPositionWarnings, timingHints, QUIET_AFTER } from "../lib/position.js";

const A1 = "a1".repeat(28), B1 = "b1".repeat(28), A2 = "a2".repeat(28), C = "cc".repeat(28);
const tx = (n) => String(n).repeat(64).slice(0, 64);

let first = createNote({ network: "preprod", policyId: "p", depositKeyHashes: [A1] });
first = recordStep(first, { step: "borrow", txHash: tx(1), keyHashes: [B1] });
const second = createNote({ network: "preprod", policyId: "p", depositKeyHashes: [A2] });
const share = createLenderNote({ network: "preprod", policyId: "p", addKeyHashes: [C] });
const notes = [first, second, share];

test("an account already used in another position or share is flagged, with its role there", () => {
  const w = crossPositionWarnings(second, notes, { keyHashes: [B1] });
  assert.equal(w.length, 1);
  assert.equal(w[0].code, "account-used-elsewhere");
  assert.match(w[0].text, /account B/);
  assert.match(w[0].text, new RegExp(first.id));
  assert.match(crossPositionWarnings(second, notes, { keyHashes: [C] })[0].text, /share/);
});

test("the position's own accounts and fresh accounts are not flagged", () => {
  assert.deepEqual(crossPositionWarnings(second, notes, { keyHashes: [A2] }), []);
  assert.deepEqual(crossPositionWarnings(first, notes, { keyHashes: [B1] }), []);
  assert.deepEqual(crossPositionWarnings(second, notes, { keyHashes: ["dd".repeat(28)] }), []);
  assert.deepEqual(crossPositionWarnings(second, notes, { keyHashes: [] }), []);
});

test("timing: few repayments since yours means an unlock now pairs with it by time", () => {
  const note = createNote({ network: "preprod", policyId: "p" });
  const R = computeRepayNullifier(note.secret);
  const state = (after) => ({ leaves: { commitments: [], lenders: [], repaid: [R, ...Array.from({ length: after }, (_, i) => BigInt(i + 1))] } });
  const h = timingHints(note, state(0), "unlock");
  assert.equal(h[0].code, "recent-step");
  assert.match(h[0].text, /0 other repayments/);
  assert.deepEqual(timingHints(note, state(QUIET_AFTER), "unlock"), []);
});

test("timing: borrowing right after locking, and withdrawing right after buying, are flagged the same way", () => {
  const note = createNote({ network: "preprod", policyId: "p" });
  const s = { leaves: { commitments: [note.commitment, 5n], repaid: [], lenders: [share.commitment] } };
  assert.match(timingHints(note, s, "borrow")[0].text, /1 other collateral/);
  assert.match(timingHints(share, s, "withdraw")[0].text, /0 other shares/);
  assert.deepEqual(timingHints(note, s, "repay"), []);
});

test("timing needs the step's own leaf on-chain; without it there is no hint", () => {
  const note = createNote({ network: "preprod", policyId: "p" });
  assert.deepEqual(timingHints(note, { leaves: { commitments: [], repaid: [], lenders: [] } }, "borrow"), []);
});

// pumbiii, 2026-12-02: "one of N" counted every collateral and repayment ever.
// An observer can rule out collateral that already left (unlocked or reclaimed)
// and repayments whose collateral was already unlocked.
test("the anonymity sets count only what an observer cannot rule out", async () => {
  const { anonymitySets } = await import("../lib/position.js");
  const state = {
    leaves: { commitments: [1n, 2n, 3n, 4n, 5n, 6n], repaid: [11n, 12n, 13n] },
    collateral: new Map([[3n, "a#1"], [5n, "b#1"], [6n, "c#1"]]),
    sets: { reclaimedLoans: [99n] },
  };
  // 6 locked ever, 3 still locked, 1 reclaimed -> 2 unlocked; 3 repaid - 2 unlocked = 1
  assert.deepEqual(anonymitySets(state), { collateral: 3, repayments: 1 });
});

// The anonymity grid shows which leaves still hide a loan: collateral still
// locked, against collateral that already left (public: its UTxO was spent).
test("each leaf of the commitment tree is still locked or has left", async () => {
  const { leafStates } = await import("../lib/position.js");
  const state = { leaves: { commitments: [1n, 2n, 3n] }, collateral: new Map([[2n, "a#1"]]) };
  assert.deepEqual(leafStates(state), ["left", "locked", "left"]);
  assert.deepEqual(leafStates({ leaves: { commitments: [] }, collateral: new Map() }), []);
});
