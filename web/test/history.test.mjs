// A note's own history: the steps done in this browser, with their transaction
// and the account role (A or B) that did or received them. It lives in the note,
// so it travels with the note file and never reaches the server. From it and the
// key hashes kept at deposit or purchase, a card tells which role the connected
// account has in this position.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createNote, createLenderNote, serializeNote, parseNote, recordStep, roleOf, STEP_ROLE } from "../lib/notes.js";

const A = "aa".repeat(28), B = "bb".repeat(28), C = "cc".repeat(28);
const tx = (n) => String(n).repeat(64).slice(0, 64);

test("each step is recorded with its transaction, time and role", () => {
  let note = createNote({ network: "preprod", policyId: "e59c", depositKeyHashes: [A] });
  note = recordStep(note, { step: "deposit", txHash: tx(1), keyHashes: [A], at: "2026-12-01T00:00:00.000Z" });
  note = recordStep(note, { step: "borrow", txHash: tx(2), keyHashes: [B], at: "2026-12-01T00:05:00.000Z" });
  assert.deepEqual(note.history.map((h) => [h.step, h.role, h.txHash]), [["deposit", "A", tx(1)], ["borrow", "B", tx(2)]]);
  assert.equal(note.history[1].at, "2026-12-01T00:05:00.000Z");
});

test("a step without a transaction (failed or cancelled) is not recorded, and recording returns a new note", () => {
  const note = createNote({ network: "preprod", policyId: "e59c" });
  assert.equal(recordStep(note, { step: "deposit", txHash: null, keyHashes: [A] }), note);
  const next = recordStep(note, { step: "deposit", txHash: tx(1), keyHashes: [A] });
  assert.notEqual(next, note);
  assert.equal(note.history, undefined);
});

test("the history survives export and import", () => {
  const note = recordStep(createNote({ network: "preprod", policyId: "e59c" }), { step: "deposit", txHash: tx(1), keyHashes: [A] });
  assert.deepEqual(parseNote(serializeNote(note)).history, note.history);
});

test("the connected account's role: A from the deposit, B from a step it received or paid, otherwise none", () => {
  let note = createNote({ network: "preprod", policyId: "e59c", depositKeyHashes: [A] });
  note = recordStep(note, { step: "borrow", txHash: tx(2), keyHashes: [B] });
  assert.equal(roleOf(note, [A]), "A");
  assert.equal(roleOf(note, [B]), "B");
  assert.equal(roleOf(note, [C]), null);
  assert.equal(roleOf(note, []), null);
});

test("for a share: A bought it, B received the withdrawal", () => {
  let share = createLenderNote({ network: "preprod", policyId: "e59c", addKeyHashes: [A] });
  share = recordStep(share, { step: "withdraw", txHash: tx(3), keyHashes: [B] });
  assert.equal(roleOf(share, [A]), "A");
  assert.equal(roleOf(share, [B]), "B");
});

test("every step the app runs has a role, and an unlock goes to A without A signing", () => {
  assert.deepEqual(Object.keys(STEP_ROLE).sort(), ["borrow", "deposit", "liquidity", "reclaim", "repay", "unlock", "withdraw"]);
  const note = recordStep(createNote({ network: "preprod", policyId: "e59c", depositKeyHashes: [A] }), { step: "unlock", txHash: tx(4), keyHashes: [] });
  assert.equal(note.history[0].role, "A");
});

test("a note from before the history has none, and still works", () => {
  const old = createNote({ network: "preprod", policyId: "e59c", depositKeyHashes: [A] });
  delete old.history;
  assert.equal(roleOf(old, [A]), "A");
  assert.equal(roleOf(old, [B]), null);
});

test("the step's transaction, not the script-collateral payment made before it", async () => {
  const { stepTxOf } = await import("../lib/notes.js");
  const split = [{ type: "collateral" }, { type: "sign" }, { type: "submitted", txHash: tx(7) }, { type: "confirming" }];
  assert.equal(stepTxOf([...split, { type: "proof" }, { type: "sign" }, { type: "submitted", txHash: tx(8) }]), tx(8));
  assert.equal(stepTxOf(split), null, "only the collateral payment went out");
  assert.equal(stepTxOf([{ type: "relaying" }, { type: "submitted", txHash: tx(9) }]), tx(9));
  assert.equal(stepTxOf([]), null);
});

// pumbiii, 2026-12-02: with "only positions of the connected account" on, a
// position disappeared right after switching to account B, which had not acted
// on it yet. A position or share that still waits for its account B stays.
test("the account filter keeps what still waits for its account B", async () => {
  const { visibleFor } = await import("../lib/notes.js");
  const locked = recordStep(createNote({ network: "preprod", policyId: "e59c", depositKeyHashes: [A] }), { step: "deposit", txHash: tx(1), keyHashes: [A] });
  assert.equal(visibleFor(locked, [A]), true, "A locked it");
  assert.equal(visibleFor(locked, [B]), true, "waits for its B");
  const borrowed = recordStep(locked, { step: "borrow", txHash: tx(2), keyHashes: [B] });
  assert.equal(visibleFor(borrowed, [B]), true, "B received the loan");
  assert.equal(visibleFor(borrowed, [C]), false, "has its B, and C took no part");
  const share = createLenderNote({ network: "preprod", policyId: "e59c", addKeyHashes: [A] });
  assert.equal(visibleFor(share, [C]), true, "a held share waits for its payout account");
  const paid = recordStep(share, { step: "withdraw", txHash: tx(3), keyHashes: [B] });
  assert.equal(visibleFor(paid, [C]), false);
});
