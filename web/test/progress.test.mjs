// The progress list of a step: one line per proof, and no "waiting for the
// chain" left over once the step is confirmed (tester report 2026-11-20).
import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleEvents } from "../lib/progress.js";

const types = (events) => visibleEvents(events).map((e) => (e.type === "proof" ? `${e.kind}:${e.stage}` : e.type));

test("the stages of one proof are one line, the last stage wins", () => {
  assert.deepEqual(types([
    { type: "proof", kind: "repay", stage: "witness" }, { type: "proof", kind: "repay", stage: "proving" },
    { type: "proof", kind: "repay", stage: "done" }, { type: "proof", kind: "append", stage: "witness" },
  ]), ["repay:done", "append:witness"]);
});

test("a proof made again after a retry gets its own line", () => {
  assert.deepEqual(types([
    { type: "proof", kind: "append", stage: "done" }, { type: "retry" }, { type: "proof", kind: "append", stage: "done" },
  ]), ["append:done", "retry", "append:done"]);
});

test("waiting for the chain shows once, and is replaced when the step is confirmed", () => {
  const waiting = [{ type: "submitted", txHash: "ab" }, { type: "confirming" }, { type: "confirming" }];
  assert.deepEqual(types(waiting), ["submitted", "confirming"]);
  assert.deepEqual(types([...waiting, { type: "confirmed" }]), ["submitted", "confirmed"]);
});
